import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = new URL("../skills/play/scripts/assignee.mjs", import.meta.url).pathname;
const home = () => { const h = mkdtempSync(join(tmpdir(), "runit-asg-")); mkdirSync(join(h, "runs"), { recursive: true }); return h; };
const run = (h, ...a) => spawnSync("node", [SCRIPT, ...a], { env: { ...process.env, RUNIT_HOME: h }, encoding: "utf8" });
const rec = { key: "SC-1", runnerId: "u-1", returnId: "u-2", returnName: 'Ana "the $(whoami)" Lima', returnSource: "previous assignee", handedBack: false };

test("path prints the file; show reports none, the record, or a bad shape; done marks it handed back", () => {
  const h = home();
  const path = run(h, "path", "SC-1").stdout.trim();
  assert.equal(path, join(h, "runs", "SC-1-assignee.json"));
  assert.equal(run(h, "show", "SC-1").stdout.trim(), "none");
  writeFileSync(path, JSON.stringify(rec)); // quotes and $(…) in a name are plain data
  assert.deepEqual(JSON.parse(run(h, "show", "SC-1").stdout), rec);
  assert.equal(run(h, "done", "SC-1").status, 0);
  assert.equal(JSON.parse(readFileSync(path, "utf8")).handedBack, true);
  assert.equal(JSON.parse(readFileSync(path, "utf8")).returnName, rec.returnName);
  writeFileSync(path, JSON.stringify({ ...rec, handedBack: "no" }));
  const bad = run(h, "show", "SC-1");
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /shape/);
  writeFileSync(path, JSON.stringify({ ...rec, key: "OTHER-1" }));
  assert.notEqual(run(h, "show", "SC-1").status, 0);
});

test("a key that could leave the runs folder is refused", () => {
  const h = home();
  for (const key of ["../x", "a/b", ".hidden", "", "a b"]) assert.notEqual(run(h, "path", key).status, 0, key);
});
