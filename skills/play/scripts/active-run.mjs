#!/usr/bin/env node
// The "a test run is executing" marker: one small file the skill writes while it works and removes when it is done,
// so the runit panel on this machine can show it. The marker is advisory: it expires if nobody refreshes it
// (a crashed run must not look active forever), and it never leaves the machine.
// Usage: active-run.mjs set --key SC-123 [--run-id <id>] [--journey <name>] [--phase setup|extract|testing|publishing]
//                           [--title <ticket title>] [--env <url>] [--param "Label=value"]... [--acs-file <json>] [--confirmed]
//        --param is one value the cassette asked for (Label=value, repeat it); together they replace the marker's list.
//        --acs-file is a JSON array of { id, text, journey?, confidence?, status? } (status: PASS FAIL BLOCKED UNVERIFIABLE NOT_RUN); it replaces the list.
//        `--confirmed` says the runner just said yes to exactly this list; a new --acs-file without it clears that.
//        `--phase testing` is refused until the marker holds the environment and the confirmed criteria.
//        Everything but key and phase is shown on the dashboard's In progress page, so it is cut to a safe size here.
//        active-run.mjs clear [--unpublished]   (refused in the publishing phase while a run has no remote marker or the Summary is missing)
// `set` merges into the current marker for the same ticket and refreshes updatedAt, so call it at every phase change.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { activeFile, expand } from "../../../lib/home.mjs";
import { owed } from "./published.mjs";
import { isMain } from "../../../lib/is-main.mjs";
import { recordEnd, recordMarker } from "../../../lib/analytics.mjs";

export const PHASES = ["setup", "extract", "testing", "publishing"];
const STATUSES = ["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"];
const text = (v, n = 300) => (typeof v === "string" ? v.replace(/\p{Cc}/gu, " ").trim().slice(0, n) : "");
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
  const path = expand(file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + ".tmp", JSON.stringify(next, null, 2) + "\n");
  renameSync(path + ".tmp", path);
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

if (isMain(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i > -1 ? rest[i + 1] : null; };
  if (cmd === "clear") {
    const file = opt("--file") ?? activeFile(), a = readActive(file);
    // A run that reached the publishing phase cannot be closed while a run has no remote marker or the Summary is missing,
    // unless that really could not be done (--unpublished).
    const todo = a?.phase === "publishing" && !rest.includes("--unpublished") ? owed(a.key, a.startedAt) : [];
    if (todo.length) { console.error(todo.join("\n")); process.exit(1); }
    clearActive(file);
  }
  else if (cmd === "set") {
    let acs = null;
    if (opt("--acs-file")) { try { acs = JSON.parse(readFileSync(expand(opt("--acs-file")), "utf8")); } catch (e) { console.error(`--acs-file: ${e.message}`); process.exit(2); } }
    const params = rest.flatMap((x, i) => (x === "--param" && rest[i + 1] ? [rest[i + 1]] : [])).map((kv) => { const at = kv.indexOf("="); if (at < 1 || at === kv.length - 1) { console.error(`--param needs Label=value, got "${kv}"`); process.exit(2); } return { label: kv.slice(0, at), value: kv.slice(at + 1) }; });
    const patch = { ...(rest.includes("--confirmed") ? { confirmedAt: new Date().toISOString() } : {}), key: opt("--key"), runId: opt("--run-id"), journey: opt("--journey"), ...(rest.includes("--replace") ? { replace: true } : {}), phase: opt("--phase"), title: opt("--title"), env: opt("--env"), ...(params.length ? { params } : {}), ...(acs ? { acs } : {}) };
    const file = opt("--file") ?? activeFile(), gap = testingGap(patch, file);
    if (gap) { console.error(gap); process.exit(2); }
    const r = setActive(patch, file);
    if (!r.ok) { console.error(r.problem); process.exit(2); }
    if (patch.phase === "publishing") console.log("Publishing starts here: the test browser must be closed first (browser_close). Close it now if it is still open.");
  } else { console.error("usage: active-run.mjs set --key K [--run-id R] [--journey J] [--phase P] [--title T] [--env URL] [--param Label=value]... [--acs-file F] [--confirmed] [--replace] | clear [--unpublished]"); process.exit(2); }
}
