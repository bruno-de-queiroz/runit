import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import claude from "../lib/agent/claude.mjs";
import { executeWithAgent } from "../lib/agent/index.mjs";
import { validateOutput } from "../lib/agent/output.mjs";
import { createAgentRunner } from "../lib/agent/runner.mjs";
import { runTask } from "../lib/agent/tasks.mjs";

// A cassette as listCassettes() returns it: what it asks for is in its header.
const cassette = (name, hosts, inputs, extra = {}) => ({ name, origin: "user", errors: [], header: { version: "1.0.0", match: { hosts }, ...(inputs ? { inputs } : {}), ...extra } });
const mc = cassette("mc-test", ["app.example.test"], { project: { label: "Project" }, identity: { label: "Team", plural: "Teams" }, locale: { label: "Locale", default: "en" } });
const run = (type, params, o) => runTask(type, params, { cassettes: () => [mc], ...o });

const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const KEY = example.ticket.key;
const SESSION = "934f5f44-5aa6-4822-965e-f96ce0bbe93f";
const config = { allowedHosts: ["app.example.test"], ticketing: { tool: { kind: "mcp", name: "tix" } }, agent: { model: "haiku", playBudgetUsd: 5 } };
const adapter = { name: "fake", binary: "fake", command: () => ({ args: [], stdin: "" }), parse: () => null };
const good = { key: KEY, env: "https://app.example.test/p", journeys: ["Store manager", "Viewer"], dryRun: true };
const idle = () => null;
const never = () => { throw new Error("the agent must not be started"); };
const mirrorWith = (run) => { const m = mkdtempSync(join(tmpdir(), "runit-play-")); if (run) { mkdirSync(join(m, KEY), { recursive: true }); writeFileSync(join(m, KEY, `${run.runId}-run.json`), JSON.stringify(run)); } return m; };

test("a play request is refused before any agent starts when it is not a plain dry run on an allowed host", async () => {
  const mirror = mirrorWith();
  const cases = [
    [{ ...good, dryRun: false }], [{ ...good, dryRun: undefined }], [{ ...good, env: "https://other.test/" }], [{ ...good, env: "ftp://app.example.test/" }],
    [{ ...good, env: 'https://app.example.test/" --no-dry-run' }], [{ ...good, key: "../x" }], [{ ...good, journeys: [] }], [{ ...good, journeys: ["a\nb"] }],
    [{ ...good, journeys: ["1", "2", "3", "4", "5", "6", "7"] }], [{ ...good, params: { locale: "en; rm" } }], [{ ...good, session: "not-a-uuid" }], [{ ...good, since: "yesterday" }],
    [{ ...good, params: { project: "x\ny" } }], [{ ...good, params: { nothing: "x" } }], [{ ...good, params: { project: ["a", "b"] } }], [{ ...good, params: { identity: ["1", "2", "3", "4", "5", "6", "7"] } }], [{ ...good, cassette: "nope" }], [{ ...good, cassette: "../x" }],
    [{ ...good, journeys: ["A", "a"] }], [{ ...good, journeys: ["x".repeat(33)] }], [{ ...good, journeys: ["  "] }], [{ ...good, params: { identity: ["1", "2", "3"] } }], [{ ...good, params: { constructor: "x" } }],
  ];
  for (const [params] of cases) assert.equal((await run("play", params, { config, adapter, mirror, active: idle, execute: never })).status, "failed", JSON.stringify(params));
});

test("a new play run is refused while another run holds the active marker; a resumed turn is not", async () => {
  const mirror = mirrorWith();
  assert.match((await run("play", good, { config, adapter, mirror, active: () => ({ key: "ABC-2", phase: "testing" }), execute: never })).message, /already in progress/);
  let req;
  await run("play", { ...good, session: SESSION }, { config, adapter, mirror, active: () => ({ key: KEY, phase: "extract" }), execute: async (r) => { req = r; return { status: "needs_input", message: "q", questions: [{ id: "a", text: "t" }] }; } });
  assert.equal(req.play.session, SESSION); assert.doesNotMatch(req.prompt, /You were started/);
});

test("the first turn's prompt holds only the validated inputs, quoted as data, and the rules a headless run needs", async () => {
  let req;
  await run("play", { ...good, params: { project: "Checkout", identity: ["Admin", "Viewer"] }, answers: [{ id: "team-admin", answer: "can edit" }] }, { config, adapter, mirror: mirrorWith(), active: idle, execute: async (r) => { req = r; return { status: "failed", message: "x" }; } });
  assert.match(req.prompt, /Reading the ticket is up to you/); assert.match(req.prompt, /end the turn with status "needs_input"/); assert.match(req.prompt, /--dry-run/); assert.match(req.prompt, /Nobody can answer inside this run/); assert.match(req.prompt, /"run-criteria"/); assert.match(req.prompt, /end the turn at once with status "needs_login"/); assert.match(req.prompt, /do not wait and do not try to log in/);
  assert.match(req.prompt, new RegExp(`ticket "${KEY}"`)); assert.match(req.prompt, /journeys \["Store manager","Viewer"\]/); assert.match(req.prompt, /Project: "Checkout"/); assert.match(req.prompt, /Team: \["Admin","Viewer"\]/); assert.match(req.prompt, /Locale: "en"/); assert.match(req.prompt, /--cassette mc-test/); assert.match(req.prompt, /team-admin: "can edit"/);
  assert.equal(req.budgetUsd, 5); assert.equal(req.model, "haiku"); assert.equal(req.timeoutMs, 3_600_000); assert.equal(req.tool, undefined);
});

test("claude adapter, play: the plugin loads, the session is kept, a follow-up resumes it, hooks stay off, and runit allows no MCP tool or open Bash of its own (the user's settings decide)", () => {
  const first = claude.command({ prompt: "p", schema: {}, budgetUsd: 5, model: "haiku", play: { root: "/Users/me/runit" } });
  const a = first.args.join(" ");
  assert.match(a, /--plugin-dir \/Users\/me\/runit/); assert.doesNotMatch(a, /--no-session-persistence|--disable-slash-commands|--resume/);
  assert.match(a, /disableAllHooks/); assert.match(a, /--setting-sources user/); assert.match(a, /--permission-mode acceptEdits/);
  assert.match(a, /Bash\(node \/Users\/me\/runit\/\*\)/); assert.match(a, /mcp__plugin_runit_playwright__\*/); assert.doesNotMatch(a, / mcp__\* /); assert.match(a, /--disallowedTools mcp__playwright__\*/);
  assert.doesNotMatch(a, /Bash\(\*\)|Bash\(node \*\)/); assert.match(first.stdin, /^p/);
  const again = claude.command({ prompt: "p", schema: {}, budgetUsd: 5, model: "haiku", play: { root: "/Users/me/runit", session: SESSION } }).args.join(" ");
  assert.match(again, new RegExp(`--resume ${SESSION}`));
  const bad = (play) => assert.throws(() => claude.command({ prompt: "p", schema: {}, budgetUsd: 1, model: "haiku", play }));
  bad({ root: '/x"; echo' }); bad({ root: "/x", session: "--dangerously-skip-permissions" });
});

test("the session id comes from the agent's start event and goes back on every answer, whatever the model said", async () => {
  const lines = [{ ev: { type: "init", session: SESSION, needsLogin: [] } }, { ev: { type: "result", output: { status: "needs_input", message: "ask", step: "extract", questions: [{ id: "run-criteria", text: "Run?", options: ["Run these criteria"] }] } } }];
  const spawn = () => { const c = new EventEmitter(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.stdin = new PassThrough(); c.kill = () => {}; setTimeout(() => { for (const l of lines) c.stdout.write(JSON.stringify(l) + "\n"); c.stdout.end(); setTimeout(() => c.emit("close", 0), 5); }, 0); return c; };
  const ad = { name: "fake", binary: "fake", command: () => ({ args: [], stdin: "" }), parse: (l) => JSON.parse(l).ev };
  const a = await executeWithAgent({ prompt: "x" }, { adapter: ad, spawn });
  assert.equal(a.status, "needs_input"); assert.equal(a.session, SESSION); assert.equal(a.step, "extract");
  assert.throws(() => validateOutput({ status: "needs_input", message: "m", step: "publishing", questions: [{ id: "a", text: "t" }] }), /step must be one of/);
  assert.equal(validateOutput({ status: "done", message: "m", session: "x" }).session, undefined);
});

test("a finished play run is believed only through the run files it saved since it began, validated by runit", async () => {
  const since = new Date(Date.now() - 60_000).toISOString();
  const done = { status: "done", message: "found 2 failures", session: SESSION };
  const ok = await run("play", { ...good, since }, { config, adapter, mirror: mirrorWith(example), active: idle, execute: async () => done });
  assert.equal(ok.status, "done"); assert.equal(ok.session, SESSION); assert.equal(ok.played.key, KEY); assert.equal(ok.played.runs[0].runId, example.runId);
  assert.ok(Object.keys(ok.played.runs[0].counts).length > 0); assert.deepEqual(ok.played.runs[0].errors, []);
  // the agent says done and saved nothing
  assert.match((await run("play", { ...good, since }, { config, adapter, mirror: mirrorWith(), active: idle, execute: async () => done })).message, /saved no run file/);
  // a file from before the run began is not this run's
  const old = mirrorWith(example); const f = join(old, KEY, `${example.runId}-run.json`); utimesSync(f, new Date(Date.now() - 3 * 3600_000), new Date(Date.now() - 3 * 3600_000));
  assert.equal((await run("play", { ...good, since }, { config, adapter, mirror: old, active: idle, execute: async () => done })).status, "failed");
  // a run file runit's own checks refuse
  const broken = mirrorWith({ ...example, mode: "nonsense" });
  const r = await run("play", { ...good, since }, { config, adapter, mirror: broken, active: idle, execute: async () => done });
  assert.equal(r.status, "failed"); assert.match(r.message, /did not pass runit's checks/);
  // questions, logins and failures pass through untouched, session included
  const q = { status: "needs_input", message: "m", step: "setup", session: SESSION, questions: [{ id: "a", text: "t" }] };
  assert.deepEqual(await run("play", good, { config, adapter, mirror: mirrorWith(), active: idle, execute: async () => q }), q);
});

test("a failed or stopped play run takes its own marker away, and only its own", async () => {
  let cleared = 0;
  const fail = async () => ({ status: "failed", message: "stopped" });
  await run("play", good, { config, adapter, mirror: mirrorWith(), active: () => null, execute: fail, clear: () => { cleared++; } });
  assert.equal(cleared, 0);
  await run("play", { ...good, session: SESSION }, { config, adapter, mirror: mirrorWith(), active: () => ({ key: "OTHER-1" }), execute: fail, clear: () => { cleared++; } });
  assert.equal(cleared, 0);
  await run("play", { ...good, session: SESSION }, { config, adapter, mirror: mirrorWith(), active: () => ({ key: KEY }), execute: fail, clear: () => { cleared++; } });
  assert.equal(cleared, 1);
});

test("a restart clears an abandoned marker of the same ticket only, and only for a new run", async () => {
  let cleared = 0, marker = { key: KEY, phase: "extract" };
  const opts = { config, adapter, mirror: mirrorWith(), active: () => marker, execute: async () => ({ status: "needs_input", message: "m", questions: [{ id: "a", text: "t" }] }), clear: () => { cleared++; marker = null; } };
  assert.equal((await run("play", { ...good, restart: true, session: SESSION }, opts)).status, "failed");
  assert.equal(cleared, 0);
  marker = { key: "OTHER-1", phase: "testing" };
  assert.match((await run("play", { ...good, restart: true }, opts)).message, /already in progress/); assert.equal(cleared, 0);
  marker = { key: KEY, phase: "extract" };
  assert.equal((await run("play", { ...good, restart: true }, opts)).status, "needs_input"); assert.equal(cleared, 1);
});

test("the task view carries the ticket key only when it is a plain key", async () => {
  const runner = (params) => { const r = createAgentRunner({ getConfig: () => config, getAdapter: () => adapter, run: () => new Promise(() => {}) }); return r.start("play", params).view; };
  assert.equal(runner(good).key, KEY);
  assert.equal(runner({ ...good, key: "<img onerror=x>" }).key, undefined);
});

test("the task view keeps a play run's inputs, never its session or answers, so any tab can send the next turn", () => {
  const r = createAgentRunner({ getConfig: () => config, getAdapter: () => adapter, run: () => new Promise(() => {}) });
  const view = r.start("play", { ...good, session: SESSION, answers: [{ id: "a", answer: "b" }], since: "x" }).view;
  assert.deepEqual(Object.keys(view.inputs).sort(), Object.keys(good).filter((k) => ["key", "env", "journeys", "cassette", "params"].includes(k)).sort());
  assert.equal(JSON.stringify(view).includes(SESSION), false);
});

test("the cassette decides what else a run needs: defaults, required values, a chosen cassette, a tie, a forbidden host", async () => {
  const strict = cassette("strict", ["app.example.test"], { region: { label: "Region", required: true } });
  const other = cassette("other", ["app.example.test", "elsewhere.example.test"], { stage: { label: "Stage", default: "qa" } });
  const forbid = cassette("forbid", ["x.example.test"], undefined, { neverHosts: ["prod.example.test"] });
  const asked = async (params, cassettes) => { let req; const a = await runTask("play", params, { config: { ...config, allowedHosts: ["app.example.test", "prod.example.test", "elsewhere.example.test"] }, adapter, mirror: mirrorWith(), active: idle, cassettes: () => cassettes, execute: async (r) => { req = r; return { status: "failed", message: "x" }; } }); return { a, req }; };
  assert.match((await asked(good, [strict])).a.message, /Region is required/);
  assert.match((await asked({ ...good, params: { region: "eu" } }, [strict])).req.prompt, /Region: "eu"/);
  assert.match((await asked(good, [mc, other])).a.message, /several cassettes fit this environment \(mc-test, other\): choose one/);
  assert.match((await asked({ ...good, cassette: "other" }, [mc, other])).req.prompt, /Stage: "qa"/); // the default of the chosen cassette
  assert.match((await asked({ ...good, env: "https://prod.example.test/", cassette: "mc-test" }, [mc, forbid])).a.message, /must never be tested/);
  const none = await asked({ ...good, env: "https://elsewhere.example.test/" }, [mc]);
  assert.match(none.req.prompt, /no cassette matched/); assert.doesNotMatch(none.req.prompt, /Project|Team|Locale/);
  assert.match((await asked({ ...good, env: "https://elsewhere.example.test/", params: { project: "x" } }, [mc])).a.message, /no cassette does not ask|does not ask for "project"/);
});

test("another task cannot start while a dry run waits for the runner; a new dry run can", async () => {
  const r = createAgentRunner({ getConfig: () => config, getAdapter: () => adapter, run: async () => ({ status: "needs_input", message: "ok", questions: [] }) });
  assert.equal(r.start("play", { key: KEY }).ok, true);
  await new Promise((res) => setTimeout(res, 20));
  const refused = r.start("import", { link: "https://x.example/f" });
  assert.equal(refused.ok, false); assert.equal(refused.status, 409);
  assert.equal(r.start("play", { key: KEY }).ok, true);
});

test("a play is refused when the cassettes cannot be read, so the never-test list is never skipped", async () => {
  const mirror = mirrorWith();
  const r = await runTask("play", good, { config, adapter, mirror, active: idle, execute: never, cassettes: () => { throw new Error("sources.json is not valid"); } });
  assert.equal(r.status, "failed"); assert.match(r.message, /never-test list/);
});

test("a host not on the allowed list is allowed only with the runner's confirmation, and only once the run really starts", async () => {
  const env = "https://new.example.test/p", mirror = mirrorWith(), added = [];
  const o = { config, adapter, mirror, active: idle, allow: async (h) => { added.push(h); } };
  assert.match((await run("play", { ...good, env }, { ...o, execute: never })).message, /not on the allowed list: confirm/);
  assert.match((await run("play", { ...good, env, allowHost: "yes" }, { ...o, execute: never })).message, /confirm/); // only a real true counts
  assert.deepEqual(added, []);
  await run("play", { ...good, env, allowHost: true }, { ...o, execute: async () => ({ status: "needs_input", message: "q", questions: [{ id: "a", text: "q" }] }) });
  assert.deepEqual(added, ["new.example.test"]);
  await run("play", { ...good, allowHost: true }, { ...o, execute: async () => ({ status: "failed", message: "x" }) });
  assert.deepEqual(added, ["new.example.test"]); // an allowed host needs no change
  await run("play", { ...good, env, allowHost: true }, { ...o, active: () => ({ key: "ABC-2", phase: "testing" }), execute: never });
  assert.deepEqual(added, ["new.example.test"]); // a refused run changes nothing
});

test("the sign-in turn keeps the browser open, nudges once if the agent gives up early, and never believes a login that was not saved", async () => {
  const state = join(mkdtempSync(join(tmpdir(), "runit-state-")), "default.json"), cfg = { ...config, storageState: state };
  const o = { config: cfg, adapter, mirror: mirrorWith(), active: idle };
  const params = { ...good, session: SESSION, answers: [{ id: "signin", answer: "open the browser to sign in" }, { id: "note", answer: "use the SSO button" }] };
  const asks = [];
  const early = await run("play", params, { ...o, execute: async (r) => { asks.push(r.prompt); return asks.length === 1 ? { status: "needs_login", message: "x", session: SESSION } : (writeFileSync(state, "{}"), { status: "needs_input", message: "q", questions: [{ id: "a", text: "q" }], session: SESSION }); } });
  assert.equal(asks.length, 2); assert.match(asks[0], /KEEP THIS TURN OPEN/); assert.match(asks[0], /browser_wait_for/); assert.match(asks[0], /an extra message from the runner: "use the SSO button"/); assert.match(asks[1], /ended the turn before the runner could sign in/);
  assert.equal(early.status, "needs_input"); // the second try saved the login
  utimesSync(state, new Date(Date.now() - 3600_000), new Date(Date.now() - 3600_000)); // a login saved long before this turn does not count
  const unsaved = await run("play", params, { ...o, execute: async () => ({ status: "needs_input", message: "q", questions: [{ id: "a", text: "q" }], session: SESSION }) });
  assert.equal(unsaved.status, "needs_login"); assert.match(unsaved.message, /not saved/);
  const first = await run("play", { ...good }, { ...o, execute: async (r) => { asks.push(r.prompt); return { status: "needs_login", message: "x" }; } });
  assert.equal(first.status, "needs_login"); assert.match(asks.at(-1), /end the turn at once with status "needs_login"/);
});

test("each dashboard turn is timed against the run's marker, with how it ended and what it cost", async () => {
  const before = process.env.RUNIT_HOME, home = mkdtempSync(join(tmpdir(), "runit-timing-"));
  process.env.RUNIT_HOME = home;
  try {
    const started = new Date(Date.now() - 60_000).toISOString();
    await run("play", { ...good, session: SESSION }, { config, adapter, mirror: mirrorWith(), active: () => ({ key: KEY, phase: "testing", startedAt: started }), execute: async () => ({ status: "needs_input", message: "q", questions: [{ id: "a", text: "q" }], costUsd: 0.4 }) });
    const { sessionsOf } = await import("../lib/analytics.mjs"), { activeFile } = await import("../lib/home.mjs");
    const [s] = sessionsOf(activeFile(), KEY);
    assert.equal(s.turns, 1); assert.equal(s.costUsd, 0.4);
  } finally { if (before === undefined) delete process.env.RUNIT_HOME; else process.env.RUNIT_HOME = before; }
});
