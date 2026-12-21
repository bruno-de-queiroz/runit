import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (f) => f.slice(ROOT.length);

// Split camelCase, snake_case and kebab names into words (getJiraIssue, JIRA_KEY -> get Jira Issue, JIRA KEY) so a product inside an
// identifier is seen, and drop benign words instead of skipping whole lines.
const PRODUCTS = "gws|jira|confluence|linear|trello|bitbucket|asana|notion|dropbox|onedrive|sharepoint|aws|azure|s3|r2|drive|google|gdrive|atlassian|github|gitlab|gitea|slack|youtrack|clickup|zendesk|servicenow|backblaze|minio";
const words = (l) => l.replace(/google\.com\/chrome/gi, "").replace(/animation[-\w]*\s*:[^;}]*/gi, "").replace(/google[\s\\\/_-]*chrome/gi, "").replace(/\b(?:ghp|gho|ghs|github_pat)_/g, "").replace(/\b(animation|transition|easing|chrome)\w*/gi, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_]/g, " ");
const names = (extra = "") => new RegExp(`\\b(${PRODUCTS}${extra})\\b`, "i");
const scan = (files, re) => files.flatMap((f) => readFileSync(f, "utf8").split("\n").map((l, i) => [f, i + 1, l]).filter(([, , l]) => re.test(words(l))).map(([f, n, l]) => `${rel(f)}:${n}: ${l.trim().slice(0, 80)}`));

// runit calls only git and the local agent harness (lib/agent/) for anything outside itself. The code and the command texts name no storage or ticket product; the agent
// knows its own tools. (The dashboard's brand marks are data in panel/marks.json, chosen by the provider name a marker records, and
// scripts/update-marks.mjs, a maintainer tool, lists those names on purpose.)
test("code, hooks, commands, the terminal front, the dashboard and the skill scripts name no storage or ticket product", () => {
  const files = [...walk(join(ROOT, "lib")), ...walk(join(ROOT, "hooks")), ...walk(join(ROOT, "commands")), ...walk(join(ROOT, "cli")), ...walk(join(ROOT, "skills/play/scripts")),
    join(ROOT, "panel", "server.ts"), ...walk(join(ROOT, "panel", "web"))].filter((f) => !/oo\.sh$/.test(f));
  const hits = scan(files, names());
  assert.deepEqual(hits, []);
});

// Outside node itself, runit may start git, `ps` (finding its own dashboard), npx (the video recorder install) and the Claude Code
// binary (version check). Anything else started by a literal name is a service runit must not talk to directly.
test("no program for a storage or ticket service is started by name", () => {
  const allowed = new Set(["git", "ps", "node", "npx", "claude"]);
  const re = /\b(?:run|spawn|spawnSync|execFile|execFileSync|exec|execSync)\(\s*(["'`])([\w.-]+)\1/g;
  const files = [...walk(join(ROOT, "lib")), ...walk(join(ROOT, "skills/play/scripts")), ...walk(join(ROOT, "scripts")), join(ROOT, "panel", "server.ts")].filter((f) => /\.m?js$/.test(f));
  const calls = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(re)].map((m) => `${rel(f)}: ${m[2]}`)).filter((c) => !allowed.has(c.split(": ")[1]));
  assert.deepEqual(calls, []);
});

// 6b: the skill is product-agnostic too. Operations are named by what they do; the agent knows its own tools. Client knowledge
// lives in cassettes (a separate repository), never in the skill. "Chrome" is the browser runit drives, not a product it talks to.
test("the skill, its references and scripts name no product", () => {
  const files = [...walk(join(ROOT, "skills/play")), ...walk(join(ROOT, "skills/eject"))].filter((f) => /\.(md|mjs|js|json)$/.test(f));
  const hits = scan(files, names("|merchant|commercetools|laya|gh|mc"));
  assert.deepEqual(hits, []);
});

test("every brand mark alias points at an icon that exists, and each icon is plain drawing", () => {
  const { aliases, icons } = JSON.parse(readFileSync(join(ROOT, "panel", "marks.json"), "utf8"));
  assert.ok(Object.keys(icons).length >= 20);
  for (const [alias, name] of Object.entries(aliases)) assert.ok(icons[name], `${alias} -> ${name}`);
  for (const [name, i] of Object.entries(icons)) {
    assert.ok(i.body.includes("<") && i.width > 0 && i.height > 0, name);
    assert.doesNotMatch(i.body, /<script|<foreignObject|\son\w+\s*=|href\s*=\s*["'](?!#)|javascript:/i, `${name} holds more than drawing`);
  }
  for (const must of ["googledrive", "github", "s3", "r2", "jira", "trello", "linear"]) assert.ok(aliases[must], `no mark for ${must}`);
});

test("the dashboard page uses no identifier left over from the Drive/Jira version", () => {
  const html = walk(join(ROOT, "panel", "web")).map((f) => readFileSync(f, "utf8")).join("\n");
  for (const old of ["${drive}", "driveUrl", "driveFile(", "drivePreview", "driveDownload", "publish?.drive", "inDrive"]) assert.ok(!html.includes(old), old);
});
