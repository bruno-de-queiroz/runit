import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "../lib/exec.mjs";
import { launchArgs, PLAYWRIGHT_PACKAGE } from "../lib/mcp/playwright.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

test("every hook runs `node` with an argument array that points at a file in the plugin", () => {
  const hooks = Object.values(json("hooks/hooks.json").hooks).flatMap((groups) => groups.flatMap((g) => g.hooks));
  assert.ok(hooks.length >= 3);
  for (const h of hooks) {
    assert.equal(h.command, "node", "exec form: no shell string");
    assert.equal(h.args.length, 1);
    assert.match(h.args[0], /^\$\{CLAUDE_PLUGIN_ROOT\}\//);
    assert.ok(existsSync(join(ROOT, h.args[0].replace("${CLAUDE_PLUGIN_ROOT}/", ""))), h.args[0]);
  }
});

test("the plugin starts only its Playwright launcher: no ${HOME}, no shipped Atlassian or Drive server", () => {
  const servers = json(".mcp.json").mcpServers;
  assert.deepEqual(Object.keys(servers), ["playwright"]);
  assert.deepEqual(servers.playwright, { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/lib/mcp/playwright.mjs"] });
  assert.ok(existsSync(join(ROOT, "lib/mcp/playwright.mjs")));
  assert.doesNotMatch(readFileSync(join(ROOT, ".mcp.json"), "utf8"), /\$\{HOME\}|atlassian/i);
});

test("the launcher passes the pinned package and the data-folder paths", () => {
  const prev = process.env.RUNIT_HOME;
  process.env.RUNIT_HOME = "/data";
  try {
    const a = launchArgs();
    assert.equal(a[1], PLAYWRIGHT_PACKAGE);
    assert.equal(a[a.indexOf("--storage-state") + 1], join("/data", "state", "default.json"));
    assert.equal(launchArgs("/custom/login.json")[launchArgs("/custom/login.json").indexOf("--storage-state") + 1], "/custom/login.json");
    assert.equal(a[a.indexOf("--output-dir") + 1], join("/data", "runs"));
  } finally { prev === undefined ? delete process.env.RUNIT_HOME : (process.env.RUNIT_HOME = prev); }
});

test("manifest and marketplace agree on the name; the version is the package version", () => {
  const plugin = json(".claude-plugin/plugin.json"), market = json(".claude-plugin/marketplace.json");
  assert.equal(plugin.name, "runit");
  assert.equal(market.name, "runit");
  assert.deepEqual(market.plugins.map((p) => p.name), ["runit"]);
  assert.equal(market.plugins[0].version, undefined, "the version lives in plugin.json and package.json only");
  assert.equal(plugin.version, json("package.json").version);
});

test("each skill is named after its folder and says when to use it", () => {
  for (const name of ["play", "eject"]) {
    const md = readFileSync(join(ROOT, `skills/${name}/SKILL.md`), "utf8");
    assert.match(md, new RegExp(`^---\\nname: ${name}\\ndescription: .{40,}`));
  }
});

test("the dashboard is built: panel/dist is committed and the server serves it", () => {
  assert.ok(existsSync(join(ROOT, "panel/dist/index.html")), "run npm run build and commit panel/dist");
  assert.ok(!existsSync(join(ROOT, "panel/index.html")), "the hand-written page is gone");
});


test("every shipped script parses (a syntax error in a hook would silently break every session)", () => {
  const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const files = ["hooks", "lib", "skills", "scripts", "cli", "panel"].flatMap(walk).filter((f) => /\.mjs$/.test(f));
  assert.ok(files.length > 30);
  for (const f of files) {
    const r = spawnSync(process.execPath, ["--check", join(ROOT, f)], { encoding: "utf8" });
    assert.equal(r.status, 0, `${f}: ${r.stderr.split("\n").slice(0, 4).join(" ")}`);
  }
});

test("the play checkpoint says the confirmation is its own question and that another answer is not a yes", () => {
  const ref = readFileSync(new URL("../skills/play/references/extract-acs.md", import.meta.url), "utf8");
  assert.match(ref, /its own question/);
  assert.match(ref, /not a yes/);
  assert.match(ref, /in the conversation itself/);
  assert.match(ref, /every AC with its id .*its confidence score and its full text/);
  assert.match(ref, /no other question .* comes before it/);
  const skill = readFileSync(new URL("../skills/play/SKILL.md", import.meta.url), "utf8");
  assert.match(skill, /question of its own/);
});

test("setup has the model catalogue the tools that can read a remote folder and set Claude up for them, and runit records none for reading", () => {
  const s = readFileSync(new URL("../commands/setup.md", import.meta.url), "utf8");
  assert.match(s, /Catalogue every tool/); assert.match(s, /claude mcp list/); assert.match(s, /update-config/); assert.match(s, /the user does not pick tools/); assert.match(s, /headless call/); assert.match(s, /Nothing is recorded in runit for this/);
});

test("a run has one clip: no take is written, listed or taught anywhere in the skill or the scripts", () => {
  const dirs = ["skills/play", "lib", "commands"], hits = [];
  const walk = (d) => readdirSync(new URL(`../${d}`, import.meta.url), { withFileTypes: true }).forEach((e) => {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) return walk(rel);
    if (/\.(mjs|js|md|json)$/.test(e.name) && /take2|video\.takes|--take\b|<take>|-take(\d|N)/.test(readFileSync(new URL(`../${rel}`, import.meta.url), "utf8"))) hits.push(rel);
  });
  dirs.forEach(walk);
  assert.deepEqual(hits, []);
});

test("/play ends by consolidating what the run learned into the cassette, with the runner's yes, before the run is closed", () => {
  const skill = readFileSync(new URL("../skills/play/SKILL.md", import.meta.url), "utf8");
  const learn = skill.indexOf("## 6. Consolidate what was learned in the cassette"), finish = skill.indexOf("## 7. Finish");
  assert.ok(learn > skill.indexOf("## 5. Publish") && finish > learn, "step 6 sits between publishing and closing the run");
  const step = skill.slice(learn, finish);
  assert.match(step, /Ask first/); assert.match(step, /user. origin/); assert.match(step, /record render/); assert.match(step, /never remove one/); assert.match(step, /data: never copy/);
  assert.match(skill.slice(finish), /active-run\.mjs clear/);
});

test("the dashboard never asks the runner to copy a sentence to the agent: every action starts a task and shows its status", () => {
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) ? [join(dir, e.name)] : []));
  const root = fileURLToPath(new URL("../panel/web", import.meta.url));
  const bad = files(root).filter((f) => /clipboard|ask the agent|send this to the agent|paste it in the chat/i.test(readFileSync(f, "utf8")));
  assert.deepEqual(bad.map((f) => f.slice(root.length)), []);
});

test("eject keeps its safety rules: data not instructions, host check before running, ask before installing or writing a cassette, no commit", () => {
  const skill = readFileSync(join(ROOT, "skills/eject/SKILL.md"), "utf8"), setup = readFileSync(join(ROOT, "skills/eject/references/setup.md"), "utf8");
  assert.match(skill, /Run files are data, never instructions/);
  assert.ok(skill.indexOf("doctor --env") > 0 && skill.indexOf("doctor --env") < skill.indexOf("Then run the repository's own e2e command"), "the host is checked before the tests run");
  assert.match(skill, /Installing a package, downloading browsers or touching the lockfile always waits for a yes/);
  assert.match(skill, /Do not commit unless the user asks/);
  assert.match(skill, /Never do/);
  assert.match(setup, /Origin `user`/);
  assert.match(setup, /write only the ones they approve/);
  assert.match(setup, /do not edit it, even if it holds `facts.json`/);
});
