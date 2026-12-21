import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { owed, unrecorded, storageKind } from "../skills/play/scripts/published.mjs";

const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const S = new URL("../skills/play/scripts/", import.meta.url).pathname;
function setup() {
  const home = mkdtempSync(join(tmpdir(), "runit-pub-")), dir = join(home, ".runit", "tickets", "SC-1");
  mkdirSync(dir, { recursive: true });
  const run = (id, mtime) => { const f = join(dir, `${id}-run.json`); writeFileSync(f, JSON.stringify({ ...example, runId: id })); utimesSync(f, mtime, mtime); return f; };
  return { home, dir, run, mirror: join(home, ".runit", "tickets") };
}
const old = new Date("2026-01-01"), now = new Date();

test("runs from this test run without a remote marker are reported; earlier runs and marked runs are not", () => {
  const { dir, run, mirror } = setup();
  run("OLD", old); run("DONE", now); run("TODO", now);
  writeFileSync(join(dir, "DONE-publish.json"), JSON.stringify({ remote: { url: "https://store.example/F", at: "t", files: { "20261207-1432-ab12.webm": { id: "id1" } } } }));
  run("NOFILES", now); writeFileSync(join(dir, "NOFILES-publish.json"), JSON.stringify({ remote: { url: "https://store.example/F", at: "t" } })); // folder but no clip id: incomplete
  writeFileSync(join(dir, "TODO-publish.json"), JSON.stringify({ doc: { url: "https://d" } })); // another step is not a remote marker
  assert.deepEqual(unrecorded("SC-1", "2026-06-01T00:00:00Z", mirror).map((m) => m.runId).sort(), ["NOFILES", "TODO"]);
  assert.deepEqual(unrecorded("SC-NONE", "2026-06-01T00:00:00Z", mirror), []);
});

test("clear is refused in the publishing phase until the marker exists; the Stop hook blocks once", () => {
  const { home, dir, run } = setup();
  const f = run("R1", now);
  const env = { ...process.env, HOME: home, RUNIT_HOME: undefined };
  const marker = join(home, ".runit", "active-run.json");
  writeFileSync(marker, JSON.stringify({ key: "SC-1", phase: "publishing", startedAt: new Date(now - 60000).toISOString(), updatedAt: new Date().toISOString() }));
  const clear = (...a) => spawnSync("node", [S + "active-run.mjs", "clear", "--file", marker, ...a], { env, encoding: "utf8" });
  const hook = (input) => spawnSync("node", [S + "ensure-published.mjs"], { env, input: JSON.stringify(input), encoding: "utf8" }).stdout;

  assert.equal(JSON.parse(hook({})).decision, "block");
  assert.equal(hook({ stop_hook_active: true }), ""); // never traps the session
  const r = clear(); assert.equal(r.status, 1); assert.match(r.stderr, /R1/);
  execFileSync("node", [S + "record-publish.mjs", f, "--url", "https://store.example/FOLD", "--file", "20261207-1432-ab12.webm=FILEID"], { env });
  assert.match(JSON.parse(hook({})).reason, /summary is not written/); // the marker alone is not enough
  assert.match(clear().stderr, /summary\.mjs/);
  execFileSync("node", [S + "summary.mjs", f, "--out", join(dir, "R1-summary.md")], { env });
  assert.equal(hook({}), "");
  assert.equal(clear().status, 0);

  const g = run("R2", now);
  writeFileSync(marker, JSON.stringify({ key: "SC-1", phase: "publishing", startedAt: new Date(now - 60000).toISOString(), updatedAt: new Date().toISOString() }));
  assert.equal(clear().status, 1);
  assert.equal(clear("--unpublished").status, 0); // the upload really failed: said out loud
  void g; void dir;
});

test("with local storage no remote marker is owed, but the summary still is; an unreadable setting counts as remote", () => {
  const { home, dir, run, mirror } = setup();
  run("L1", now);
  const since = "2026-06-01T00:00:00Z";
  assert.match(owed("SC-1", since, mirror, "remote").join("\n"), /no complete remote marker/);
  const local = owed("SC-1", since, mirror, "local");
  assert.equal(local.length, 1);
  assert.match(local[0], /summary is not written/);
  writeFileSync(join(dir, "L1-summary.md"), "x");
  assert.deepEqual(owed("SC-1", since, mirror, "local"), []);
  // the default kind is read from the settings: local when set so, remote when the file is unusable
  mkdirSync(join(home, ".runit"), { recursive: true });
  const cfg = join(home, ".runit", "config.json"), prev = process.env.RUNIT_HOME;
  process.env.RUNIT_HOME = join(home, ".runit");
  try {
    writeFileSync(cfg, JSON.stringify({ storage: { kind: "local" } }));
    assert.equal(storageKind(), "local");
    writeFileSync(cfg, "{ not json");
    assert.equal(storageKind(), "remote");
  } finally { if (prev === undefined) delete process.env.RUNIT_HOME; else process.env.RUNIT_HOME = prev; }
});
