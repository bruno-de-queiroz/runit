#!/usr/bin/env node
// Copies clip times from a flow result into run.json, by step id instead of by hand.
// In the flow, give each step you will report an `id`; in run.json put the same value in the step's (or question's)
// `flowStep`. The flow result echoes every step's `id` with its `at` (mm:ss from the clip start).
// Usage: apply-flow-times.mjs <run.json> <flow-result.json>
//   flow-result.json  the JSON the flow returned ({ results: [...] }, or the results array), saved to a file
// Sets videoTimestamp on every step and question that has a flowStep. Exits 1, writing nothing, if a flowStep has no
// timed result (a typo, a step that ran before the clip started, or a duplicated id).
import { readFileSync, writeFileSync } from "node:fs";
import { isMain } from "../../../lib/is-main.mjs";

export function applyFlowTimes(run, results) {
  const at = new Map();
  const dup = new Set();
  for (const r of results) {
    if (!r.id || !r.at) continue;
    if (at.has(r.id)) dup.add(r.id);
    at.set(r.id, r.at);
  }
  const targets = [...(run.acs ?? []).flatMap((a) => a.steps ?? []), ...(run.questions ?? [])].filter((x) => x.flowStep);
  const missing = targets.filter((x) => !at.has(x.flowStep) || dup.has(x.flowStep)).map((x) => x.flowStep);
  if (missing.length) return { ok: false, missing: [...new Set(missing)], duplicated: [...dup] };
  for (const x of targets) x.videoTimestamp = at.get(x.flowStep);
  return { ok: true, set: targets.length };
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const [file, resultFile] = args;
  if (!file || !resultFile || args.length > 2) {
    console.error("usage: apply-flow-times.mjs <run.json> <flow-result.json>");
    process.exit(2);
  }
  const run = JSON.parse(readFileSync(file, "utf8"));
  const flow = JSON.parse(readFileSync(resultFile, "utf8"));
  const r = applyFlowTimes(run, Array.isArray(flow) ? flow : flow.results ?? []);
  if (!r.ok) {
    console.error(`no timed result for flowStep: ${r.missing.join(", ")}${r.duplicated.length ? ` (ids used by more than one step: ${r.duplicated.join(", ")})` : ""}`);
    process.exit(1);
  }
  writeFileSync(file, JSON.stringify(run, null, 2) + "\n");
  console.log(`set videoTimestamp on ${r.set} step(s)`);
}
