import { test } from "node:test";
import assert from "node:assert/strict";
import { hostAllowed } from "../lib/doctor.mjs";
import { ffmpegFound } from "../lib/platform.mjs";
import { toHost } from "../lib/setup.mjs";

test("doctor refuses an environment a cassette says must never be tested", async () => {
  const cfg = settings({ allowedHosts: ["app.example.com"] });
  const c = { name: "acme", origin: "user", errors: [], header: { match: { hosts: ["*.example.com"] }, neverHosts: ["app.example.com"] } };
  const r = await runChecks({ env: "https://app.example.com", configPath: cfg, probe: probe({ cassettes: () => ({ cassettes: [c], sources: [] }) }) });
  assert.equal(by(r, "Environment is not forbidden").status, "fail");
  const ok = await runChecks({ env: "https://app.example.com", configPath: cfg, probe: probe() });
  assert.equal(by(ok, "Environment is not forbidden").status, "ok");
});

test("doctor reports cassettes, and a git source without git is a failure", async () => {
  const cfg = settings({});
  const c = (name, errors = []) => ({ name, errors });
  const run = (cassettes, over = {}) => runChecks({ configPath: cfg, probe: probe({ cassettes: () => cassettes, ...over }) });
  assert.equal(by(await run({ cassettes: [], sources: [] }), "Cassettes").status, "info");
  assert.equal(by(await run({ cassettes: [c("a")], sources: [] }), "Cassettes").status, "ok");
  const warn = by(await run({ cassettes: [c("a"), c("b", ["x"])], sources: [] }), "Cassettes");
  assert.deepEqual([warn.status, /b/.test(warn.detail)], ["warn", true]);
  assert.equal(by(await run({ cassettes: [], sources: [{ kind: "git" }] }, { which: () => null }), "git").status, "fail");
  assert.equal(by(await run({ cassettes: [], sources: [{ kind: "path" }] }, { which: () => null }), "git").status, "warn");
  assert.equal(by(await runChecks({ configPath: cfg, probe: probe({ cassettes: () => { throw new Error("sources.json cannot be read"); } }) }), "Cassettes").status, "warn");
});

test("URLs and bare hosts become hostnames", () => {
  assert.equal(toHost("http://localhost:3001/app"), "localhost");
  assert.equal(toHost("staging.example.com"), "staging.example.com");
  assert.equal(toHost("http://"), null);
});

const allow = ["localhost", "staging.example.com", "*.preview.example.com"];

test("exact and wildcard hosts are allowed", () => {
  assert.ok(hostAllowed("http://localhost:3001/x", allow));
  assert.ok(hostAllowed("https://staging.example.com", allow));
  assert.ok(hostAllowed("https://pr-12.preview.example.com/app", allow));
});

test("other hosts, lookalikes and bad URLs are refused", () => {
  assert.equal(hostAllowed("https://example.com", allow), false);
  assert.equal(hostAllowed("https://preview.example.com", allow), false);
  assert.equal(hostAllowed("https://evilpreview.example.com.attacker.io", allow), false);
  assert.equal(hostAllowed("https://notlocalhost", allow), false);
  assert.equal(hostAllowed("not a url", allow), false);
});

test("ffmpeg is detected from the Playwright browser cache", async () => {
  const { mkdtempSync, mkdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "pw-"));
  const env = { PLAYWRIGHT_BROWSERS_PATH: dir };
  assert.equal(ffmpegFound({ platform: "linux", home: "/nonexistent", env }), false);
  mkdirSync(join(dir, "ffmpeg-1011"));
  assert.equal(ffmpegFound({ platform: "linux", home: "/nonexistent", env }), true);
});

test("ffmpeg builds are listed newest first, so the one that decodes VP9 is tried first", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { ffmpegBinaries } = await import("../lib/platform.mjs");
  const cache = mkdtempSync(join(tmpdir(), "pw-"));
  for (const rev of ["1011", "1013", "999"]) {
    mkdirSync(join(cache, `ffmpeg-${rev}`));
    writeFileSync(join(cache, `ffmpeg-${rev}`, "ffmpeg-mac"), "");
  }
  mkdirSync(join(cache, "chromium-1217"));
  const list = ffmpegBinaries({ platform: "darwin", home: "/nowhere", env: { PLAYWRIGHT_BROWSERS_PATH: cache } });
  assert.deepEqual(list.map((p) => p.split("/").at(-2)), ["ffmpeg-1013", "ffmpeg-1011", "ffmpeg-999"]);
  assert.deepEqual(ffmpegBinaries({ platform: "darwin", home: "/nowhere", env: { PLAYWRIGHT_BROWSERS_PATH: join(cache, "missing") } }), []);
});

// --- doctor and setup ---
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { failed, render, runChecks } from "../lib/doctor.mjs";
import { compareVersions } from "../lib/version.mjs";
import { storageFrom, ticketingFrom } from "../lib/setup.mjs";
process.env.RUNIT_NO_UPDATE_CHECK = "1"; // doctor would otherwise ask git for the latest release

const MAIN = new URL("../lib/cli/main.mjs", import.meta.url).pathname;
// A machine where everything is fine; `over` changes one thing.
const probe = (over = {}) => ({ platform: "linux", nodeVersion: "22.18.0", chrome: () => true, ffmpeg: () => true,
  which: () => "/usr/bin/x", cassettes: () => ({ cassettes: [], sources: [] }), claudeVersion: async () => "2.1.345", ...over });
function settings(config) {
  const dir = mkdtempSync(join(tmpdir(), "runit-doc-")), state = join(dir, "state.json"), file = join(dir, "config.json");
  writeFileSync(state, JSON.stringify({ cookies: [{ name: "s" }], origins: [] }));
  writeFileSync(file, JSON.stringify({ storageState: state, allowedHosts: ["localhost"], storage: { kind: "local" }, ticketing: { kind: "none" }, ...config }));
  return file;
}
const by = (results, name) => results.find((r) => r.name.startsWith(name));

test("a ready machine passes; git is optional", async () => {
  const r = await runChecks({ env: "http://localhost:3000", configPath: settings({}), probe: probe({ which: () => null }) });
  assert.equal(failed(r), false);
  assert.equal(by(r, "git").status, "warn", "git is only needed for cassette sources");
  assert.match(by(r, "Credentials").detail, /none stored/);
});

test("nothing is chosen for the runner: no storage or ticketing in the settings is a failure with a fix", async () => {
  const r = await runChecks({ configPath: settings({ storage: undefined, ticketing: undefined }), probe: probe() });
  assert.equal(by(r, "Storage chosen").status, "fail");
  assert.equal(by(r, "Ticketing chosen").status, "fail");
  assert.match(render(r), /fix: Run \/runit:setup and choose/);
});

test("essentials fail, optional tools only warn, and only when the choices need them", async () => {
  const bad = await runChecks({ env: "http://localhost:3000", configPath: settings({}), probe: probe({ chrome: () => false, ffmpeg: () => false, nodeVersion: "20.0.0" }) });
  assert.deepEqual(["Google Chrome", "Video recorder", "Node.js"].map((n) => by(bad, n).status), ["fail", "fail", "fail"]);
  const remote = await runChecks({ configPath: settings({ storage: { kind: "remote", url: "https://store.example/f" }, ticketing: { kind: "remote", url: "https://tickets.example.com" } }), probe: probe({ which: () => null }) });
  assert.equal(failed(remote), false);
  assert.deepEqual(remote.map((x) => x.name).filter((n) => /gws|connector|drive|jira/i.test(n)), [], "doctor never checks the agent's own storage or ticket tools");
  assert.equal(by(remote, "Storage chosen").detail, "https://store.example/f");
  assert.equal(by(await runChecks({ configPath: settings({}), probe: probe({ which: (n) => (n === "git" ? "/usr/bin/git" : null) }) }), "git").status, "ok");
});

test("a dry run without --env needs no browser, login or storage; an env off the list fails", async () => {
  const cfg = settings({ storage: undefined, allowedHosts: [] });
  const dry = await runChecks({ dryRun: true, configPath: cfg, probe: probe({ chrome: () => false }) });
  assert.equal(by(dry, "Google Chrome"), undefined);
  assert.equal(by(dry, "Storage chosen"), undefined);
  const env = await runChecks({ dryRun: true, env: "https://prod.example.com", configPath: cfg, probe: probe() });
  assert.equal(by(env, "Environment").status, "fail");
});

test("Claude Code version: older warns, unknown is only information; Windows is reported", async () => {
  const cfg = settings({});
  assert.equal(by(await runChecks({ configPath: cfg, probe: probe({ claudeVersion: async () => "2.1.300" }) }), "Claude Code version").status, "warn");
  assert.equal(by(await runChecks({ configPath: cfg, probe: probe({ claudeVersion: async () => null }) }), "Claude Code version").status, "info");
  assert.equal(by(await runChecks({ configPath: cfg, probe: probe({ platform: "win32" }) }), "Operating system").status, "fail");
  assert.deepEqual([compareVersions("2.1.345", "2.1.345"), compareVersions("2.10.0", "2.9.9"), compareVersions("2.1", "2.1.1")], [0, 1, -1]);
});

test("storage and ticketing answers: local/none or an https link; anything else is refused, not stored", () => {
  assert.deepEqual(storageFrom("local"), { kind: "local" });
  assert.deepEqual(storageFrom("https://store.example/folders/1AbC?usp=sharing"), { kind: "remote", url: "https://store.example/folders/1AbC?usp=sharing" });
  for (const bad of ["somewhere", "http://store.example/x", "ftp://store.example/x", "javascript:alert(1)", "1AbCdEfGhIjKlMnOpQrStUvWxYz", ""]) assert.throws(() => storageFrom(bad), /not "local"/, bad);
  assert.deepEqual(ticketingFrom("none"), { kind: "none" });
  assert.deepEqual(ticketingFrom("https://tickets.example.com"), { kind: "remote", url: "https://tickets.example.com" });
  for (const bad of ["jira", "linear", "http://t.example", "javascript:alert(1)"]) assert.throws(() => ticketingFrom(bad), /not "none"/, bad);
});

test("setup writes only the answers, validates before writing, and can be repeated", () => {
  const home = mkdtempSync(join(tmpdir(), "runit-setup-")), cfg = join(home, "config.json");
  const run = (...a) => spawnSync(process.execPath, [MAIN, "setup", "--skip-install", ...a], { env: { ...process.env, RUNIT_HOME: home }, encoding: "utf8" });
  const first = run();
  assert.equal(first.status, 1); // storage and ticketing are still to choose
  assert.match(first.stdout, /FAIL Storage chosen/);
  const saved = JSON.parse(readFileSync(cfg, "utf8"));
  assert.equal(saved.storage, undefined);
  assert.equal(saved.ticketing, undefined);
  assert.ok(existsSync(join(home, "state", "default.json")));
  const refused = run("--storage", "dropbox", "--add-host", "a.com");
  assert.equal(refused.status, 2);
  assert.equal(JSON.parse(readFileSync(cfg, "utf8")).allowedHosts.length, 0, "a refused answer writes nothing, not even the valid parts");
  const ok = run("--storage", "local", "--ticketing", "none", "--add-host", "https://app.example.com/x", "--add-host", "app.example.com");
  const after = JSON.parse(readFileSync(cfg, "utf8"));
  assert.deepEqual([after.storage, after.ticketing, after.allowedHosts], [{ kind: "local" }, { kind: "none" }, ["app.example.com"]]);
  assert.doesNotMatch(ok.stdout, /FAIL (Storage|Ticketing)/);
  assert.equal(run("--ticketing", "jira").status, 2);
});

test("the local fixes create the folders, settings and an empty saved login, and never replace a file", async () => {
  const { ensureLocal } = await import("../lib/setup.mjs");
  const home = mkdtempSync(join(tmpdir(), "runit-fix-")), before = process.env.RUNIT_HOME;
  process.env.RUNIT_HOME = home;
  try {
    const first = ensureLocal();
    assert.ok(first.made.some((f) => f.endsWith("config.json")) && first.made.some((f) => f.endsWith("default.json")));
    assert.ok(existsSync(join(home, "runs")) && existsSync(join(home, "tickets")));
    writeFileSync(join(home, "config.json"), JSON.stringify({ allowedHosts: ["keep.me"], storage: { kind: "local" } }));
    assert.deepEqual(ensureLocal().made, []);
    assert.deepEqual(JSON.parse(readFileSync(join(home, "config.json"), "utf8")).allowedHosts, ["keep.me"]);
    writeFileSync(join(home, "config.json"), "{ nope");
    assert.throws(() => ensureLocal());
    assert.equal(readFileSync(join(home, "config.json"), "utf8"), "{ nope", "an unusable file is left for the runner to fix");
  } finally { before === undefined ? delete process.env.RUNIT_HOME : (process.env.RUNIT_HOME = before); }
});

test("setup-time doctor does not ask for a saved login; a run against an environment does", async () => {
  const cfg = settings({ storageState: join(tmpdir(), "no-such-login.json") });
  assert.equal(by(await runChecks({ configPath: cfg, probe: probe() }), "Saved login"), undefined);
  assert.equal(by(await runChecks({ env: "http://localhost:3000", configPath: cfg, probe: probe() }), "Saved login").status, "fail");
});

test("Playwright's cache follows XDG_CACHE_HOME on Linux", async () => {
  const { playwrightCache } = await import("../lib/platform.mjs");
  assert.equal(playwrightCache({ platform: "linux", home: "/h", env: { XDG_CACHE_HOME: "/x" } }), "/x/ms-playwright");
  assert.equal(playwrightCache({ platform: "linux", home: "/h", env: {} }), "/h/.cache/ms-playwright");
});

test("Node must be 22.18 or newer, the version the dashboard's TypeScript needs", async () => {
  for (const [v, status] of [["22.17.9", "fail"], ["22.18.0", "ok"], ["24.0.0", "ok"]]) assert.equal(by(await runChecks({ configPath: settings({}), probe: probe({ nodeVersion: v }) }), "Node.js").status, status, v);
});
