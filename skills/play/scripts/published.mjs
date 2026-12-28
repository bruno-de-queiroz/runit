// What a test run still owes before it may end: a remote marker for every run written during it (unless storage is local), and the summary.
// The marker is `<run-id>-publish.json` with `remote`, written by record-publish.mjs right after the upload.
// Shared by the Stop hook (ensure-published.mjs) and `active-run.mjs clear`, so a run cannot end "published" without it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readConfig } from "../../../lib/config.mjs";
import { mirrorDir } from "../../../lib/home.mjs";
import { baseName } from "../../../lib/platform.mjs";
import { hasRemote, readPublish } from "../../../lib/publish.mjs";


export function unrecorded(key, sinceIso, mirror = mirrorDir()) {
  const dir = join(mirror, key), since = Date.parse(sinceIso) || 0;
  let files = [];
  try { files = readdirSync(dir).filter((f) => f.endsWith("-run.json")); } catch { return []; }
  const out = [];
  for (const f of files) {
    if (statSync(join(dir, f)).mtimeMs < since) continue; // an earlier run, not part of this one
    let run;
    try { run = JSON.parse(readFileSync(join(dir, f), "utf8")); } catch { continue; }
    const runId = run.runId;
    if (!runId) continue;
    const rec = readPublish(join(dir, `${runId}-publish.json`)); // the same reader runit and the dashboard use
    // the marker needs the remote folder and a reference for every clip (runit links to them once the local copy is deleted)
    const clips = [...new Set([run.video?.path].filter(Boolean).map(baseName))];
    if (!hasRemote(rec) || clips.some((c) => !rec.remote.files?.[c])) out.push({ runId, file: join(dir, f), clips });
  }
  return out;
}

// The summary (<base-run-id>-summary.md) written during this test run exists, as long as the run produced any run file.
export function draftWritten(key, sinceIso, mirror = mirrorDir()) {
  const dir = join(mirror, key), since = Date.parse(sinceIso) || 0;
  try { return readdirSync(dir).some((f) => f.endsWith("-summary.md") && statSync(join(dir, f)).mtimeMs >= since); } catch { return false; }
}

// The storage choice from the settings; anything unreadable counts as remote, so a missing marker is never waved through by accident.
export function storageKind() {
  try { return readConfig()?.storage?.kind ?? "remote"; } catch { return "remote"; }
}

// Everything still owed, as a list of instructions; empty when the run may end. With local storage nothing is uploaded, so no
// remote marker is owed (and none may be faked); the summary still is.
export function owed(key, sinceIso, mirror = mirrorDir(), kind = storageKind()) {
  const out = [], missing = kind === "local" ? [] : unrecorded(key, sinceIso, mirror);
  if (missing.length) out.push(`These runs have no complete remote marker: ${missing.map((m) => m.runId).join(", ")}. After the upload, run: node scripts/record-publish.mjs ${missing.map((m) => `"${m.file}"`).join(" ")} --provider <name of the storage service> --url <link of the remote <KEY> folder> --id <its id> and, for every uploaded clip and screenshot, --file <file name>=<file id> and --file-url <file name>=<file link>. If the upload really failed or was skipped, say so to the runner and end with: node scripts/active-run.mjs clear --unpublished`);
  const ranHere = (() => { try { return readdirSync(join(mirror, key)).some((f) => f.endsWith("-run.json") && statSync(join(mirror, key, f)).mtimeMs >= (Date.parse(sinceIso) || 0)); } catch { return false; } })();
  if (ranHere && !draftWritten(key, sinceIso, mirror)) {
    out.push(`The summary is not written. Run: node scripts/summary.mjs <every journey's run.json of this run> --footer "<line from effort.mjs>" (it only writes ~/.runit/tickets/${key}/<base-run-id>-summary.md; nothing is posted). If you must end without it, say so to the runner and end with: node scripts/active-run.mjs clear --unpublished`);
  }
  return out;
}
