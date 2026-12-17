import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toolFrom } from "../lib/setup.mjs";
import { normalize } from "../lib/config.mjs";

const main = new URL("../lib/cli/main.mjs", import.meta.url).pathname;
const FAKE_CACHE = mkdtempSync(join(tmpdir(), "runit-pw-"));
const cli = (home, ...args) => spawnSync("node", [main, "setup", "--skip-install", ...args], { encoding: "utf8", env: { ...process.env, RUNIT_HOME: home, RUNIT_NO_UPDATE_CHECK: "1", PLAYWRIGHT_BROWSERS_PATH: FAKE_CACHE } });
const cfg = (home) => JSON.parse(readFileSync(join(home, "config.json"), "utf8"));

test("a tool is mcp:<name> or cli:<command>, by name only", () => {
  assert.deepEqual(toolFrom("mcp:plugin:drive:drive"), { kind: "mcp", name: "plugin:drive:drive" });
  assert.deepEqual(toolFrom(" cli:gws "), { kind: "cli", name: "gws" });
  for (const bad of ["", "gws", "http:x", "cli:", "cli:a b", "cli:../x", "mcp:" + "a".repeat(61), "cli:$(x)"]) assert.throws(() => toolFrom(bad), /not "mcp:/, bad);
});

test("the settings accept a tool on a remote and refuse a malformed one", () => {
  const ok = normalize({ storage: { kind: "remote", url: "https://s.example/f", tool: { kind: "cli", name: "gws" } } });
  assert.equal(ok.storage.tool.name, "gws");
  assert.throws(() => normalize({ storage: { kind: "remote", url: "https://s.example/f", tool: { kind: "ssh", name: "x" } } }), /tool must be/);
  assert.throws(() => normalize({ ticketing: { kind: "remote", url: "https://t.example", tool: "gws" } }), /tool must be/);
});

test("setup records the tool next to its remote, and refuses one without a remote", () => {
  const home = mkdtempSync(join(tmpdir(), "runit-home-"));
  const early = cli(home, "--storage-tool", "cli:gws");
  assert.equal(early.status, 2);
  assert.match(early.stderr, /needs a remote storage/);
  assert.equal(cli(home, "--storage", "https://s.example/f", "--storage-tool", "cli:gws", "--ticketing", "https://t.example", "--ticketing-tool", "mcp:tickets").stdout.includes("storage tool: cli:gws"), true);
  assert.deepEqual([cfg(home).storage.tool, cfg(home).ticketing.tool], [{ kind: "cli", name: "gws" }, { kind: "mcp", name: "tickets" }]);
  assert.equal(cli(home, "--storage", "https://other.example/f").status !== 2, true);
  assert.equal(cfg(home).storage.tool, undefined, "a new storage link asks for its tool again");
  assert.equal(cli(home, "--storage", "local").status !== 2, true);
  assert.equal(cli(home, "--storage-tool", "cli:gws").status, 2);
});
