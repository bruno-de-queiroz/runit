import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateRun, downgradeInvalidPasses, warnRun } from "../skills/play/scripts/validate-run.mjs";

const load = () => JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));

test("example run is valid", () => {
  assert.deepEqual(validateRun(load()), []);
});

test("a clip with no timestamped step warns; a stamped step, or no clip, does not", () => {
  const run = load();
  assert.deepEqual(warnRun(run), []);
  for (const ac of run.acs) for (const s of ac.steps) delete s.videoTimestamp;
  for (const q of run.questions) delete q.videoTimestamp;
  assert.match(warnRun(run)[0], /no step has a videoTimestamp/);
  assert.deepEqual(validateRun(run), []); // a warning, never an error
  run.video = null;
  assert.deepEqual(warnRun(run), []);
});

test("a clip or screenshot not named after the run id warns", () => {
  const run = load();
  assert.deepEqual(warnRun(run), []); // the example follows the convention
  run.acs[0].steps[0].screenshot = "A1_step-1.png";
  run.video.path = "clips/video-1.webm";
  const w = warnRun(run).find((m) => m.includes("named after the run id"));
  assert.match(w, /A1_step-1\.png/);
  assert.match(w, /video-1\.webm/);
  assert.match(warnRun(run).join("\n"), /bare file names, not paths: clips\/video-1\.webm/);
  assert.deepEqual(validateRun(run), []); // never an error
});

test("flowStep must be a string", () => {
  const run = load();
  run.acs[0].steps[0].flowStep = 3;
  assert.ok(validateRun(run).some((e) => e.includes("flowStep")));
});

test("PASS without an assertion is rejected and downgraded", () => {
  const run = load();
  delete run.acs[0].steps[0].assertion;
  assert.ok(validateRun(run).some((e) => e.includes("PASS needs at least one step with an assertion")));
  assert.deepEqual(downgradeInvalidPasses(run), ["A1"]);
  assert.equal(run.acs[0].status, "UNVERIFIABLE");
  assert.deepEqual(validateRun(run), []);
});

test("PASS with a failed assertion is rejected", () => {
  const run = load();
  run.acs[0].steps[0].assertion.passed = false;
  assert.ok(validateRun(run).some((e) => e.includes("failed assertion")));
});

test("env.params lists what the cassette asked for", () => {
  const ok = () => JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
  assert.deepEqual(validateRun(ok()), []);
  const none = ok(); none.env.params = []; assert.deepEqual(validateRun(none), []);
  const missing = ok(); delete missing.env.params; assert.ok(validateRun(missing).some((e) => e.includes("env.params")));
  for (const bad of [{ label: "", value: "x" }, { label: "Team", value: "" }, { label: "T", value: "<b>" }, { label: "x".repeat(41), value: "v" }, "text"]) { const r = ok(); r.env.params = [bad]; assert.ok(validateRun(r).some((e) => e.includes("env.params[0]")), JSON.stringify(bad)); }
  const twice = ok(); twice.env.params = [{ label: "Team", value: "a" }, { label: "Team", value: "b" }]; assert.ok(validateRun(twice).some((e) => /appears twice/.test(e)));
});

test("proposed ACs are never judged", () => {
  const run = load();
  run.acs[1].status = "PASS";
  assert.ok(validateRun(run).some((e) => e.includes("never judged")));
});

test("exploratory runs give no PASS or FAIL", () => {
  const run = load();
  run.mode = "exploratory";
  assert.ok(validateRun(run).some((e) => e.includes("exploratory")));
});

test("FAIL needs a screenshot", () => {
  const run = load();
  run.acs[0].status = "FAIL";
  run.acs[0].steps[0].screenshot = "";
  assert.ok(validateRun(run).some((e) => e.includes("needs a step with a screenshot")));
});

test("ticket AC needs a verbatim quote", () => {
  const run = load();
  run.acs[0].sourceQuote = "";
  assert.ok(validateRun(run).some((e) => e.includes("verbatim quote")));
});

test("finishedAt before startedAt is rejected", () => {
  const run = load();
  run.finishedAt = "2026-12-07T13:00:00Z";
  assert.ok(validateRun(run).some((e) => e.includes("finishedAt") && e.includes("before startedAt")));
});

test("timestamps in the future are rejected (placeholders)", () => {
  const run = load();
  run.finishedAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
  assert.ok(validateRun(run).some((e) => e.includes("finishedAt") && e.includes("future")));
  const run2 = load();
  run2.startedAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
  run2.finishedAt = null;
  assert.ok(validateRun(run2).some((e) => e.includes("startedAt") && e.includes("future")));
});

test("startedAt must be a date-time", () => {
  const run = load();
  run.startedAt = "yesterday";
  assert.ok(validateRun(run).some((e) => e.includes("startedAt")));
});

test("AC ids are <journey letter><number>, and the run names its journey", () => {
  for (const bad of ["AC-1", "AC1", "A-1", "a1", "A0", "A01", "A1a", "1", "AA1"]) {
    const run = load();
    run.acs[0].id = bad;
    assert.ok(validateRun(run).some((e) => /journey letter/.test(e)), `${bad} should be rejected`);
  }
  const run = load();
  run.acs[1].id = "A12"; // A1 stays: a question points at it
  assert.deepEqual(validateRun(run), []);
});

test("a run covers one journey: other journeys' ACs stay NOT_RUN, and env.journey is required", () => {
  const mk = () => { const r = load(); r.acs[1].id = "B1"; r.acs[1].status = "NOT_RUN"; return r; };
  assert.deepEqual(validateRun(mk()), []);
  const noEnv = mk(); delete noEnv.env.journey;
  assert.ok(validateRun(noEnv).some((e) => /env\.journey/.test(e)));
  const judged = mk(); judged.acs[1].status = "PASS";
  assert.ok(validateRun(judged).some((e) => /belongs to journey B/.test(e)));
});

test("env.cassette, ticket.url and ticket.provider are checked as text", () => {
  const set = (f) => { const run = load(); f(run); return validateRun(run); };
  assert.deepEqual(set((r) => { r.env.cassette = "shop-admin"; }).filter((e) => /cassette/.test(e)), []);
  for (const bad of [5, ["x"], "Bad Name", ""]) assert.ok(set((r) => { r.env.cassette = bad; }).some((e) => e.includes("cassette")), JSON.stringify(bad));
  for (const bad of [123, ["x"], "http://insecure.example/T-1", "not a url"]) assert.ok(set((r) => { r.ticket.url = bad; }).some((e) => e.includes("ticket.url")), JSON.stringify(bad));
  for (const bad of [123, ["x"], "bad/name", "x".repeat(41)]) assert.ok(set((r) => { r.ticket.provider = bad; }).some((e) => e.includes("ticket.provider")), JSON.stringify(bad));
});

test("env.journeyName is required: a short name of at most 32 characters of plain text", () => {
  const ok = load();
  ok.env.journeyName = "Store manager";
  assert.deepEqual(validateRun(ok), []);
  assert.ok(!warnRun(ok).some((w) => /journeyName/.test(w)));
  const none = load(); delete none.env.journeyName;
  assert.ok(validateRun(none).some((e) => /env\.journeyName: required/.test(e)));
  for (const bad of ["", "x".repeat(33), "two\nlines", "<b>bold</b>", 7]) { const r = load(); r.env.journeyName = bad; assert.ok(validateRun(r).some((e) => /env\.journeyName/.test(e)), JSON.stringify(bad)); }
});

test("env.replaces is a non-empty array of other run ids", () => {
  const run = load();
  run.env.replaces = ["old-run"];
  assert.deepEqual(validateRun(run), []);
  for (const bad of ["old-run", [], [""], [run.runId]]) { run.env.replaces = bad; assert.match(validateRun(run).join("\n"), /env\.replaces/); }
});

test("a run read from a ticket system must carry the ticket's link and the system's name; with no ticket system it need not", () => {
  const run = load();
  assert.deepEqual(validateRun(run, { ticketLink: true }), []);
  delete run.ticket.url; delete run.ticket.provider;
  const e = validateRun(run, { ticketLink: true }).join("\n");
  assert.match(e, /ticket\.url: required/); assert.match(e, /ticket\.provider: required/);
  assert.deepEqual(validateRun(run), []); // no ticket system: the criteria came from text
});

test("a run must name its session; env.cassette is text or left out, never null", () => {
  const run = load(); delete run.session;
  assert.ok(validateRun(run).some((e) => /^session: required/.test(e)));
  const n = load(); n.env.cassette = null;
  assert.ok(validateRun(n).some((e) => e.includes("env.cassette")));
});

test("a parameter the cassette requires must be among env.params", () => {
  const run = load();
  run.env.params = [{ label: "Locale", value: "en" }];
  assert.deepEqual(validateRun(run, { required: ["Locale"] }), []);
  assert.ok(validateRun(run, { required: ["Project"] }).some((e) => e.includes('requires "Project"')));
  assert.deepEqual(validateRun(run), []); // no cassette, nothing required
});
