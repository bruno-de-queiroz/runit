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

test("a criterion only a later journey has is listed, in the table and in the bugs, not only the first journey's", () => {
  const a = structuredClone(example); a.runId += "-a";
  const b = structuredClone(example); b.runId += "-b"; b.env.journey = "B"; b.env.journeyName = "second"; b.startedAt = "2026-12-07T14:50:00Z"; b.finishedAt = "2026-12-07T14:55:00Z";
  b.acs = [{ id: "B1", text: "Only the second journey checks this.", origin: "ticket", status: "FAIL", reason: "It broke", steps: [] }];
  const { text } = buildDraft([{ run: a, dir: "/x" }, { run: b, dir: "/x" }]);
  for (const part of ["- B1: Only the second journey checks this.", "| B1 | ⚪ | ❌ |", "| A1 | ✅ | ⚪ |", "#### Bugs\n- B1\n    - second: It broke"]) assert.ok(text.includes(part), part);
  assert.match(text, /This run took 23m 0s of browser testing/);
});

test("a run without finishedAt says the testing time was not recorded, never NaN", () => {
  const a = structuredClone(example); delete a.finishedAt;
  const { text } = buildDraft([{ run: a, dir: "/x" }]);
  assert.ok(!text.includes("NaN"), text);
  assert.match(text, /The browser testing time was not recorded/);
});

test("Recordings link the clip from the publish marker once it is uploaded, and give the local path otherwise", () => {
  const remote = { url: "https://store.example/f", files: { "20261207-1432-ab12.webm": { url: "https://store.example/clip" } } };
  const linked = buildDraft([{ run: structuredClone(example), dir: "/x", remote }]).text;
  assert.ok(linked.includes("- [Example journey](https://store.example/clip)"), linked);
  assert.ok(linked.includes("- Evidence: https://store.example/f"));
  const local = buildDraft([{ run: structuredClone(example), dir: "/x" }]).text;
  assert.ok(local.includes("- Example journey: /x/20261207-1432-ab12.webm"), local);
});

test("the summary is named after the runs' session, not a guess from their ids", () => {
  const r = (runId) => ({ run: { runId, session: "20261207-1432-ab12" } });
  assert.equal(sessionOf([r("20261207-1432-ab12-store-manager"), r("20261207-1432-ab12-store-viewer")]), "20261207-1432-ab12");
  assert.equal(sessionOf([{ run: { runId: "a-x" } }, { run: { runId: "a-y" } }]), "a"); // no session: what the ids share
});

test("a session id that is not a plain name never becomes part of a file path, and a clip uploaded without its own link points at the evidence folder", async () => {
  const run = example;
  assert.equal(sessionOf([{ run: { ...run, session: "../../tmp/evil" } }]), run.runId);
  assert.equal(sessionOf([{ run: { ...run, session: "ok-session.1" } }]), "ok-session.1");
  const clip = run.video.path.split("/").pop();
  const { text } = buildDraft([{ run, dir: "/x", remote: { url: "https://d.example/F", files: { [clip]: { id: "ID" } } } }]);
  assert.match(text, /\[[^\]]+\]\(https:\/\/d\.example\/F\)/); assert.doesNotMatch(text, /\/x\//);
});
