import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { recordPublish, publishFile } from "../lib/publish.mjs";

const SCRIPT = new URL("../skills/play/scripts/record-publish.mjs", import.meta.url).pathname;
const mk = (runId = "SC-1-a") => {
  const dir = mkdtempSync(join(tmpdir(), "runit-pub-"));
  writeFileSync(join(dir, `${runId}-run.json`), JSON.stringify({ runId }));
  return { dir, run: join(dir, `${runId}-run.json`) };
};

test("the record sits beside the run file, named after the run", () => {
  const { dir, run } = mk();
  assert.equal(publishFile(run), join(dir, "SC-1-a-publish.json"));
});

test("each step merges into the record and stamps its own time", () => {
  const { run } = mk();
  recordPublish(run, { remote: { provider: "store", url: "https://store.example/F1", id: "F1" } }, new Date("2026-12-11T10:00:00Z"));
  const { file, rec } = recordPublish(run, { doc: "https://docs.example/d/1" }, new Date("2026-12-11T10:05:00Z"));
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), rec);
  assert.deepEqual(rec.remote, { provider: "store", url: "https://store.example/F1", id: "F1", at: "2026-12-11T10:00:00.000Z" });
  assert.deepEqual(rec.doc, { url: "https://docs.example/d/1", at: "2026-12-11T10:05:00.000Z" });
  assert.equal(rec.jira, undefined); // Jira posting is not recorded at all
});

test("a run without a usable runId is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-pub-"));
  writeFileSync(join(dir, "a.json"), JSON.stringify({ runId: "../x" }));
  assert.throws(() => publishFile(join(dir, "a.json")), /not usable/);
  writeFileSync(join(dir, "b.json"), "{}");
  assert.throws(() => publishFile(join(dir, "b.json")), /no runId/);
});

test("CLI records for every run given, and refuses a call that records nothing", () => {
  const a = mk("R-a"), b = mk("R-b");
  const ok = spawnSync("node", [SCRIPT, a.run, b.run, "--url", "https://store.example/F9"], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(existsSync(join(a.dir, "R-a-publish.json")) && existsSync(join(b.dir, "R-b-publish.json")));
  assert.equal(spawnSync("node", [SCRIPT, a.run], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync("node", [SCRIPT, a.run, "--jira-comment", "5"], { encoding: "utf8" }).status, 2); // no such flag any more
  assert.equal(spawnSync("node", [SCRIPT, join(a.dir, "nope.json"), "--doc", "https://d.example"], { encoding: "utf8" }).status, 1);
});

test("--file and --file-url record each uploaded file by name, merging with earlier ones", () => {
  const a = mk("R-f");
  const call = (...x) => spawnSync("node", [SCRIPT, a.run, ...x], { encoding: "utf8" });
  assert.equal(call("--provider", "store", "--url", "https://store.example/F1", "--id", "F1", "--file", "R-f.webm=idClip", "--file-url", "R-f.webm=https://store.example/c").status, 0);
  assert.equal(call("--file", "R-f-A1_step-1.png=idShot").status, 0);
  const rec = JSON.parse(readFileSync(join(a.dir, "R-f-publish.json"), "utf8"));
  assert.deepEqual([rec.remote.provider, rec.remote.url, rec.remote.id], ["store", "https://store.example/F1", "F1"]);
  assert.deepEqual(rec.remote.files, { "R-f.webm": { id: "idClip", url: "https://store.example/c" }, "R-f-A1_step-1.png": { id: "idShot" } });
  assert.equal(call("--file", "no-equals-sign").status, 2);
});

test("links must be https and names plain: nothing is written otherwise", () => {
  const a = mk("R-g");
  assert.throws(() => recordPublish(a.run, { remote: { url: "javascript:alert(1)" } }), /https url or an id/);
  assert.throws(() => recordPublish(a.run, { files: { "x.webm": { url: "http://insecure.example/x" } } }), /https url or an id/);
  assert.throws(() => recordPublish(a.run, { files: { "../x.webm": { id: "1" } } }), /plain file name/);
  assert.throws(() => recordPublish(a.run, { doc: "http://insecure.example/d" }), /https/);
  assert.ok(!existsSync(join(a.dir, "R-g-publish.json")));
});
