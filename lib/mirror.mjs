// Rules for deleting from the local mirror (~/.runit/tickets/<KEY>/), shared by the dashboard and the delete command.
// `listing` is what lib/listing.mjs read from the mirror: { runs: [{ key, runs, error? }], media: Map }.
// Nothing here is deleted unless a remote copy is recorded (a marker), unless the caller forces it. Results are
// { status, ...body } so a caller can map them straight onto HTTP or an exit code.
// Each rule has a plan (what would go, nothing touched) and an apply; the delete command shows the plan and its fingerprint,
// and only deletes what that fingerprint still matches.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { baseName } from "./platform.mjs";
import { hasRemote } from "./publish.mjs";
import { isKey } from "./url.mjs";

// Every file under a folder (a mirror entry is flat, but a stray subfolder must show up in the plan too).
function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(join(dir, d.name)) : [join(dir, d.name)]));
}

// The clips and screenshots a run lists that are on this machine (carried-over screenshots of an older run included).
const localMedia = (listing, r) => [...r.clips.map((c) => c.id), ...Object.values(r.shots)].map((id) => listing.media.get(id)).filter(Boolean);
// Names a remote copy is recorded as having for a ticket, from every run's marker: a screenshot a newer run carries over is recorded by the older run.
const recordedNames = (t) => new Set(t.runs.flatMap((r) => Object.keys(r.publish?.remote?.files ?? {})));
const unique = (files) => [...new Set(files)];

// What deleting a run's clips and screenshots would remove, nothing touched: { status: 200, files, localOnly } or the refusal.
// `localOnly` are the files no remote copy is recorded for (they exist nowhere else); they need force.
export function planRunFiles(listing, key, runId, { force = false } = {}) {
  const t = listing.runs.find((k) => k.key === key), r = t?.runs.find((x) => x.runId === runId);
  if (!r) return { status: 404, error: "no such run" };
  const recorded = recordedNames(t);
  const local = localMedia(listing, r), only = local.filter((f) => !recorded.has(f.name));
  if (only.length && !force) return { status: 409, error: "not recorded as held remotely", files: only.map((f) => f.name) };
  return { status: 200, files: unique(local.map((f) => f.path)), localOnly: only.map((f) => f.path) };
}

// Frees the local copy of one run: its clips and screenshots. Only files recorded as held remotely (publish.remote.files) go.
// The run file and the summary stay. force: delete even what has no remote copy (gone for good).
export function freeRunFiles(listing, key, runId, opts) {
  const p = planRunFiles(listing, key, runId, opts);
  if (p.status !== 200) return p;
  for (const f of p.files) rmSync(f, { force: true });
  return { status: 200, deleted: p.files.map(baseName) };
}

// The whole local entry of a ticket: every run file, clip, screenshot, summary and marker in its folder.
// Refused unless every run has a remote marker AND every clip and screenshot is recorded as held remotely, or forced.
export function planEntry(listing, root, key, { force = false } = {}) {
  if (!isKey(key)) return { status: 400, error: "bad key" };
  const t = listing.runs.find((k) => k.key === key);
  if (!t) return { status: 404, error: "no such entry" };
  if (resolve(t.localPath) !== resolve(root, key)) return { status: 400, error: "entry is not under this folder" };
  const missing = t.runs.filter((r) => !hasRemote(r.publish)).map((r) => r.runId);
  const recorded = recordedNames(t);
  // The session usage file is data that exists nowhere else until it is uploaded and recorded like a clip.
  const usage = filesUnder(join(root, key)).filter((p) => p.endsWith("-session-usage.json")).map((path) => ({ name: baseName(path), path }));
  const only = unique([...t.runs.flatMap((r) => localMedia(listing, r)), ...usage]).filter((f) => !recorded.has(f.name));
  if ((missing.length || only.length || t.error) && !force) {
    return { status: 409, error: "not recorded as held remotely", runs: missing, files: only.map((f) => f.name) };
  }
  return { status: 200, files: filesUnder(join(root, key)), localOnly: only.map((f) => f.path), runs: t.runs.length };
}

export function freeEntry(listing, root, key, opts) {
  const p = planEntry(listing, root, key, opts);
  if (p.status !== 200) return p;
  rmSync(join(root, key), { recursive: true, force: true });
  return { status: 200, deleted: key, runs: p.runs };
}

// A short hash of what a plan would delete (paths and sizes), so a delete can be confirmed against exactly that list.
export function fingerprint(files) {
  const h = createHash("sha256");
  for (const f of [...files].sort()) h.update(`${f}\0${lstatSync(f).size}\n`);
  return h.digest("hex").slice(0, 12);
}
