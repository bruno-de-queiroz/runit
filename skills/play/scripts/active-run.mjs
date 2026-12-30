#!/usr/bin/env node
// Sets and clears the "a test run is executing" marker (lib/active-run.mjs) for the skill.
// Usage: active-run.mjs set --key SC-123 [--run-id <id>] [--journey <name>] [--phase setup|extract|testing|publishing]
//                           [--title <ticket title>] [--env <url>] [--param "Label=value"]... [--acs-file <json>] [--confirmed]
//        --param is one value the cassette asked for (Label=value, repeat it); together they replace the marker's list.
//        --acs-file is a JSON array of { id, text, journey?, confidence?, status? } (status: PASS FAIL BLOCKED UNVERIFIABLE NOT_RUN); it replaces the list.
//        `--confirmed` says the runner just said yes to exactly this list; a new --acs-file without it clears that.
//        `--phase testing` is refused until the marker holds the environment and the confirmed criteria.
//        Everything but key and phase is shown on the dashboard's In progress page, so it is cut to a safe size here.
//        active-run.mjs clear [--unpublished]   (refused in the publishing phase while a run has no remote marker or the Summary is missing)
// `set` merges into the current marker for the same ticket and refreshes updatedAt, so call it at every phase change.
import { readFileSync } from "node:fs";
import { activeFile, expand } from "../../../lib/home.mjs";
import { clearActive, readActive, setActive, testingGap } from "../../../lib/active-run.mjs";
import { owed } from "./published.mjs";
import { isMain } from "../../../lib/is-main.mjs";

if (isMain(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i > -1 ? rest[i + 1] : null; };
  if (cmd === "clear") {
    const file = opt("--file") ?? activeFile(), a = readActive(file);
    // A run that reached the publishing phase cannot be closed while a run has no remote marker or the Summary is missing,
    // unless that really could not be done (--unpublished).
    const todo = a?.phase === "publishing" && !rest.includes("--unpublished") ? owed(a.key, a.startedAt) : [];
    if (todo.length) { console.error(todo.join("\n")); process.exit(1); }
    clearActive(file);
  }
  else if (cmd === "set") {
    let acs = null;
    if (opt("--acs-file")) { try { acs = JSON.parse(readFileSync(expand(opt("--acs-file")), "utf8")); } catch (e) { console.error(`--acs-file: ${e.message}`); process.exit(2); } }
    const params = rest.flatMap((x, i) => (x === "--param" && rest[i + 1] ? [rest[i + 1]] : [])).map((kv) => { const at = kv.indexOf("="); if (at < 1 || at === kv.length - 1) { console.error(`--param needs Label=value, got "${kv}"`); process.exit(2); } return { label: kv.slice(0, at), value: kv.slice(at + 1) }; });
    const patch = { ...(rest.includes("--confirmed") ? { confirmedAt: new Date().toISOString() } : {}), key: opt("--key"), runId: opt("--run-id"), journey: opt("--journey"), ...(rest.includes("--replace") ? { replace: true } : {}), phase: opt("--phase"), title: opt("--title"), env: opt("--env"), ...(params.length ? { params } : {}), ...(acs ? { acs } : {}) };
    const file = opt("--file") ?? activeFile(), gap = testingGap(patch, file);
    if (gap) { console.error(gap); process.exit(2); }
    const r = setActive(patch, file);
    if (!r.ok) { console.error(r.problem); process.exit(2); }
    if (patch.phase === "publishing") console.log("Publishing starts here: the test browser must be closed first (browser_close). Close it now if it is still open.");
  } else { console.error("usage: active-run.mjs set --key K [--run-id R] [--journey J] [--phase P] [--title T] [--env URL] [--param Label=value]... [--acs-file F] [--confirmed] [--replace] | clear [--unpublished]"); process.exit(2); }
}
