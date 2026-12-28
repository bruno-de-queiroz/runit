import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readActive, setActive, clearActive, cleanPatch, testingGap, MAX_AGE_MS } from "../skills/play/scripts/active-run.mjs";
process.env.RUNIT_NO_UPDATE_CHECK = "1"; // doctor would otherwise ask git for the latest release

const file = () => join(mkdtempSync(join(tmpdir(), "runit-active-")), "active-run.json");
const T0 = Date.parse("2026-12-10T10:00:00Z");

test("nothing is active without a marker", () => assert.equal(readActive(file()), null));

test("set records the run, keeps startedAt for the same ticket, and refreshes updatedAt", () => {
  const f = file();
  assert.equal(setActive({ key: "SC-1", journey: "admins", phase: "testing" }, f, T0).ok, true);
  setActive({ key: "SC-1", phase: "publishing" }, f, T0 + 60_000);
  const a = readActive(f, T0 + 60_000);
  assert.equal(a.startedAt, "2026-12-10T10:00:00.000Z");
  assert.equal(a.journey, "admins");
  assert.equal(a.phase, "publishing");
  assert.equal(a.updatedAt, "2026-12-10T10:01:00.000Z");
});

test("another ticket's live marker is not taken over silently; with replace it starts a fresh one", () => {
  const f = file();
  setActive({ key: "SC-1", journey: "admins", phase: "testing" }, f, T0);
  const refused = setActive({ key: "SC-2" }, f, T0 + 1000);
  assert.equal(refused.ok, false); assert.match(refused.problem, /SC-1.*in progress/);
  assert.equal(readActive(f, T0 + 1000).key, "SC-1");
  setActive({ key: "SC-2", replace: true }, f, T0 + 1000);
  const a = readActive(f, T0 + 1000);
  assert.equal(a.key, "SC-2");
  assert.equal(a.journey, undefined);
  assert.equal(a.phase, "setup");
});

test("a marker nobody refreshed expires, so a crashed run does not look active", () => {
  const f = file();
  setActive({ key: "SC-1", phase: "testing" }, f, T0);
  assert.ok(readActive(f, T0 + MAX_AGE_MS));
  assert.equal(readActive(f, T0 + MAX_AGE_MS + 1), null);
});

test("bad input is refused, clear removes the marker", () => {
  const f = file();
  assert.equal(setActive({ phase: "testing" }, f, T0).ok, false);
  assert.equal(setActive({ key: "SC-1", phase: "nope" }, f, T0).ok, false);
  setActive({ key: "SC-1" }, f, T0);
  clearActive(f);
  assert.equal(existsSync(f), false);
});

test("CLI: set then clear", () => {
  const f = file(), s = new URL("../skills/play/scripts/active-run.mjs", import.meta.url).pathname;
  assert.equal(spawnSync("node", [s, "set", "--key", "TKT-9", "--phase", "extract", "--file", f]).status, 0);
  assert.equal(JSON.parse(readFileSync(f, "utf8")).phase, "extract");
  assert.equal(spawnSync("node", [s, "set", "--phase", "x", "--file", f]).status, 2);
  assert.equal(spawnSync("node", [s, "clear", "--file", f]).status, 0);
  assert.equal(existsSync(f), false);
});

test("the details the In progress page shows are kept, merged, and cut to a safe size", () => {
  const f = file();
  setActive({ key: "SC-1", env: "https://mc.example.com/p", params: [{ label: "Project", value: "p" }, { label: "Locale", value: "en" }, { label: "", value: "x" }], title: "A title\u0007x" }, f, T0);
  setActive({ key: "SC-1", phase: "testing", acs: [{ id: "A1", text: "t".repeat(500), status: "PASS" }, { id: "A2", text: "u", status: "maybe" }, { text: "no id" }] }, f, T0 + 1000);
  const a = readActive(f, T0 + 1000);
  assert.deepEqual([a.env, a.params, a.title], ["https://mc.example.com/p", [{ label: "Project", value: "p" }, { label: "Locale", value: "en" }], "A title x"]);
  assert.deepEqual(a.acs.map((c) => [c.id, c.text.length, c.status]), [["A1", 300, "PASS"], ["A2", 1, undefined]]);
});

test("an environment that is not an http(s) address is dropped; more than 100 criteria are cut", () => {
  assert.equal(cleanPatch({ env: "javascript:alert(1)" }).env, "");
  assert.equal(cleanPatch({ acs: Array.from({ length: 150 }, (_, i) => ({ id: `A${i}`, text: "x" })) }).acs.length, 100);
});

test("testing cannot start before the marker holds the environment and the criteria", () => {
  const f = file();
  setActive({ key: "SC-1", phase: "extract" }, f, T0);
  assert.match(testingGap({ key: "SC-1", phase: "testing" }, f, T0), /--env.*--acs-file/);
  assert.equal(testingGap({ key: "SC-1", phase: "extract" }, f, T0), null);
  setActive({ key: "SC-1", env: "https://x.example.com/p" }, f, T0);
  assert.match(testingGap({ key: "SC-1", phase: "testing" }, f, T0), /--acs-file/);
  const acs = [{ id: "A1", text: "t", journey: "admins" }];
  assert.match(testingGap({ key: "SC-1", phase: "testing", acs }, f, T0), /--confirmed/);
  assert.equal(testingGap({ key: "SC-1", phase: "testing", acs, confirmedAt: "2026-12-14T10:00:00Z" }, f, T0), null);
  setActive({ key: "SC-1", acs, confirmedAt: "2026-12-14T10:00:00Z" }, f, T0);
  assert.equal(testingGap({ key: "SC-1", phase: "testing" }, f, T0), null);
  setActive({ key: "SC-1", acs: [...acs, { id: "A2", text: "new" }] }, f, T0 + 1); // the list changed: it needs a new yes
  assert.match(testingGap({ key: "SC-1", phase: "testing" }, f, T0 + 1), /--confirmed/);
  const s = new URL("../skills/play/scripts/active-run.mjs", import.meta.url).pathname;
  assert.equal(spawnSync("node", [s, "set", "--key", "SC-1", "--phase", "testing", "--file", f]).status, 2);
});

test("setting the publishing phase reminds the agent to close the test browser", () => {
  const f = file(), s = new URL("../skills/play/scripts/active-run.mjs", import.meta.url).pathname;
  const r = spawnSync("node", [s, "set", "--key", "SC-1", "--phase", "publishing", "--file", f], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /browser must be closed first/);
});

test("a criterion keeps its confidence only when it is a number from 0 to 1", () => {
  const acs = cleanPatch({ acs: [{ id: "A1", text: "a", confidence: 0.857 }, { id: "A2", text: "b", confidence: 2 }, { id: "A3", text: "c", confidence: "high" }] }).acs;
  assert.deepEqual(acs.map((a) => a.confidence), [0.86, undefined, undefined]);
});
