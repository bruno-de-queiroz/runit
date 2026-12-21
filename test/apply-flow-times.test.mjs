import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFlowTimes } from "../skills/play/scripts/apply-flow-times.mjs";

const mk = () => ({
  acs: [{ steps: [{ flowStep: "open" }, { flowStep: "save" }, { n: 3 }] }],
  questions: [{ flowStep: "q1" }],
});
const results = [
  { i: 0, op: "goto", id: "open", at: "00:03" },
  { i: 1, op: "verify", id: "save", at: "00:14" },
  { i: 2, op: "verify", at: "00:20" },
  { i: 3, op: "verify", id: "q1", at: "00:31" },
];

test("each flowStep gets the time of the result with that id, and nothing else changes", () => {
  const run = mk();
  assert.deepEqual(applyFlowTimes(run, results), { ok: true, set: 3 });
  assert.deepEqual(run.acs[0].steps.map((s) => s.videoTimestamp), ["00:03", "00:14", undefined]);
  assert.equal(run.questions[0].videoTimestamp, "00:31");
});

test("an unknown, untimed or duplicated id changes nothing and is reported", () => {
  const run = mk();
  const bad = [{ id: "open", at: "00:03" }, { id: "save" }, { id: "open", at: "00:09" }, { id: "q1", at: "00:31" }];
  const r = applyFlowTimes(run, bad);
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing.sort(), ["open", "save"]);
  assert.equal(run.acs[0].steps[0].videoTimestamp, undefined);
});
