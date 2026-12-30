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

test("the settings accept a tool on the ticket system and refuse a malformed one", () => {
  const ok = normalize({ ticketing: { kind: "remote", url: "https://t.example", tool: { kind: "cli", name: "tix" } } });
  assert.equal(ok.ticketing.tool.name, "tix");
  assert.throws(() => normalize({ ticketing: { kind: "remote", url: "https://t.example", tool: { kind: "ssh", name: "x" } } }), /tool must be/);
  assert.throws(() => normalize({ ticketing: { kind: "remote", url: "https://t.example", tool: "gws" } }), /tool must be/);
});

test("setup records the ticket tool next to its ticket system, and refuses one without a ticket system", () => {
  const home = mkdtempSync(join(tmpdir(), "runit-home-"));
  const early = cli(home, "--ticketing-tool", "mcp:tickets");
  assert.equal(early.status, 2);
  assert.match(early.stderr, /needs a ticket system/);
  assert.equal(cli(home, "--ticketing", "https://t.example", "--ticketing-tool", "mcp:tickets").stdout.includes("ticketing tool: mcp:tickets"), true);
  assert.deepEqual(cfg(home).ticketing.tool, { kind: "mcp", name: "tickets" });
  assert.equal(cli(home, "--ticketing", "https://other.example").status !== 2, true);
  assert.equal(cfg(home).ticketing.tool, undefined, "a new ticket system asks for its tool again");
  assert.equal(cli(home, "--ticketing", "none").status !== 2, true);
  assert.equal(cli(home, "--ticketing-tool", "mcp:x").status, 2);
});
