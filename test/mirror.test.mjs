import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fingerprint, freeEntry, freeRunFiles, planEntry, planRunFiles } from "../lib/mirror.mjs";
import { recordPublish } from "../lib/publish.mjs";

function mirror() {
  const root = mkdtempSync(join(tmpdir(), "runit-mirror-")), dir = join(root, "SC-1");
  mkdirSync(dir);
  const clip = join(dir, "r1.webm");
  writeFileSync(clip, "x");
  const listing = (drive) => ({
    media: new Map([["m1", { name: "r1.webm", path: clip }]]),
    runs: [{ key: "SC-1", runs: [{ runId: "r1", clips: [{ id: "m1" }], shots: {}, publish: drive ? { remote: { url: "https://store.example/F", files: { "r1.webm": { id: "ID" } } } } : null }] }],
  });
  return { root, dir, clip, listing };
}

test("a run's files go only when a remote copy is recorded, unless forced", () => {
  const m = mirror();
  const refused = freeRunFiles(m.listing(false), "SC-1", "r1");
  assert.deepEqual([refused.status, refused.files], [409, ["r1.webm"]]);
  assert.ok(existsSync(m.clip));
  assert.equal(freeRunFiles(m.listing(false), "SC-1", "nope").status, 404);
  assert.deepEqual(freeRunFiles(m.listing(true), "SC-1", "r1").deleted, ["r1.webm"]);
  assert.ok(!existsSync(m.clip));
  const f = mirror();
  assert.equal(freeRunFiles(f.listing(false), "SC-1", "r1", { force: true }).status, 200);
});

test("a whole entry goes only when every run is held remotely, unless forced; dot keys are refused", () => {
  const m = mirror();
  assert.equal(freeEntry(m.listing(false), m.root, "SC-1").status, 409);
  assert.equal(freeEntry(m.listing(false), m.root, ".hidden").status, 400);
  assert.equal(freeEntry(m.listing(false), m.root, "TKT-9").status, 404);
  assert.ok(existsSync(m.dir));
  assert.equal(freeEntry(m.listing(true), m.root, "SC-1").status, 200);
  assert.ok(!existsSync(m.dir));
});

test("a broken entry is refused without force, and a listing from another root is not deleted", () => {
  const m = mirror(), l = m.listing(true);
  l.runs[0].error = "bad run file";
  assert.equal(freeEntry(l, m.root, "SC-1").status, 409);
  const other = m.listing(true);
  other.runs[0].localPath = join(tmpdir(), "elsewhere", "SC-1");
  assert.equal(freeEntry(other, m.root, "SC-1").status, 400);
  assert.ok(existsSync(m.dir));
  // inherited property names are not "recorded as held remotely"
  const l2 = m.listing(false);
  l2.media.get("m1").name = "constructor";
  assert.equal(freeRunFiles(l2, "SC-1", "r1").status, 409);
});

test("stored data names files and never holds an absolute path", () => {
  const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
  const dir = mkdtempSync(join(tmpdir(), "runit-abs-")), runFile = join(dir, `${example.runId}-run.json`);
  writeFileSync(runFile, JSON.stringify(example));
  const { rec } = recordPublish(runFile, { remote: { provider: "store", url: "https://store.example/F", id: "FOLDERID" }, files: { "a.webm": { id: "FILEID", url: "https://store.example/F/a.webm" } }, doc: "https://docs.example/d/x" });
  const absolute = (v) => typeof v === "string" && /^(\/|~|[A-Za-z]:[\\/])/.test(v);
  const walk = (o) => Object.entries(o ?? {}).flatMap(([k, v]) => (v && typeof v === "object" ? walk(v) : /path|file|clip|shot/i.test(k) && absolute(v) ? [k] : []));
  assert.deepEqual(walk(example), []);
  assert.deepEqual(walk(rec), []);
  assert.ok(Object.keys(rec.remote.files).every((n) => !/[\\/]/.test(n)));
});

// A listing with `runs`: [{ runId, clips: [name], shots: [name], files: { name: id } | null }]; one media entry per name.
function entry(root, runs) {
  const media = new Map(), dir = join(root, "SC-2");
  mkdirSync(dir, { recursive: true });
  const file = (name) => { const path = join(dir, name); writeFileSync(path, "x"); media.set(name, { name, path }); return name; };
  return { dir, listing: { media, runs: [{ key: "SC-2", localPath: dir, runs: runs.map((r) => ({
    runId: r.runId, clips: r.clips.map((n) => ({ id: file(n) })), shots: Object.fromEntries(r.shots.map((n) => [n, file(n)])),
    publish: r.files ? { remote: { url: "https://store.example/F", files: r.files } } : null })) }] } };
}

test("a whole entry needs every clip and screenshot recorded, not just a folder marker", () => {
  const root = mkdtempSync(join(tmpdir(), "runit-mirror-"));
  const { listing } = entry(root, [{ runId: "r1", clips: ["r1.webm"], shots: ["r1-a.png"], files: {} }]);
  const p = planEntry(listing, root, "SC-2");
  assert.deepEqual([p.status, p.files.sort()], [409, ["r1-a.png", "r1.webm"]]);
  const done = entry(root, [{ runId: "r1", clips: ["r1.webm"], shots: [], files: { "r1.webm": { id: "ID" } } }]);
  assert.equal(planEntry(done.listing, root, "SC-2").status, 200);
  const forced = planEntry(listing, root, "SC-2", { force: true });
  assert.equal(forced.localOnly.length, 2, "forced files are marked as only on this machine");
});

test("a screenshot a newer run carries over is covered by the older run's marker, and is listed once", () => {
  const root = mkdtempSync(join(tmpdir(), "runit-mirror-"));
  const { listing } = entry(root, [{ runId: "old", clips: ["old.webm"], shots: ["old-a.png"], files: { "old.webm": { id: "1" }, "old-a.png": { id: "2" } } }]);
  const t = listing.runs[0];
  t.runs.push({ runId: "new", clips: [], shots: { "old-a.png": "old-a.png" }, publish: { remote: { url: "https://store.example/F", files: {} } } }); // carried over by fillAcs
  assert.equal(planRunFiles(listing, "SC-2", "new").status, 200);
  const all = [...planRunFiles(listing, "SC-2", "old").files, ...planRunFiles(listing, "SC-2", "new").files];
  assert.equal(new Set(all).size, 2);
});

test("a dangling link inside an entry does not break the fingerprint", () => {
  const root = mkdtempSync(join(tmpdir(), "runit-mirror-")), { dir, listing } = entry(root, [{ runId: "r1", clips: [], shots: [], files: {} }]);
  symlinkSync(join(root, "nowhere"), join(dir, "dangling"));
  const p = planEntry(listing, root, "SC-2");
  assert.equal(typeof fingerprint(p.files), "string");
});

test("freeing an entry refuses a session usage file no remote copy is recorded for", () => {
  const m = mirror();
  writeFileSync(join(m.dir, "r1-session-usage.json"), "{}");
  const refused = freeEntry({ ...m.listing(true), runs: [{ ...m.listing(true).runs[0], localPath: m.dir }] }, m.root, "SC-1");
  assert.deepEqual([refused.status, refused.files], [409, ["r1-session-usage.json"]]);
  const l = m.listing(true);
  l.runs[0].localPath = m.dir;
  l.runs[0].runs[0].publish.remote.files["r1-session-usage.json"] = { id: "U" };
  assert.equal(freeEntry(l, m.root, "SC-1").status, 200);
});
