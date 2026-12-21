// Reads the local store: ~/.runit/tickets/<KEY>/ holds, flat, <run-id>-run.json, <run-id>.webm, <run-id>-<name>.png and the
// local-only <run-id>-publish.json (see SKILL.md, Where files go). Whatever the markers say is held remotely and is no longer
// here stays listed, as a link; runs come out of runsOfFolder.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { readPublish } from "./publish.mjs";
import { runsOfFolder } from "./runs.mjs";
import { mirrorDir } from "./home.mjs";

const TYPES = { ".json": "application/json", ".webm": "video/webm", ".png": "image/png" };
const idOf = (path) => "l" + createHash("sha1").update(path).digest("hex").slice(0, 16);

// { runs: [{ key, folderId: null, localPath, modifiedTime, runs }], media: Map(id -> { id, name, path, ... }) }
export async function loadLocal(root = mirrorDir()) {
  const media = new Map();
  const out = [];
  let dirs = [];
  try { dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")); } catch { /* no mirror yet */ }
  for (const d of dirs) {
    const dir = join(root, d.name);
    const files = readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && TYPES[extname(f.name).toLowerCase()]).map((f) => {
      const path = join(dir, f.name), st = statSync(path);
      return { id: idOf(path), name: f.name, path, mimeType: TYPES[extname(f.name).toLowerCase()], size: st.size, modifiedTime: st.mtime.toISOString() };
    });
    for (const f of files) if (f.mimeType !== TYPES[".json"]) media.set(f.id, f);
    // Files recorded as held remotely and deleted locally stay listed (id "r:<its link, or its name when it has none>"; never in `media`).
    const publishes = new Map(readdirSync(dir).filter((n) => n.endsWith("-publish.json")).map((n) => [n.slice(0, -"-publish.json".length), readPublish(join(dir, n))]));
    const have = new Set(files.map((f) => f.name));
    const listed = [...files];
    for (const rec of publishes.values()) for (const [name, f] of Object.entries(rec?.remote?.files ?? {})) {
      const mimeType = TYPES[extname(name).toLowerCase()];
      if (mimeType && mimeType !== TYPES[".json"] && !have.has(name)) { have.add(name); listed.push({ id: "r:" + name, name, mimeType, size: 0, modifiedTime: rec.remote.at ?? "" }); }
    }
    const modifiedTime = files.map((f) => f.modifiedTime).sort().at(-1) ?? statSync(dir).mtime.toISOString();
    try {
      const runs = await runsOfFolder(d.name, { id: null }, listed, (rf) => JSON.parse(readFileSync(rf.path, "utf8")));
      for (const r of runs) {
        r.publish = publishes.get(r.runId) ?? null;
        // clips that exist only remotely are kept apart: they cannot be played here, only opened there
        r.remoteClips = r.clips.filter((c) => c.id.startsWith("r:"));
        r.clips = r.clips.filter((c) => !c.id.startsWith("r:"));
      }
      out.push({ key: d.name, folderId: null, localPath: dir, modifiedTime, runs });
    } catch (e) {
      out.push({ key: d.name, folderId: null, localPath: dir, modifiedTime, runs: [], error: String(e.message ?? e).split("\n")[0] });
    }
  }
  out.sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
  return { runs: out, media };
}
