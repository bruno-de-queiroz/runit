#!/usr/bin/env node
// Stop hook: while a test run is in its publishing phase, the session cannot end before every run written in this test run has a
// remote marker (<run-id>-publish.json, written by record-publish.mjs) and the summary exists (summary.mjs). It blocks once; a second stop is let through so a
// failed upload can never trap the session (the missing marker then shows as "no record" in runit).
import { readActive } from "../../../lib/active-run.mjs";
import { owed } from "./published.mjs";

let input = {};
try { input = JSON.parse(await new Promise((res) => { let d = ""; process.stdin.on("data", (c) => (d += c)); process.stdin.on("end", () => res(d || "{}")); })); } catch { /* no stdin */ }
const active = readActive();
if (!input.stop_hook_active && active?.phase === "publishing") {
  const todo = owed(active.key, active.startedAt);
  if (todo.length) console.log(JSON.stringify({ decision: "block", reason: todo.join("\n") }));
}
