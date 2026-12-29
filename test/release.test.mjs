import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { commitVersion } from "../scripts/commit-version.mjs";
import { FILES, setVersion } from "../scripts/set-version.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), "utf8");

test("set-version writes the same version to every file and nothing else changes; a bad version writes nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "runit-ver-"));
  mkdirSync(join(root, ".claude-plugin"));
  for (const f of FILES) cpSync(join(ROOT, f), join(root, f));
  const before = JSON.parse(readFileSync(join(root, FILES[1]), "utf8"));
  setVersion("1.4.0", root);
  for (const f of FILES) assert.equal(JSON.parse(readFileSync(join(root, f), "utf8")).version, "1.4.0");
  assert.deepEqual({ ...JSON.parse(readFileSync(join(root, FILES[1]), "utf8")), version: before.version }, before);
  for (const bad of ["v1.4.0", "1.4", "1.4.0; rm -rf /", undefined]) assert.throws(() => setVersion(bad, root), /not a version/);
  assert.equal(JSON.parse(readFileSync(join(root, FILES[0]), "utf8")).version, "1.4.0");
});

test("the version commit is made by GitHub's API on top of HEAD, and the checkout moves to it; a refusal fails the release", async () => {
  const run = async (reply, status = " M package.json\n") => {
    const calls = [], sent = [];
    const git = (...a) => { calls.push(a.join(" ")); return a[0] === "status" ? status : a[0] === "rev-parse" ? "head1\n" : ""; };
    const request = async (_url, init) => { sent.push(JSON.parse(init.body).variables.input); return { status: 200, json: async () => reply }; };
    const done = commitVersion("1.4.0", { env: { GITHUB_REPOSITORY: "o/r", GITHUB_TOKEN: "t" }, git, request, read: (f) => Buffer.from(f) });
    return { done, calls, sent };
  };
  const ok = await run({ data: { createCommitOnBranch: { commit: { oid: "new1" } } } });
  await ok.done;
  assert.equal(ok.sent[0].expectedHeadOid, "head1");
  assert.match(ok.sent[0].message.headline, /^chore: .*1\.4\.0 \[skip ci\]$/);
  assert.deepEqual(ok.sent[0].fileChanges.additions.map((a) => a.path), FILES);
  assert.deepEqual(ok.calls.slice(-2), ["fetch origin main", "reset --hard new1"]);
  const refused = await run({ errors: [{ message: "branch moved" }] });
  await assert.rejects(refused.done, /branch moved/);
  assert.ok(!refused.calls.some((c) => c.startsWith("reset")));
  const unchanged = await run({}, "");
  await unchanged.done;
  assert.equal(unchanged.sent.length, 0);
});

test("the release config only touches the two version files, tags vX.Y.Z and the update checker reads those tags", () => {
  const rc = JSON.parse(read(".releaserc.json"));
  assert.deepEqual(rc.branches, ["main"]);
  assert.equal(rc.tagFormat, "v${version}");
  assert.ok(rc.plugins.some((p) => p[0] === "@semantic-release/github"), "publishes the GitHub release");
  const exec = rc.plugins.find((p) => p[0] === "@semantic-release/exec")[1];
  assert.match(exec.prepareCmd, /set-version\.mjs .* && node scripts\/commit-version\.mjs /);
  assert.ok(!rc.plugins.some((p) => p[0] === "@semantic-release/git"), "its commits are unsigned, which main refuses");
  const rules = rc.plugins[0][1].releaseRules;
  assert.deepEqual(rules[0], { breaking: true, release: "major" }, "first, so a breaking feat/chore is a major release");
  assert.equal(rules.find((r) => r.type === "feat").release, "minor");
  for (const t of ["fix", "refactor", "perf"]) assert.equal(rules.find((r) => r.type === t).release, "patch", t);
  assert.equal(rules.find((r) => r.type === "docs").release, false, "docs do not release; a change to a shipped doc (skills/, commands/) is a fix:");
  for (const t of ["chore", "test", "ci"]) assert.equal(rules.find((r) => r.type === t).release, false, t);
});

test("pull requests and commits to main pass the same checks (one reusable workflow): typecheck, lint, build, a current panel/dist, tests", () => {
  const checks = read(".github/workflows/checks.yml"), ci = read(".github/workflows/ci.yml"), rel = read(".github/workflows/release.yml");
  assert.match(checks, /on:\n  workflow_call:\n/);
  const steps = ["npm ci", "npm run typecheck", "npm run lint", "npm run build", "git diff --exit-code panel/dist", "npm test"].map((c) => checks.indexOf(`- run: ${c}\n`));
  assert.ok(steps.every((i) => i > -1), "every gate is there");
  assert.deepEqual([...steps].sort((a, b) => a - b), steps, "in this order: the drift check comes right after the build");
  for (const w of [ci, rel]) assert.match(w, /uses: \.\/\.github\/workflows\/checks\.yml\n/);
  assert.doesNotMatch(rel, /- run: npm test/, "release.yml has no checks of its own to drift from ci.yml");
});

test("pull requests are tested; every commit to main is tested and only then released", () => {
  const ci = read(".github/workflows/ci.yml"), rel = read(".github/workflows/release.yml");
  assert.match(ci, /^on:\n  pull_request:\n/m);
  assert.match(ci, /permissions:\n  contents: read/);
  assert.doesNotMatch(ci + read(".github/workflows/release.yml"), /macos/); // npm test on ubuntu is enough
  assert.match(rel, /push:\n    branches: \[main\]/);
  assert.match(rel, /workflow_dispatch:/);
  assert.match(rel, /release:\n    needs: checks/); // no release unless the checks pass
  assert.match(rel, /!contains\(github\.event\.head_commit\.message, '\[skip ci\]'\)/); // the version commit does not loop
  assert.match(rel, /!startsWith\(github\.event\.head_commit\.message, 'chore'\)/);
  assert.match(rel, /permissions:\n  contents: read/); // the token is read-only except in the release job
  assert.match(rel, /    permissions:\n      contents: write/);
  assert.match(ci, /concurrency:\n  group: ci-.*\n  cancel-in-progress: true/); // a new push replaces the run in progress
  assert.match(rel, /checks:\n    # .*\n    concurrency:\n      group: checks-.*\n      cancel-in-progress: true/);
  assert.match(rel, /concurrency:\n      group: release\n      cancel-in-progress: false/); // a release already running is never cancelled
  assert.ok(rel.indexOf("checks.yml") < rel.indexOf("npx semantic-release"));
  assert.doesNotMatch(rel, /secrets\.(?!GITHUB_TOKEN)/);
  assert.match(rel, /--no-save/); // the tooling is never a dependency of the plugin
});

test("the licence is MIT in the LICENSE file and in both manifests", () => {
  assert.match(readFileSync(join(ROOT, "LICENSE"), "utf8"), /^MIT License\n/);
  for (const f of FILES) assert.equal(JSON.parse(readFileSync(join(ROOT, f), "utf8")).license, "MIT", f);
});
