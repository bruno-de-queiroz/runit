// The "a test run is executing" marker: one small file the skill writes while it works and removes when it is done,
// so the runit panel on this machine can show it. The marker is advisory: it expires if nobody refreshes it
// (a crashed run must not look active forever), and it never leaves the machine. The skill writes it with
// skills/play/scripts/active-run.mjs; the dashboard and the agent tasks read and clear it here.
// `set` merges into the current marker for the same ticket and refreshes updatedAt, so call it at every phase change.
import { readFileSync, rmSync } from "node:fs";
import { activeFile, expand } from "./home.mjs";
import { writeAtomic } from "./atomic.mjs";
import { clean } from "./url.mjs";
import { STATUSES } from "./run-file.mjs";
import { recordEnd, recordMarker } from "./analytics.mjs";

const PHASES = ["setup", "extract", "testing", "publishing"];
const text = (v, n = 300) => clean(v, n);
// The marker is shown on a page: keep only what that page uses, as short plain strings.
export function cleanPatch(patch) {
  const out = { ...patch };
  for (const k of ["title", "journey"]) if (k in out) out[k] = text(out[k], k === "title" ? 300 : 80);
  if ("params" in out) out.params = (Array.isArray(out.params) ? out.params : []).slice(0, 8).map((p) => ({ label: text(p?.label, 40), value: text(p?.value, 120) })).filter((p) => p.label && p.value);
  if ("env" in out) out.env = /^https?:\/\//i.test(out.env ?? "") ? text(out.env, 300) : "";
  if ("acs" in out) out.acs = (Array.isArray(out.acs) ? out.acs : []).slice(0, 100).map((a) => ({ id: text(a?.id, 20), text: text(a?.text, 300), ...(a?.journey ? { journey: text(a.journey, 80) } : {}), ...(typeof a?.confidence === "number" && a.confidence >= 0 && a.confidence <= 1 ? { confidence: Math.round(a.confidence * 100) / 100 } : {}), ...(STATUSES.includes(a?.status) ? { status: a.status } : {}) })).filter((a) => a.id);
  delete out.replace;
  return out;
}
export const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function readActive(file = activeFile(), now = Date.now(), maxAge = MAX_AGE_MS) {
  try {
    const a = JSON.parse(readFileSync(expand(file), "utf8"));
    const age = now - Date.parse(a.updatedAt);
    return a.key && PHASES.includes(a.phase) && age >= 0 && age <= maxAge ? a : null;
  } catch {
    return null;
  }
}

export function setActive(patch, file = activeFile(), now = Date.now()) {
  if (!patch.key) return { ok: false, problem: "--key is required" };
  if (patch.phase && !PHASES.includes(patch.phase)) return { ok: false, problem: `--phase must be one of ${PHASES.join(", ")}` };
  const prev = readActive(file, now);
  const same = prev && prev.key === patch.key;
  // One run at a time: another ticket's live marker is not taken over silently (clear it, or pass --replace when it is abandoned).
  if (prev && !same && !patch.replace) return { ok: false, problem: `a run of ${prev.key} is in progress (marker updated ${prev.updatedAt}): finish it with "active-run.mjs clear", or pass --replace if it was abandoned` };
  const next = {
    ...(same ? prev : { startedAt: new Date(now).toISOString() }),
    ...Object.fromEntries(Object.entries(cleanPatch(patch)).filter(([, v]) => v != null && v !== "")),
    updatedAt: new Date(now).toISOString(),
  };
  if (patch.acs && !patch.confirmedAt) delete next.confirmedAt; // a changed list needs a new yes
  next.phase ??= "setup";
  const path = writeAtomic(expand(file), JSON.stringify(next, null, 2) + "\n");
  recordMarker(path, next);
  return { ok: true, active: next };
}

// What the marker must already say before a browser step: where, and which criteria.
export function testingGap(patch, file = activeFile(), now = Date.now()) {
  if (patch.phase !== "testing") return null;
  const prev = readActive(file, now), have = { ...(prev?.key === patch.key ? prev : {}), ...cleanPatch(patch) };
  const confirmed = have.confirmedAt && (!patch.acs || patch.confirmedAt);
  const missing = [!have.env && "--env <url>", !have.acs?.length && "--acs-file <json>", have.acs?.length && !confirmed && "--confirmed (after the runner says yes to the printed list)"].filter(Boolean);
  return missing.length ? `before testing, record the run's details with set: ${missing.join(" and ")}` : null;
}

export function clearActive(file = activeFile()) {
  const path = expand(file);
  try { recordEnd(path, JSON.parse(readFileSync(path, "utf8"))); } catch { /* no marker, nothing to close */ }
  rmSync(path, { force: true });
}
