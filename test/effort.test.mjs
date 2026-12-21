import { test } from "node:test";
import assert from "node:assert/strict";
import { sumUsage, effortLines } from "../skills/play/scripts/effort.mjs";

const user = (text, timestamp) => ({ type: "user", timestamp, message: { role: "user", content: text } });
const asst = (id, usage, timestamp) => ({ type: "assistant", timestamp, uuid: id, message: { id, usage } });

const rows = [
  user("earlier chat", "2026-12-09T09:00:00Z"),
  asst("m0", { input_tokens: 5, output_tokens: 5 }, "2026-12-09T09:01:00Z"),
  user("<command-name>/runit:play</command-name> runit:play SC-1", "2026-12-09T10:00:00Z"),
  asst("m1", { input_tokens: 10, output_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 50000 }, "2026-12-09T10:01:00Z"),
  asst("m1", { input_tokens: 10, output_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 50000 }, "2026-12-09T10:01:01Z"),
  asst("m2", { input_tokens: 2, output_tokens: 300, cache_read_input_tokens: 70000 }, "2026-12-09T10:30:00Z"),
];

test("sums usage from the marker turn and counts each message id once", () => {
  const s = sumUsage(rows);
  assert.deepEqual(
    { calls: s.calls, input: s.input, output: s.output, cacheWrite: s.cacheWrite, cacheRead: s.cacheRead },
    { calls: 2, input: 12, output: 400, cacheWrite: 1000, cacheRead: 120000 },
  );
  assert.equal(s.from, "2026-12-09T10:00:00Z");
  assert.equal(s.to, "2026-12-09T10:30:00Z");
});

test("--until cuts the window", () => {
  const s = sumUsage(rows, { until: "2026-12-09T10:05:00Z" });
  assert.equal(s.calls, 1);
});

test("a missing marker is reported, never guessed", () => {
  assert.ok(sumUsage(rows, { marker: "nope" }).error);
});

test("effort lines carry time, recordings and tokens", () => {
  const s = sumUsage(rows);
  const text = effortLines(s, { testsEnd: "2026-12-09T10:20:00Z", clips: [300, 65] }).join("\n");
  assert.match(text, /about 30 minutes wall-clock/);
  assert.match(text, /tests finished at about 10:20 UTC/);
  assert.match(text, /Screen recordings total 6:05 \(5:00, 1:05\)/);
  assert.match(text, /2 model calls/);
  assert.match(text, /120\.0k cache-read tokens/);
});

test("the last run in a session is measured, not the first", () => {
  const second = [
    ...rows,
    user("<command-name>/runit:play</command-name> SC-2", "2026-12-10T08:00:00Z"),
    asst("m9", { input_tokens: 1, output_tokens: 7 }, "2026-12-10T08:05:00Z"),
  ];
  const s = sumUsage(second);
  assert.equal(s.from, "2026-12-10T08:00:00Z");
  assert.deepEqual([s.calls, s.output], [1, 7]);
});

test("the marker is the command tag: the skill name in a reminder does not start a window", () => {
  const noisy = [user("reminder lists skill runit:play among others", "2026-12-09T08:00:00Z"), ...rows];
  assert.equal(sumUsage(noisy).from, "2026-12-09T10:00:00Z");
  assert.ok(sumUsage([noisy[0]]).error);
});

test("--since starts the window at a time, without any marker", () => {
  const s = sumUsage(rows, { since: "2026-12-09T10:20:00Z" });
  assert.deepEqual([s.calls, s.output, s.from], [1, 300, "2026-12-09T10:30:00Z"]);
  assert.ok(sumUsage(rows, { since: "2027-01-01T00:00:00Z" }).error);
});

const flow = (id, team, usage, timestamp) => ({ type: "assistant", timestamp, uuid: id, message: { id, model: "claude-x", usage, content: [{ type: "tool_use", name: "mcp__plugin_runit_playwright__browser_run_code_unsafe", input: { filename: `/h/.runit/runs/r1-${team}/flow.js` } }] } });
test("tokens are split into pre-flight, each team's clip (rehearsal and recording) and the rest", () => {
  const u = (n) => ({ input_tokens: n, output_tokens: 0 });
  const s = sumUsage([
    user("<command-name>/runit:play</command-name>", "2026-12-09T10:00:00Z"),
    asst("p1", u(1), "2026-12-09T10:01:00Z"),
    flow("a1", "ga", u(10), "2026-12-09T10:02:00Z"),
    flow("a2", "ga", u(100), "2026-12-09T10:03:00Z"),
    asst("x1", u(1000), "2026-12-09T10:04:00Z"),
    flow("b1", "gb", u(10000), "2026-12-09T10:05:00Z"),
    asst("z1", u(100000), "2026-12-09T10:06:00Z"),
  ]);
  assert.equal(s.preflight.input, 1);
  assert.equal(s.clips["r1-ga"].input, 110);
  assert.equal(s.clips["r1-gb"].input, 11000); // its setup (x1) counts with it
  assert.equal(s.reporting.input, 100000);
  assert.equal(s.input, 111111);
  assert.equal(s.clips["r1-ga"].model, "claude-x");
});

const split = (id, usage, timestamp, team) => [
  { type: "assistant", timestamp, uuid: id + "t", message: { id, model: "claude-x", usage, content: [{ type: "text", text: "go" }] } },
  ...(team ? [{ type: "assistant", timestamp, uuid: id + "u", message: { id, model: "claude-x", usage, content: [{ type: "tool_use", name: "browser_run_code_unsafe", input: { filename: `/h/.runit/runs/r1-${team}/flow.js` } }] } }] : []),
];
test("a message split over several rows is placed by its flow call, and a re-recorded team does not swallow the next one", () => {
  const u = (n) => ({ input_tokens: n, output_tokens: 0 });
  const s = sumUsage([
    user("<command-name>/runit:play</command-name>", "2026-12-09T10:00:00Z"),
    ...split("p1", u(1), "2026-12-09T10:01:00Z"),
    ...split("a1", u(10), "2026-12-09T10:02:00Z", "ga"),
    ...split("b1", u(100), "2026-12-09T10:03:00Z", "gb"),
    ...split("a2", u(1000), "2026-12-09T10:04:00Z", "ga"),
    ...split("z1", u(10000), "2026-12-09T10:05:00Z"),
  ]);
  assert.equal(s.preflight.input, 1);
  assert.equal(s.clips["r1-ga"].input, 1010);
  assert.equal(s.clips["r1-gb"].input, 100);
  assert.equal(s.reporting.input, 10000);
});

test("the work between two clips (identity switch, writing the next flow) counts for the next team", () => {
  const u = (n) => ({ input_tokens: n, output_tokens: 0 });
  const s = sumUsage([
    user("<command-name>/runit:play</command-name>", "2026-12-09T10:00:00Z"),
    ...split("a1", u(1), "2026-12-09T10:01:00Z", "ga"),
    ...split("gap", u(10), "2026-12-09T10:02:00Z"),
    ...split("b1", u(100), "2026-12-09T10:03:00Z", "gb"),
    ...split("tail", u(1000), "2026-12-09T10:04:00Z"),
  ]);
  assert.equal(s.clips["r1-ga"].input, 1);
  assert.equal(s.clips["r1-gb"].input, 110);
  assert.equal(s.reporting.input, 1000);
});
