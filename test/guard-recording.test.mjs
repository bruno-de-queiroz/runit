import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, FLOW_MARKER } from "../skills/play/scripts/guard-recording.mjs";

const home = "/Users/r";
const SCRIPT = fileURLToPath(new URL("../skills/play/scripts/guard-recording.mjs", import.meta.url));
const HELPER = fileURLToPath(new URL("../skills/play/scripts/flow-helpers.js", import.meta.url));
const files = {
  ["/tmp/other.js"]: "async (page) => { await page.screencast.start({ path: '/tmp/a.webm' }); }",
};
for (const d of [".runit"]) Object.assign(files, {
  [`${home}/${d}/runs/x/flow.js`]: readFileSync(HELPER, "utf8"),
  [`${home}/${d}/runs/x/own.js`]: "async (page) => { await page.screencast.start({ path: 'a.webm' }); }",
  [`${home}/${d}/runs/x/plain.js`]: "async (page) => page.title()",
});
const run = (tool, input) => check({ tool_name: tool, tool_input: input }, { home, env: {}, cwd: "/repo", read: (p) => {
  if (!(p in files)) throw new Error("ENOENT");
  return files[p];
} });

test("the shipped flow helper carries the marker the guard looks for", () => {
  assert.ok(files[`${home}/.runit/runs/x/flow.js`].includes(FLOW_MARKER));
});

test("video tools are denied on any Playwright server", () => {
  for (const t of ["browser_start_video", "browser_stop_video", "browser_video_chapter"]) {
    assert.match(run(`mcp__playwright__${t}`, {}), /flow helper/);
    assert.match(run(`mcp__plugin_runit_playwright__${t}`, {}), /flow helper/);
  }
});

test("inline screencast code for a test run is denied", () => {
  const code = "async (page) => { await page.screencast.start({ path: '/Users/r/.runit/runs/x/clips/a.webm' }); }";
  assert.match(run("mcp__playwright__browser_run_code_unsafe", { code }), /inline/);
  assert.match(run("mcp__plugin_runit_playwright__browser_run_code_unsafe", { code: "async (page) => page.screencast.stop()" }), /inline/);
});

test("inline code without screencast, or outside a test run, passes", () => {
  assert.equal(run("mcp__playwright__browser_run_code_unsafe", { code: "async (page) => page.title()" }), null);
  assert.equal(run("mcp__playwright__browser_run_code_unsafe", { code: "async (page) => page.screencast.start({ path: '/tmp/a.webm' })" }), null);
});

test("flow files under the data folder: the helper copy passes, other recording files are denied", () => {
  const tool = "mcp__playwright__browser_run_code_unsafe";
  for (const d of [".runit"]) {
    assert.equal(run(tool, { filename: `${home}/${d}/runs/x/flow.js` }), null);
    assert.equal(run(tool, { filename: `~/${d}/runs/x/flow.js` }), null);
    assert.equal(run(tool, { filename: `${home}/${d}/runs/x/plain.js` }), null);
    assert.match(run(tool, { filename: `${home}/${d}/runs/x/own.js` }), /not composed from the flow helper/);
    assert.equal(run(tool, { filename: `${home}/${d}/runs/x/missing.js` }), null);
  }
  assert.equal(run(tool, { filename: "/tmp/other.js" }), null);
  // look-alike folders and server names are not runit's
  assert.equal(run(tool, { filename: `${home}/.runit-probe/x.js` }), null);
  assert.equal(run("mcp__brunitools__browser_run_code_unsafe", { code: "async (page) => page.screencast.stop()" }), null);
  assert.equal(run("mcp__plugin_runit-probe_x__browser_run_code_unsafe", { code: "async (page) => page.screencast.stop()" }), null);
});

test("the guard still denies when the plugin folder is reached through a symlink", async () => {
  const { mkdtempSync, symlinkSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, dirname } = await import("node:path");
  const root = dirname(dirname(dirname(dirname(SCRIPT)))), dir = mkdtempSync(join(tmpdir(), "runit-link-")), alias = join(dir, "plugin");
  symlinkSync(root, alias, "dir");
  const r = spawnSync(process.execPath, [join(alias, "skills/play/scripts/guard-recording.mjs")], { input: JSON.stringify({ tool_name: "mcp__plugin_runit_playwright__browser_start_video", tool_input: {} }), encoding: "utf8" });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, "deny");
});

test("unrelated tools pass", () => {
  assert.equal(run("mcp__playwright__browser_click", { target: "e1" }), null);
  assert.equal(run("Bash", { command: "ls" }), null);
});

test("the hook prints a deny decision, and nothing for an allowed call", () => {
  const deny = spawnSync("node", [SCRIPT], { input: JSON.stringify({ tool_name: "mcp__playwright__browser_start_video", tool_input: {} }), encoding: "utf8" });
  assert.equal(deny.status, 0);
  const out = JSON.parse(deny.stdout).hookSpecificOutput;
  assert.equal(out.permissionDecision, "deny");
  assert.equal(out.hookEventName, "PreToolUse");
  const allow = spawnSync("node", [SCRIPT], { input: JSON.stringify({ tool_name: "mcp__playwright__browser_click", tool_input: {} }), encoding: "utf8" });
  assert.equal(allow.status, 0);
  assert.equal(allow.stdout, "");
  const junk = spawnSync("node", [SCRIPT], { input: "not json", encoding: "utf8" });
  assert.equal(junk.status, 0);
  assert.equal(junk.stdout, "");
});
