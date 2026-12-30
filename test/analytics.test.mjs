import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { recordTurn, sessionsOf } from "../lib/analytics.mjs";
import { clearActive, setActive } from "../skills/play/scripts/active-run.mjs";

const T0 = Date.parse("2026-12-28T10:00:00Z"), min = (n) => T0 + n * 60_000;
const home = () => join(mkdtempSync(join(tmpdir(), "runit-analytics-")), "active-run.json");

test("the marker script keeps the phases of a session; clearing ends it", () => {
  const file = home();
  setActive({ key: "SC-1", phase: "setup", journey: "Admin" }, file, min(0));
  setActive({ key: "SC-1", phase: "extract" }, file, min(2));
  setActive({ key: "SC-1", phase: "extract", title: "same phase again" }, file, min(3)); // not a new phase
  setActive({ key: "SC-1", phase: "testing", journey: "Viewer" }, file, min(6));
  const [s] = sessionsOf(file, "SC-1");
  assert.deepEqual(s.phases, [{ phase: "setup", ms: 120_000 }, { phase: "extract", ms: 240_000 }, { phase: "testing", ms: 0 }]);
  assert.ok(s.open); assert.deepEqual(s.journeys, ["Admin", "Viewer"]);
  clearActive(file);
  assert.equal(sessionsOf(file, "SC-1")[0].open, false);
});

test("turns give the agent's time, the wait for the runner and the cost", () => {
  const file = home();
  const { active } = setActive({ key: "SC-2", phase: "setup" }, file, min(0));
  recordTurn(file, active, { startedAt: min(0), endedAt: min(4), status: "needs_input", costUsd: 0.5 });
  recordTurn(file, active, { startedAt: min(9), endedAt: min(15), status: "done", costUsd: 1.25 });
  const [s] = sessionsOf(file, "SC-2");
  assert.equal(s.turns, 2); assert.equal(s.agentMs, 10 * 60_000); assert.equal(s.waitMs, 5 * 60_000); assert.equal(s.costUsd, 1.75);
  assert.ok(s.totalMs >= 15 * 60_000); // an open session counts up to its last turn
});

test("bad keys and unreadable files give nothing, and never throw", () => {
  const file = home();
  assert.deepEqual(sessionsOf(file, "../x"), []); assert.deepEqual(sessionsOf(file, "NONE-1"), []);
  recordTurn(file, { key: "../x", startedAt: new Date().toISOString() }, { startedAt: 1, endedAt: 2, status: "done" });
  recordTurn(file, undefined, { startedAt: 1, endedAt: 2, status: "done" });
});
