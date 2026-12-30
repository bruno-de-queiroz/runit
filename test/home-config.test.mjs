import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { defaults, normalize, readConfig, writeConfig } from "../lib/config.mjs";
import { dataDir, expand, tilde } from "../lib/home.mjs";
import { writeAtomic } from "../lib/atomic.mjs";
process.env.RUNIT_NO_UPDATE_CHECK = "1"; // doctor would otherwise ask git for the latest release

test("the data folder is under the home folder, RUNIT_HOME overrides it", () => {
  assert.equal(dataDir({}, "/Users/a"), join("/Users/a", ".runit"));
  assert.equal(dataDir({ RUNIT_HOME: "/t" }, "/Users/a"), "/t");
});

test("expand and tilde are inverse for paths under home, and leave others alone", () => {
  assert.equal(expand("~/x/y", "/h"), join("/h", "x/y"));
  assert.equal(expand("~", "/h"), "/h");
  assert.equal(expand("~bob/x", "/h"), "~bob/x");
  assert.equal(expand("/abs", "/h"), "/abs");
  assert.equal(tilde("/h/x/y", "/h"), "~/x/y");
  assert.equal(tilde("/hx/y", "/h"), "/hx/y");
  assert.equal(tilde("C:\\h\\x", "C:\\h"), "~\\x");
});

test("the shipped example is a valid config", () => {
  const c = normalize(JSON.parse(readFileSync(new URL("../config/config.example.json", import.meta.url), "utf8")));
  assert.deepEqual([c.storage.kind, c.ticketing.kind], ["remote", "remote"]);
});

test("a remote storage or ticketing needs an https link", () => {
  assert.equal(normalize({ storage: { kind: "remote", url: "https://s.example/f" } }).storage.url, "https://s.example/f");
  for (const url of [undefined, "", "http://s.example/f", "javascript:alert(1)", "not a link"]) {
    assert.throws(() => normalize({ storage: { kind: "remote", url } }), /storage\.url must be an https link/);
    assert.throws(() => normalize({ ticketing: { kind: "remote", url } }), /ticketing\.url must be an https link/);
  }
  assert.equal(normalize({ storage: { kind: "local" }, ticketing: { kind: "none" } }).ticketing.kind, "none");
});

test("only a settings object is accepted; a null storageState falls back to the default", () => {
  for (const bad of [null, "ab", [], 3]) assert.throws(() => normalize(bad), /one JSON object/);
  assert.equal(normalize({ storageState: null }).storageState, defaults().storageState);
});

test("RUNIT_HOME set late still isolates the default saved-login path", () => {
  const before = process.env.RUNIT_HOME;
  process.env.RUNIT_HOME = "/iso";
  try { assert.equal(defaults().storageState, join("/iso", "state", "default.json")); } finally { before === undefined ? delete process.env.RUNIT_HOME : (process.env.RUNIT_HOME = before); }
});

test("there is no default storage or ticketing platform until a choice is made", () => {
  const c = normalize({});
  assert.equal(c.storage, undefined);
  assert.equal(c.ticketing, undefined);
});

test("unknown kinds and a bad host list are refused with a plain message", () => {
  assert.throws(() => normalize({ storage: { kind: "s3" } }), /storage.kind/);
  assert.throws(() => normalize({ ticketing: { kind: "jira" } }), /ticketing.kind/);
  assert.throws(() => normalize({ allowedHosts: "a.com" }), /allowedHosts/);
});

test("write then read round-trips and creates the folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-cfg-")), file = join(dir, "deep", "config.json");
  assert.equal(readConfig(file), null);
  writeConfig({ ...defaults(), storage: { kind: "remote", url: "https://s.example/f" } }, file);
  assert.equal(readConfig(file).storage.url, "https://s.example/f");
  writeFileSync(file, "{ nope");
  assert.throws(() => readConfig(file));
});

test("setup keeps what is saved and adds to it; a bad file gets a plain message", async () => {
  const { spawnSync } = await import("node:child_process");
  const home = mkdtempSync(join(tmpdir(), "runit-setup-")), cfg = join(home, "config.json");
  const main = new URL("../lib/cli/main.mjs", import.meta.url).pathname;
  const env = { ...process.env, RUNIT_HOME: home };
  const setup = (...a) => spawnSync(process.execPath, [main, "setup", "--skip-install", ...a], { env, encoding: "utf8" });
  writeFileSync(cfg, JSON.stringify({ allowedHosts: ["a.com"], storage: { kind: "local" } }));
  setup("--add-host", "b.com");
  const after = JSON.parse(readFileSync(cfg, "utf8"));
  assert.deepEqual([after.allowedHosts, after.storage], [["a.com", "b.com"], { kind: "local" }]);
  writeFileSync(cfg, JSON.stringify({ ticketing: { kind: "jira" } }));
  const bad = setup();
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /ticketing\.kind/);
  assert.doesNotMatch(bad.stderr, /at .*\.mjs/);
});

test("a file is written whole: into a new folder, replacing the old text, and no temporary file is left behind", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "runit-atomic-")), "a", "b"), file = join(dir, "x.json");
  writeAtomic(file, "one\n");
  writeAtomic(file, "two\n");
  assert.equal(readFileSync(file, "utf8"), "two\n");
  assert.deepEqual(readdirSync(dir), ["x.json"]);
});
