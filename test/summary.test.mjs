import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { baseRunId, buildDraft, sessionOf } from "../skills/play/scripts/summary.mjs";

const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));

test("the base run id is the longest common prefix, or the run id for one team", () => {
  assert.equal(baseRunId(["R1-south-admin"]), "R1-south-admin");
  assert.equal(baseRunId(["20261207-1432-ab12-admin", "20261207-1432-ab12-mixed"]), "20261207-1432-ab12");
});

test("the draft follows the template: summary, criteria, validations table, recordings, questions, footer", () => {
  const b = structuredClone(example); b.env.journeyName = "other"; b.runId += "-other"; b.acs[0].status = "FAIL"; b.acs[0].reason = "Button stayed enabled";
  const a = structuredClone(example); a.runId += "-example"; 
  const { text, base } = buildDraft([{ run: a, dir: "/x" }, { run: b, dir: "/x" }], { footer: "This run took 9m" });
  assert.equal(base, "20261207-1432-ab12");
  for (const part of ["## runit Summary", "- Run ID: 20261207-1432-ab12", "### Acceptance Criterias", "- A1: The save button is disabled while the form is invalid.", "| AC | Example journey | other |", "| A1 | ✅ | ❌ |", "#### Recordings", "#### Bugs", "Button stayed enabled", "#### Questions", "- Q1: ", "(A1)", "####\nThis run took 9m"]) assert.ok(text.includes(part), part);
  assert.ok(!text.includes("#### Blockers")); // empty blocks are omitted
});

test("the summary is named after the runs' session, not a guess from their ids", () => {
  const r = (runId) => ({ run: { runId, session: "20261207-1432-ab12" } });
  assert.equal(sessionOf([r("20261207-1432-ab12-store-manager"), r("20261207-1432-ab12-store-viewer")]), "20261207-1432-ab12");
  assert.equal(sessionOf([{ run: { runId: "a-x" } }, { run: { runId: "a-y" } }]), "a"); // no session: what the ids share
});
