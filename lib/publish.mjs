// What is held elsewhere, kept beside each run in the local store as <run-id>-publish.json (the "marker"). `import` builds it
// from the folder the agent fetched; the skill records it after the agent uploads. runit never reaches the remote itself.
//
//   { "remote": { "provider": "...", "url": "https://...", "id": "...", "at": "<iso>",
//                 "files": { "<file name>": { "id": "...", "url": "https://..." } } },
//     "doc": { "url": "https://...", "at": "<iso>" } }
//
// provider, id and the ids of files are opaque text the agent chose; urls are https only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { ref, text, httpsUrl } from "./url.mjs";

export const NAME = /^\w[\w.-]*$/;
// A marker names a remote folder (a url or an id); files alone do not make a run "held remotely".
export const hasRemote = (rec) => !!(rec?.remote?.url || rec?.remote?.id);

// The record sits beside the run file and is named after the run: <run-id>-run.json -> <run-id>-publish.json.
export function publishFile(runFile) {
  const dir = dirname(resolve(runFile));
  const runId = JSON.parse(readFileSync(runFile, "utf8")).runId;
  if (!text(runId)) throw new Error(`${runFile}: no runId`);
  if (!NAME.test(runId)) throw new Error(`${runFile}: runId "${runId}" is not usable in a file name`);
  return join(dir, `${runId}-publish.json`);
}

// { <name>: { id?, url? } } -> only the entries with a usable name and reference.
function cleanFiles(files = {}) {
  const out = {};
  for (const [name, f] of Object.entries(files ?? {})) {
    const r = NAME.test(name) ? ref(f) : null;
    if (r) out[name] = { ...(r.id && { id: r.id }), ...(r.url && { url: r.url }) };
  }
  return out;
}

// What a marker says, or null when unreadable; anything malformed counts as not recorded.
export function readPublish(path) {
  let p;
  try { p = JSON.parse(readFileSync(path, "utf8")); } catch { return null; }
  const out = {}, folder = ref(p?.remote), files = cleanFiles(p?.remote?.files);
  if (folder || Object.keys(files).length) out.remote = { ...folder, at: text(p?.remote?.at), files };
  const doc = httpsUrl(p?.doc?.url);
  if (doc) out.doc = { url: doc, at: text(p.doc.at) };
  return out;
}

// patch: { remote?: { provider, url, id }, files?: { <name>: { id, url } }, doc?: <url> }. Each part merges into what is recorded and
// stamps the time. A reference the patch gives must be usable (https url or an id), or nothing is written.
export function recordPublish(runFile, patch, now = new Date()) {
  const file = publishFile(runFile), at = now.toISOString();
  const rec = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  if (patch.remote) {
    const r = ref(patch.remote);
    if (!r) throw new Error("the remote needs an https url or an id");
    rec.remote = { ...r, at, ...(rec.remote?.files && { files: rec.remote.files }) }; // replaced whole: never an old url beside a new id
  }
  const given = Object.entries(patch.files ?? {});
  if (given.length) {
    const files = cleanFiles(patch.files);
    const bad = given.find(([n]) => !files[n]);
    if (bad) throw new Error(`file "${bad[0]}": the name must be a plain file name and it needs an https url or an id`);
    rec.remote = { ...rec.remote, files: { ...rec.remote?.files, ...files } };
  }
  if (patch.doc !== undefined && patch.doc !== null) {
    const url = httpsUrl(patch.doc);
    if (!url) throw new Error("the document link must be an https link");
    rec.doc = { url, at };
  }
  writeFileSync(file, JSON.stringify(rec, null, 2) + "\n");
  return { file, rec };
}
