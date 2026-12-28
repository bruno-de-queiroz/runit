import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { run } from "../lib/exec.mjs";
process.env.RUNIT_NO_UPDATE_CHECK = "1"; // doctor would otherwise ask git for the latest release

const MAIN = fileURLToPath(new URL("../lib/cli/main.mjs", import.meta.url));
const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const R1 = example.runId;

// A temp RUNIT_HOME with one ticket: a run, its clip and screenshot, and (when `published`) the remote marker listing them.
function home({ published = true, storage = null } = {}) {
  const h = mkdtempSync(join(tmpdir(), "runit-cli-")), dir = join(h, "tickets", "PJM-123");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${R1}-run.json`), JSON.stringify(example));
  writeFileSync(join(dir, `${R1}.webm`), "BINARYDATA");
  writeFileSync(join(dir, `${R1}-Q1.png`), "PNG");
  if (published) writeFileSync(join(dir, `${R1}-publish.json`), JSON.stringify({ remote: { provider: "store", url: "https://store.example/F1", files: { [`${R1}.webm`]: { id: "A" }, [`${R1}-Q1.png`]: { id: "B" } } } }));
  if (storage) writeFileSync(join(h, "config.json"), JSON.stringify({ storage }));
  return { h, dir };
}
// -> { code, stdout, stderr }; a failing exit is a result here, not a throw.
// a Playwright cache that already holds an ffmpeg, so no test starts a real install (CI machines have none)
const FAKE_CACHE = mkdtempSync(join(tmpdir(), "runit-pw-"));
mkdirSync(join(FAKE_CACHE, "ffmpeg-0"));
const cli = (h, ...args) => run(process.execPath, [MAIN, ...args], { env: { ...process.env, RUNIT_HOME: h, PLAYWRIGHT_BROWSERS_PATH: FAKE_CACHE }, timeoutMs: 20_000 })
  .then((r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }));

test("no command or an unknown one prints the commands and exits 2; --help exits 0", async () => {
  const { h } = home();
  for (const args of [[], ["nope"]]) {
    const r = await cli(h, ...args);
    assert.equal(r.code, 2);
    assert.match(r.stdout + r.stderr, /import .*delete .*dashboard/s);
  }
  const help = await cli(h, "delete", "--help");
  assert.equal(help.code, 0);
  assert.match(help.stdout, /--yes/);
  assert.equal((await cli(h, "delete", "SC-1", "--bogus")).code, 2);
  assert.equal((await cli(h, "toString")).code, 2); // a command name is looked up as data, never inherited
});

test("delete lists first and deletes only with the fingerprint of that list", async () => {
  const { h, dir } = home();
  const list = await cli(h, "delete", "PJM-123", "--local");
  assert.equal(list.code, 0);
  assert.match(list.stdout, new RegExp(`${R1}\\.webm`));
  assert.ok(existsSync(join(dir, `${R1}.webm`)), "listing deletes nothing");
  assert.match(list.stdout, /no terminal.*--yes/s);
  const done = await cli(h, "delete", "PJM-123", "--local", "--yes");
  assert.equal(done.code, 0);
  assert.ok(!existsSync(join(dir, `${R1}.webm`)) && !existsSync(join(dir, `${R1}-Q1.png`)));
  assert.ok(existsSync(join(dir, `${R1}-run.json`)), "the run file stays");
});

test("the whole entry goes with --yes; unpublished runs are refused unless forced", async () => {
  const a = home();
  const done = await cli(a.h, "delete", "PJM-123", "--yes");
  assert.equal(done.code, 0);
  assert.ok(!existsSync(a.dir));
  const b = home({ published: false });
  const refused = await cli(b.h, "delete", "PJM-123");
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /not recorded as held remotely/);
  const forced = await cli(b.h, "delete", "PJM-123", "--force");
  assert.equal(forced.code, 0);
  assert.ok(existsSync(b.dir), "force still needs the confirmation");
  assert.equal((await cli(b.h, "delete", "PJM-123", "--force", "--yes")).code, 0);
  assert.ok(!existsSync(b.dir));
});

test("delete says where a remote copy is held, and that runit never deletes it", async () => {
  const { h } = home();
  const list = await cli(h, "delete", "PJM-123");
  assert.match(list.stdout, /remote copy \(runit never touches it\): store https:\/\/store\.example\/F1/);
  const done = await cli(h, "delete", "PJM-123", "--yes");
  assert.match(done.stdout, /remote copy is still there.*runit cannot delete it/);
});

test("with local storage nothing is held remotely, so the confirmation alone guards the delete and --local is refused", async () => {
  const { h, dir } = home({ published: false, storage: { kind: "local" } });
  assert.equal((await cli(h, "delete", "PJM-123", "--local")).code, 2);
  const list = await cli(h, "delete", "PJM-123");
  assert.equal(list.code, 0);
  assert.equal((await cli(h, "delete", "PJM-123", "--yes")).code, 0);
  assert.ok(!existsSync(dir));
});

test("delete refuses keys that are not ticket names and unknown tickets", async () => {
  const { h } = home();
  assert.equal((await cli(h, "delete", "../x")).code, 2);
  assert.equal((await cli(h, "delete", "NOPE-1")).code, 1);
  assert.equal((await cli(h, "delete")).code, 2);
});

test("import reads a folder on this machine, records where it came from, and never overwrites", async () => {
  const { h } = home({ published: false });
  const src = mkdtempSync(join(tmpdir(), "runit-src-")), run2 = { ...example, runId: "20261209-1000-ef56", ticket: { ...example.ticket, key: "PJM-200" } };
  writeFileSync(join(src, "20261209-1000-ef56-run.json"), JSON.stringify(run2));
  writeFileSync(join(src, "20261209-1000-ef56.webm"), "CLIP");
  writeFileSync(join(src, "remote.json"), JSON.stringify({ provider: "store", url: "https://store.example/PJM-200", id: "F9", files: { "20261209-1000-ef56.webm": { id: "c1", url: "https://store.example/c1" }, "unrelated.webm": { id: "x" } } }));
  const r = await cli(h, "import", src);
  assert.equal(r.code, 0, r.stderr);
  const dir = join(h, "tickets", "PJM-200");
  assert.ok(existsSync(join(dir, "20261209-1000-ef56-run.json")) && existsSync(join(dir, "20261209-1000-ef56.webm")));
  const marker = JSON.parse(readFileSync(join(dir, "20261209-1000-ef56-publish.json"), "utf8"));
  assert.deepEqual([marker.remote.provider, marker.remote.url, marker.remote.id], ["store", "https://store.example/PJM-200", "F9"]);
  assert.deepEqual(marker.remote.files, { "20261209-1000-ef56.webm": { id: "c1", url: "https://store.example/c1" } });
  writeFileSync(join(dir, "20261209-1000-ef56.webm"), "LOCAL EDIT");
  const again = await cli(h, "import", src);
  assert.equal(again.code, 0, again.stderr);
  assert.equal(readFileSync(join(dir, "20261209-1000-ef56.webm"), "utf8"), "LOCAL EDIT", "a file already here is left alone");
  // flags stand in for remote.json; a bad reference is refused before anything is written
  const bare = mkdtempSync(join(tmpdir(), "runit-src-"));
  writeFileSync(join(bare, `${R1}-run.json`), JSON.stringify(example));
  assert.equal((await cli(h, "import", bare, "--url", "javascript:alert(1)")).code, 1);
  assert.ok(!existsSync(join(h, "tickets", "PJM-123", `${R1}-publish.json`)));
  assert.equal((await cli(h, "import", bare, "--provider", "store", "--url", "https://store.example/PJM-123")).code, 0);
  assert.equal(JSON.parse(readFileSync(join(h, "tickets", "PJM-123", `${R1}-publish.json`), "utf8")).remote.url, "https://store.example/PJM-123");
});

test("import refuses a folder without run files, or with run files of different tickets", async () => {
  const { h } = home();
  const empty = mkdtempSync(join(tmpdir(), "runit-src-"));
  assert.match((await cli(h, "import", empty)).stderr, /no run files/);
  const mixed = mkdtempSync(join(tmpdir(), "runit-src-"));
  writeFileSync(join(mixed, "a-run.json"), JSON.stringify({ ...example, runId: "a" }));
  writeFileSync(join(mixed, "b-run.json"), JSON.stringify({ ...example, runId: "b", ticket: { key: "OTHER-1" } }));
  assert.match((await cli(h, "import", mixed, "--runs", "a,b")).stderr, /one ticket key/);
  assert.match((await cli(h, "import", join(empty, "missing"))).stderr, /not a folder/);
});

test("import given a link makes an empty folder for the agent and downloads nothing; a git address is for source add", async () => {
  const { h } = home();
  const r = await cli(h, "import", "https://store.example/folder/PJM-300?x=1&y=2");
  assert.equal(r.code, 0);
  const stage = r.stdout.match(/^ {2}(\/.*)$/m)?.[1];
  assert.ok(stage && existsSync(stage) && readdirSync(stage).length === 0, "an empty folder is handed out");
  assert.match(r.stdout, /remote\.json/);
  assert.match(r.stdout, /import '/);
  // the agent fills it, then imports it: the folder is removed afterwards
  writeFileSync(join(stage, `${R1}-run.json`), JSON.stringify(example));
  assert.equal((await cli(h, "import", stage, "--url", "https://store.example/folder/PJM-300")).code, 0);
  assert.ok(!existsSync(stage), "a handed-out folder is cleaned up after the import");
  const git = await cli(h, "import", "https://github.com/acme/cassettes.git");
  assert.equal(git.code, 2);
  assert.match(git.stderr, /source add/);
  assert.equal((await cli(h, "import", "git@github.com:acme/cassettes.git")).code, 2);
  assert.equal((await cli(h, "import", "http://store.example/x")).code, 2);
});

test("import takes a file:// link to a folder on this machine as that folder; another host is refused", async () => {
  const { h } = home({ published: false });
  const src = mkdtempSync(join(tmpdir(), "runit-src-"));
  writeFileSync(join(src, `${example.runId}-run.json`), JSON.stringify(example));
  const r = await cli(h, "import", pathToFileURL(src).href);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(existsSync(join(h, "tickets", example.ticket.key, `${example.runId}-run.json`)));
  assert.equal((await cli(h, "import", "file://nas.example/share/x")).code, 2);
  assert.equal((await cli(h, "import", "file:///no/such/folder")).code, 1, "a missing folder fails like any missing path");
});

test("setup refuses an allowed host that would open a whole domain", async () => {
  const { h } = home({ published: false });
  for (const bad of ["*.com", "*.*.io", "example.*"]) assert.equal((await cli(h, "setup", "--skip-install", "--add-host", bad)).code, 2, bad);
  assert.notEqual((await cli(h, "setup", "--skip-install", "--add-host", "pr-*.preview.example.com")).code, 2, "a good pattern is accepted (exit 1 is only the doctor report)");
});

test("dashboard starts a server and reuses the one already running", async () => {
  const { h } = home();
  const port = String(40000 + Math.floor(Math.random() * 20000));
  const get = (path) => fetch(`http://127.0.0.1:${port}${path}`).then((r) => r.json());
  let pid;
  try {
    const first = await cli(h, "dashboard", "--port", port, "--no-open");
    assert.equal(first.code, 0, first.stderr);
    assert.match(first.stdout, new RegExp(`127.0.0.1:${port}`));
    ({ pid } = (await get("/api/active")).runit);
    assert.equal((await cli(h, "dashboard", "--port", port, "--no-open")).code, 0);
    assert.equal((await get("/api/active")).runit.pid, pid, "the running server is reused");
    assert.equal((await cli(h, "dashboard", "--port", "abc")).code, 2);
  } finally {
    if (pid) try { process.kill(pid, "SIGTERM"); } catch { /* already gone */ }
  }
});

// A stand-in server on `port` that answers /api/active with `body(pid)`.
async function stub(port, runit, tag = false) {
  const code = `require("http").createServer((q,r)=>r.end(JSON.stringify(${runit ? '{runit:{version:"0.0.0-old",pid:process.pid}}' : "{}"}))).listen(${port},"127.0.0.1",()=>console.log("up"))`;
  const child = spawn(process.execPath, ["-e", code, ...(tag ? ["panel/server.ts"] : [])], { stdio: ["ignore", "pipe", "ignore"] }); // the extra argument is only there to show in `ps`
  await once(child.stdout, "data");
  return child;
}
const freePort = () => String(40000 + Math.floor(Math.random() * 20000));

test("dashboard replaces a runit server of another version, and leaves other programs alone", async () => {
  const { h } = home();
  const port = freePort();
  const old = await stub(port, true, true);
  mkdirSync(join(h, "state"), { recursive: true });
  writeFileSync(join(h, "state", "dashboard.json"), JSON.stringify({ pid: old.pid, port: Number(port) })); // what a runit server writes about itself
  let pid;
  try {
    const r = await cli(h, "dashboard", "--port", port, "--no-open");
    assert.equal(r.code, 0, r.stderr);
    assert.ok(old.exitCode !== null || old.signalCode, "the old server was stopped");
    const body = await fetch(`http://127.0.0.1:${port}/api/active`).then((x) => x.json());
    pid = body.runit.pid;
    assert.notEqual(body.runit.version, "0.0.0-old");
  } finally { old.kill(); if (pid) try { process.kill(pid, "SIGTERM"); } catch { /* gone */ } }
  // A listener that only claims to be a runit server (no record of it, not running the dashboard) is never stopped.
  const port3 = freePort(), liar = await stub(port3, true);
  try {
    const r = await cli(h, "dashboard", "--port", port3, "--no-open");
    assert.equal(r.code, 1);
    assert.match(r.stderr, /did not start/);
    assert.equal(liar.exitCode, null, "a pid reported over HTTP is not enough to stop a process");
  } finally { liar.kill(); }
  const port2 = freePort(), other = await stub(port2, false);
  try {
    const r = await cli(h, "dashboard", "--port", port2, "--no-open");
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not this runit dashboard/);
    assert.equal(other.exitCode, null, "an unrelated server is never stopped");
  } finally { other.kill(); }
});

test("delete marks the files that exist only on this machine, and reports a missing ticket for --local too", async () => {
  const { h } = home({ published: false });
  const forced = await cli(h, "delete", "PJM-123", "--force");
  assert.equal(forced.code, 0);
  assert.match(forced.stdout, /only on this machine/);
  assert.equal((await cli(h, "delete", "NOPE-1", "--local")).code, 1);
});

test("setup can replace a wrong answer in the settings, and a broken file is named in the message", async () => {
  const { h } = home();
  writeFileSync(join(h, "config.json"), JSON.stringify({ storage: { kind: "dropbox" }, allowedHosts: ["keep.me"] }));
  const fixed = await cli(h, "setup", "--skip-install", "--storage", "local");
  assert.equal(JSON.parse(readFileSync(join(h, "config.json"), "utf8")).storage.kind, "local", fixed.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(h, "config.json"), "utf8")).allowedHosts, ["keep.me"]);
  writeFileSync(join(h, "config.json"), "{ nope");
  for (const args of [["setup", "--skip-install"], ["doctor", "--fix", "--dry-run"], ["delete", "PJM-123"]]) {
    const r = await cli(h, ...args);
    assert.match(r.stderr, /config\.json cannot be used/, args[0]);
  }
  assert.match((await cli(h, "doctor", "--fix", "--dry-run")).stdout, /FAIL Settings found/, "doctor still reports");
});

test("setup records storage and ticketing as local/none or an https link, and refuses anything else", async () => {
  const { h } = home();
  const read = () => JSON.parse(readFileSync(join(h, "config.json"), "utf8"));
  const ok = await cli(h, "setup", "--skip-install", "--storage", "https://store.example/evidence", "--ticketing", "https://tickets.example.com");
  assert.equal(ok.code === 0 || ok.code === 1, true, ok.stderr);
  assert.deepEqual([read().storage, read().ticketing], [{ kind: "remote", url: "https://store.example/evidence" }, { kind: "remote", url: "https://tickets.example.com" }]);
  assert.equal((await cli(h, "setup", "--skip-install", "--storage", "ftp://x")).code, 2);
  assert.equal((await cli(h, "setup", "--skip-install", "--ticketing", "jira")).code, 2);
  assert.equal((await cli(h, "setup", "--skip-install", "--url", "https://x.example")).code, 2);
  assert.equal(read().storage.url, "https://store.example/evidence", "a refused answer changes nothing");
});

test("the dashboard server answers only to its own host name", async () => {
  const { createPanel } = await import("../panel/server.ts");
  const { request } = await import("node:http");
  const srv = createPanel({ localDir: home().h }).listen(0, "127.0.0.1");
  await once(srv, "listening");
  const status = (host) => new Promise((resolve, reject) => request({ host: "127.0.0.1", port: srv.address().port, path: "/api/active", headers: { host } }, (r) => { r.resume(); resolve(r.statusCode); }).on("error", reject).end());
  try {
    assert.equal(await status(`127.0.0.1:${srv.address().port}`), 200);
    assert.equal(await status("evil.example.com"), 403);
  } finally { srv.close(); }
});

test("the terminal front passes arguments as typed: no globbing, and a path with a space works", async () => {
  const { symlinkSync, cpSync, mkdtempSync: mk } = await import("node:fs");
  const t = mk(join(tmpdir(), "runit-front-")), root = join(t, "a b");
  mkdirSync(root);
  for (const d of ["cli", "lib", "panel", "skills", ".claude-plugin"]) cpSync(fileURLToPath(new URL(`../${d}`, import.meta.url)), join(root, d), { recursive: true });
  writeFileSync(join(t, "staging.example.com"), "");
  symlinkSync(join(root, "cli", "runit.sh"), join(t, "runit"));
  const h = mk(join(tmpdir(), "runit-front-home-"));
  const r = await run(join(t, "runit"), ["setup", "--skip-install", "--add-host", "*.example.com"], { cwd: t, env: { ...process.env, RUNIT_HOME: h }, timeoutMs: 20_000 }).catch((e) => e);
  const saved = JSON.parse(readFileSync(join(h, "config.json"), "utf8"));
  assert.deepEqual(saved.allowedHosts, ["*.example.com"], r.stderr);
});

test("import of a folder with several runs imports nothing until --runs picks them", async () => {
  const { h } = home({ published: false });
  const src = mkdtempSync(join(tmpdir(), "runit-multi-"));
  for (const id of ["20261209-1000-aaaa", "20261209-1100-bbbb", "20261209-1200-cccc"]) writeFileSync(join(src, `${id}-run.json`), JSON.stringify({ ...example, runId: id, ticket: { ...example.ticket, key: "PJM-300" } }));
  const ask = await cli(h, "import", src);
  assert.equal(ask.code, 0, ask.stderr);
  assert.match(ask.stdout, /holds 3 runs/); assert.match(ask.stdout, /--runs/);
  for (const id of ["aaaa", "bbbb", "cccc"]) assert.match(ask.stdout, new RegExp(`20261209-\\d+-${id}`));
  assert.ok(!existsSync(join(h, "tickets", "PJM-300")), "nothing imported on a guess");
  assert.ok(existsSync(src), "the folder is kept for the second call");
  assert.equal((await cli(h, "import", src, "--runs", "../x")).code, 2);
  const two = await cli(h, "import", src, "--runs", "20261209-1000-aaaa, 20261209-1200-cccc");
  assert.equal(two.code, 0, two.stderr);
  const dir = join(h, "tickets", "PJM-300");
  assert.deepEqual(readdirSync(dir).filter((n) => n.endsWith("-run.json")).sort(), ["20261209-1000-aaaa-run.json", "20261209-1200-cccc-run.json"]);
  assert.equal((await cli(h, "import", src, "--runs", "nope-1")).code, 1);
});

test("import --runs with a typo fails and keeps the folder; the stage is removed only when every run in it was imported", async () => {
  const { h } = home({ published: false });
  const src = mkdtempSync(join(tmpdir(), "runit-multi-"));
  for (const id of ["20261209-1000-aaaa", "20261209-1100-bbbb"]) writeFileSync(join(src, `${id}-run.json`), JSON.stringify({ ...example, runId: id, ticket: { ...example.ticket, key: "PJM-301" } }));
  const typo = await cli(h, "import", src, "--runs", "20261209-1000-aaaa,20261209-1100-bbbx");
  assert.equal(typo.code, 1); assert.match(typo.stderr, /bbbx/);
  assert.ok(!existsSync(join(h, "tickets", "PJM-301")));
  assert.equal((await cli(h, "import", src, "--runs", "20261209-1000-aaaa")).code, 0);
  assert.ok(existsSync(src), "the other run is still in the folder");
});

test("settings shows everything, changes what is named, and refuses a bad value without saving", async () => {
  const { h } = home();
  const show = await cli(h, "settings");
  assert.equal(show.code, 0, show.stderr); assert.match(show.stdout, /model\s+haiku/); assert.match(show.stdout, /import budget\s+\$1/);
  const set = await cli(h, "settings", "--model", "sonnet", "--fetch-budget", "2", "--storage", "https://s.example/f", "--ticketing", "https://t.example", "--ticketing-tool", "mcp:tix");
  assert.equal(set.code, 0, set.stderr); assert.match(set.stdout, /model\s+sonnet/); assert.match(set.stdout, /ticketing tool\s+mcp:tix/);
  const file = JSON.parse(readFileSync(join(h, "config.json"), "utf8"));
  assert.deepEqual([file.agent.model, file.agent.fetchBudgetUsd, file.ticketing.tool.name], ["sonnet", 2, "tix"]);
  const bad = await cli(h, "settings", "--fetch-budget", "abc", "--model", "opus");
  assert.equal(bad.code, 2); assert.match(bad.stderr, /dollars/);
  assert.equal(JSON.parse(readFileSync(join(h, "config.json"), "utf8")).agent.model, "sonnet", "nothing of a refused call is saved");
  assert.equal((await cli(h, "settings", "extra")).code, 2);
});
