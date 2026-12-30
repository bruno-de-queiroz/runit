import assert from "node:assert/strict";
import { test } from "node:test";
import { countsOf, ownerOf, runIdOf, STATUSES, WORST_FIRST } from "../lib/run-file.mjs";

test("a run file is <run-id>-run.json; any other name has no run id", () => {
  assert.equal(runIdOf("20261207-1432-ab12-admin-run.json"), "20261207-1432-ab12-admin");
  for (const bad of ["-run.json", "x.json", ".x-run.json", "a b-run.json", undefined]) assert.equal(runIdOf(bad), null, String(bad));
});

test("a file or folder named after a run belongs to the longest run id it starts with", () => {
  const ids = ["R-1", "R-1-teamb"];
  assert.equal(ownerOf("R-1-teamb.webm", ids), "R-1-teamb");
  assert.equal(ownerOf("R-1-A1_step-1.png", ids), "R-1");
  assert.equal(ownerOf("R-1", ids), "R-1");
  assert.equal(ownerOf("R-10.webm", ids), undefined);
});

test("the verdicts are one list, counted over every status", () => {
  assert.deepEqual([...WORST_FIRST].sort(), [...STATUSES].sort());
  assert.deepEqual(countsOf([{ status: "PASS" }, { status: "FAIL" }, { status: "PASS" }, null]), { PASS: 2, FAIL: 1, BLOCKED: 0, UNVERIFIABLE: 0, NOT_RUN: 0 });
});
