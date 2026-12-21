import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { loadLocal } from "../lib/listing.mjs";
import { readPublish } from "../lib/publish.mjs";
import { createPanel } from "../panel/server.ts";

const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const R1 = example.runId; // 20261207-1432-ab12

// The local store: ~/.runit/tickets/<KEY>/ with flat files named after the run.
function mirror() {
  const root = mkdtempSync(join(tmpdir(), "runit-store-"));
  const dir = join(root, "PJM-123");
  mkdirSync(dir);
  mkdirSync(join(root, ".cache"));
  const run2 = { ...example, runId: "20261208-0900-cd34", startedAt: "2026-12-08T09:00:00Z", finishedAt: "2026-12-08T09:05:00Z", video: { path: "20261208-0900-cd34.webm" } };
  writeFileSync(join(dir, `${R1}-run.json`), JSON.stringify(example));
  writeFileSync(join(dir, `${R1}.webm`), "BINARYDATA");
  writeFileSync(join(dir, `${R1}-Q1.png`), "PNG");
  writeFileSync(join(dir, `${R1}-A1_step-1.png`), "PNG");
  writeFileSync(join(dir, `${R1}-publish.json`), JSON.stringify({ remote: { provider: "store", url: "https://store.example/F1", at: "2026-12-07T15:00:00Z" } }));
  writeFileSync(join(dir, `20261208-0900-cd34-run.json`), JSON.stringify(run2));
  writeFileSync(join(dir, "notes.txt"), "ignored");
  return { root, dir };
}

test("the local mirror gives the same runs as the remote copy would: clips, screenshots and the publish record by run", async () => {
  const { root, dir } = mirror();
  const { runs, media } = await loadLocal(root);
  assert.deepEqual(runs.map((k) => k.key), ["PJM-123"]);
  assert.equal(runs[0].localPath, dir);
  const [newer, older] = runs[0].runs; // newest first
  assert.deepEqual([newer.runId, older.runId], ["20261208-0900-cd34", R1]);
  assert.equal(older.clips[0].name, `${R1}.webm`);
  assert.equal(media.get(older.clips[0].id).path, join(dir, `${R1}.webm`));
  assert.ok(media.get(older.shots[`${R1}-Q1.png`]));
  assert.equal(older.publish.remote.url, "https://store.example/F1");
  assert.equal(newer.publish, null); // nothing recorded, so nothing claimed
  assert.ok(![...media.values()].some((f) => f.name.endsWith(".json") || f.name === "notes.txt"));
});

test("a missing mirror is an empty list, a broken run file is reported on its ticket", async () => {
  assert.deepEqual((await loadLocal(join(tmpdir(), "runit-no-such-dir"))).runs, []);
  const { root, dir } = mirror();
  writeFileSync(join(dir, "broken-run.json"), "{not json");
  const { runs } = await loadLocal(root);
  assert.equal(runs[0].runs.length, 0);
  assert.ok(runs[0].error);
});

test("readPublish keeps only what is a recorded fact", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-pub-"));
  const f = join(dir, "x-publish.json");
  assert.equal(readPublish(f), null);
  writeFileSync(f, JSON.stringify({ remote: { url: "" }, doc: { url: "https://d.example" } }));
  assert.deepEqual(readPublish(f), { doc: { url: "https://d.example", at: null } }); // empty or wrongly typed fields are not records
  writeFileSync(f, JSON.stringify({ remote: { url: "javascript:alert(1)", id: "" }, doc: { url: "http://d.example" } }));
  assert.deepEqual(readPublish(f), {}); // only https links are records
  writeFileSync(f, JSON.stringify({ remote: { provider: "p", url: "https://s.example/f", files: { "a.webm": { id: "1" }, "../b.webm": { id: "2" }, "c.png": {} } } }));
  assert.deepEqual(readPublish(f).remote.files, { "a.webm": { id: "1" } });
  writeFileSync(f, "nope");
  assert.equal(readPublish(f), null);
});

const listen = async (opts) => { const srv = createPanel(opts); srv.listen(0, "127.0.0.1"); await once(srv, "listening"); return { srv, base: `http://127.0.0.1:${srv.address().port}` }; };

test("server: runs and media come from the local mirror (ranged, only known files)", async () => {
  const { root, dir } = mirror();
  const { srv, base } = await listen({ localDir: root });
  try {
    assert.match(await (await fetch(base + "/")).text(), /<title>runit<\/title>/);
    const j = await (await fetch(base + "/api/runs")).json();
    assert.equal(j.keys[0].key, "PJM-123");
    assert.ok(j.keys[0].localPath.endsWith("PJM-123"));
    const id = j.keys[0].runs.find((r) => r.runId === R1).clips[0].id;
    const full = await fetch(`${base}/media/${id}`);
    assert.equal(await full.text(), "BINARYDATA");
    assert.equal(full.headers.get("content-type"), "video/webm");
    const part = await fetch(`${base}/media/${id}`, { headers: { range: "bytes=2-4" } });
    assert.equal(part.status, 206);
    assert.equal(await part.text(), "NAR");
    assert.equal((await fetch(`${base}/media/${id}`, { headers: { range: "bytes=99-" } })).status, 416);
    assert.equal((await fetch(base + "/media/lnotinlisting")).status, 404);
    assert.equal((await fetch(base + "/media/..%2F..%2Fetc%2Fpasswd")).status, 404);
    // a file added later is served after a rescan
    writeFileSync(join(dir, `${R1}.webm`), "LATER");
    const j2 = await (await fetch(base + "/api/runs?refresh=1")).json();
    const again = j2.keys[0].runs.find((r) => r.runId === R1).clips;
    assert.equal(again.length, 1); // one clip per run
    assert.equal(await (await fetch(`${base}/media/${again[0].id}`)).text(), "LATER");
  } finally { srv.close(); }
});

test("server: it asks no one whether anything was pushed; there is no remote or publish endpoint", async () => {
  const { root } = mirror();
  const { srv, base } = await listen({ localDir: root });
  try { assert.equal((await fetch(base + "/api/publish")).status, 404); } finally { srv.close(); }
});

test("the Summary endpoints read, and only overwrite an existing summary, from this host", async () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-summary-"));
  mkdirSync(join(dir, "SC-1"));
  writeFileSync(join(dir, "SC-1", "R1-summary.md"), "# summary");
  const srv = createPanel({ localDir: dir, loadLocalRuns: async () => ({ runs: [], media: new Map() }) });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const got = await (await fetch(`${base}/api/summary?key=SC-1`)).json();
    assert.deepEqual(got.summaries.map((d) => [d.base, d.text]), [["R1", "# summary"]]);
    assert.equal((await fetch(`${base}/api/summary?key=..%2Fx`)).status, 400);
    const put = (path, headers = {}) => fetch(`${base}/api/summary/${path}`, { method: "PUT", body: "# edited", headers });
    assert.equal((await put("SC-1/R1")).status, 200);
    assert.equal(readFileSync(join(dir, "SC-1", "R1-summary.md"), "utf8"), "# edited");
    assert.equal((await put("SC-1/NOPE")).status, 404); // never creates files
    assert.equal(existsSync(join(dir, "SC-1", "NOPE-summary.md")), false);
    assert.equal((await put("SC-1/R1", { origin: "http://evil.example" })).status, 403);
  } finally { srv.close(); }
});

test("files deleted locally but recorded as held remotely stay listed as remote links; the delete endpoint only frees recorded files", async () => {
  const { root, dir } = mirror();
  const clip = `${R1}.webm`;
  const rec = (files) => writeFileSync(join(dir, `${R1}-publish.json`), JSON.stringify({ remote: { url: "https://store.example/F1", at: "2026-12-07T15:00:00Z", files } }));
  const { srv, base } = await listen({ localDir: root });
  try {
    const del = (extra = {}) => fetch(`${base}/api/local/PJM-123/${R1}`, { method: "DELETE", ...extra });
    rec({}); // uploaded, but the clip's reference was not recorded
    assert.equal((await del()).status, 409); // nothing is deleted without its reference
    assert.ok(existsSync(join(dir, clip)));
    rec({ [clip]: { id: "DRIVECLIP", url: "https://store.example/c" } }); // the screenshots are still not recorded
    assert.equal((await del()).status, 409);
    rec({ [clip]: { id: "DRIVECLIP", url: "https://store.example/c" }, [`${R1}-Q1.png`]: { url: "https://store.example/q1" }, [`${R1}-A1_step-1.png`]: { id: "DA1" } });
    assert.equal((await del({ headers: { origin: "http://evil.example" } })).status, 403);
    const ok = await del();
    assert.equal(ok.status, 200);
    assert.ok(!existsSync(join(dir, clip)));
    assert.ok(existsSync(join(dir, `${R1}-run.json`))); // the run file stays
    const run = (await (await fetch(`${base}/api/runs?refresh=1`)).json()).keys[0].runs.find((r) => r.runId === R1);
    assert.deepEqual(run.clips, []);
    assert.deepEqual(run.remoteClips.map((c) => c.id), [`r:${clip}`]);
    assert.equal(run.shots[`${R1}-Q1.png`], `r:${R1}-Q1.png`); // screenshots link to the remote too
  } finally { srv.close(); }
});

test("?force=1 deletes even files no remote copy is recorded for; without it they are refused", async () => {
  const { root, dir } = mirror();
  const { srv, base } = await listen({ localDir: root });
  try {
    assert.equal((await fetch(`${base}/api/local/PJM-123/${R1}`, { method: "DELETE" })).status, 409); // no references recorded
    assert.ok(existsSync(join(dir, `${R1}.webm`)));
    assert.equal((await fetch(`${base}/api/local/PJM-123/${R1}?force=1`, { method: "DELETE" })).status, 200);
    assert.ok(!existsSync(join(dir, `${R1}.webm`)) && !existsSync(join(dir, `${R1}-Q1.png`)));
    assert.ok(existsSync(join(dir, `${R1}-run.json`)));
  } finally { srv.close(); }
});

test("deleting a whole entry removes the ticket folder, but only when every run is held remotely (or forced), and only from this page", async () => {
  const { root, dir } = mirror(); // R1 has a remote marker, the second run has none
  const { srv, base } = await listen({ localDir: root });
  const del = (path, init = {}) => fetch(`${base}/api/local/${path}`, { method: "DELETE", ...init });
  try {
    const refused = await del("PJM-123");
    assert.equal(refused.status, 409);
    assert.deepEqual((await refused.json()).runs, ["20261208-0900-cd34"]);
    assert.ok(existsSync(dir));
    assert.equal((await del("PJM-123?force=1", { headers: { origin: "http://evil.example" } })).status, 403);
    assert.equal((await del(".cache?force=1")).status, 400); // hidden folders are never an entry
    assert.ok(existsSync(join(root, ".cache")));
    assert.equal((await del("NOPE")).status, 404);
    writeFileSync(join(dir, "20261208-0900-cd34-publish.json"), JSON.stringify({ remote: { url: "https://store.example/F1", at: "t" } }));
    assert.equal((await del("PJM-123")).status, 409); // every run has its marker, but the clip and screenshots are not recorded as uploaded
    writeFileSync(join(dir, `${R1}-publish.json`), JSON.stringify({ remote: { url: "https://store.example/F1", at: "t", files: { [`${R1}.webm`]: { id: "A" }, [`${R1}-Q1.png`]: { id: "B" }, [`${R1}-A1_step-1.png`]: { id: "C" } } } }));
    assert.equal((await del("PJM-123")).status, 200); // now everything is held remotely
    assert.ok(!existsSync(dir));
    assert.deepEqual((await (await fetch(`${base}/api/runs?refresh=1`)).json()).keys, []);
  } finally { srv.close(); }
  const b = mirror();
  const s2 = await listen({ localDir: b.root });
  try { assert.equal((await fetch(`${s2.base}/api/local/PJM-123?force=1`, { method: "DELETE" })).status, 200); assert.ok(!existsSync(b.dir)); } finally { s2.srv.close(); }
});
