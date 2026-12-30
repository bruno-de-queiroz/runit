# Plan and execute

## Known structure (app graph)
Before planning, run `node scripts/graph.mjs show --env <url>`. It lists pages, element locators and quirks learned from earlier runs of this app (PR previews of the same app share one graph).

- Treat it as **hints only**. Try a hinted route or locator first and fall back to a fresh snapshot when it does not match. Entries marked `(stale)` are older than 30 days.
- A hint is never evidence. Every verdict needs a fresh assertion in this run.
- Apply any `QUIRK:` line before wasting a step (for example a hidden native checkbox that must be toggled through the page).

## Plan
Per AC, write one or more Given/When/Then scenarios. Keep the plan in `run.json` (each scenario becomes steps). No approval is needed.

**Coverage matrix first.** Before recording anything, list every cell as AC x journey x scope. Split each AC into its clauses (for example "by name", "by key", "by exact ID", "saved value restored from My Views", "recent values", "Store change", "permission change", "delayed response") and the scopes the app offers (each Store, All Stores). Mark each cell *run*, *not applicable (why)* or *cannot be seen in the UI (why)*. Run every *run* cell in the same sub-run, so the first clip already covers them. Gaps found after publishing cost a second round of runs, clips and report edits.

**Forcing a race (delayed response).** When an AC says delayed or stale responses must not restore something, force it instead of skipping it: use the flow's `delay` op (it holds POST responses matching a pattern) and `undelay`. Start the action that fires the delayed request, change the state it depends on before the response lands, wait longer than the delay, then assert on the page. Always `undelay` afterwards. State the limit in the verdict: if the control is no longer visible after the change, the test shows that no stale value appeared, not that the late response was discarded inside the control.

**Permission change.** An AC about what an identity may do is judged only for the identity that was actually used. The cassette says how to switch identity.

## Execute
Use the Playwright MCP. For each step record, in `run.json`:

`{ n, action, expected, observed, screenshot, console, network, videoTimestamp, assertion }`

and, so the next run is faster, these optional fields:
- `page`: the full URL the step ran on.
- `target`: the locator you used for the action (role and name, label, or selector). Never put page content, credentials or ids you typed into it.
- `quirk`: one short sentence when the control needed a workaround (for example "native checkbox input is hidden offscreen, toggle it with a page script"). Otherwise null.

- `screenshot`: **only when something unexpected happens** (an error, a crash, a FAIL or BLOCKED step, a console or network error, a surprising state). Use `browser_take_screenshot`, named `<run-id>-<AC id>_step-<m>.png` (for example `<run-id>-A1_step-1.png`; a question's: `<run-id>-Q<n>.png`) with the same `<run-id>` as the clip, saved with an absolute `filename` into `~/.runit/tickets/<KEY>/`, and write that file name (no folder) in `screenshot`: files from two runs of one ticket then never share a name. Routine steps get none: the recording and the written assertion are the evidence. Delete any other screenshot taken while working; do not keep or upload them.
- `console` / `network`: only the error or warning entries seen during the step (`browser_console_messages`, `browser_network_requests`). Read them once the page has settled (wait for the network to go idle first). An `ERR_ABORTED` (or "cancelled") request that your own navigation caused, such as a probe or a `goto` that interrupted a request still in flight, is not an app failure: do not record it. Record a network error only if it still happens on a page you did not navigate away from, and say in the step when you discarded an abort.
- `videoTimestamp`: copy the `at` value of that step from the flow result (Recording, step 6).
- `assertion`: `{ locator, expected, observed, passed }`. The locator is the role, label or selector you checked. `observed` is what the page actually showed, copied from the snapshot, not paraphrased.

## Recording
The clip is the main evidence. It shows only steps that are already known to work, and it pauses on every check so a viewer can read it. There is exactly one way to record: the flow helper. In a live session the plugin blocks every other way (Playwright video tools, and screencast code outside the helper); a dashboard dry run runs without plugin hooks, so there the rule is yours to keep: never call a video tool and never write `page.screencast` code outside the helper.

Do these steps in order, once per journey:

1. **Explore, unrecorded.** With the normal browser tools (snapshot, click, type), reach every state the scenarios need and find a target for every element you will touch or check. A target is a Playwright selector, for example `role=button[name="Save"]`, `text=Delete view`, `[data-testid="x"]` or `#id`. Do the setup now too: data locale, journey switch, sidebar filter.
2. **Write the flow.** Create the folders with Bash: `mkdir -p ~/.runit/runs/<run-id>-<journey-slug> ~/.runit/tickets/<KEY>` (the first holds the flow, the second everything that gets published, see SKILL.md, Where files go). Compose the flow with Bash: `node scripts/compose-flow.mjs --cassette <name> --out ~/.runit/runs/<run-id>-<journey-slug>/flow.js` (leave out `--cassette` only when no cassette applies: a flow without one has no identity, locale or client ops). It prints the op names and the cassette's own notes on their arguments. Do not read the whole file: its first 57 lines list the generic ops and hold SETTINGS and STEPS (`head -57`). Edit only `SETTINGS.baseUrl` (environment URL up to the project key) and `STEPS`:
   - setup steps first (the cassette's identity, locale and navigation ops, and `goto`), then `{ op: 'record' }`;
   - then for each AC: `{ op: 'chapter', title: 'A1 <short name>', description: '<journey>, <scope>' }`, the actions (`click`, `fill`, `press` or the cassette's ops), and one `verify` per expected result, with a `label` that starts with the AC id (for example `{ op: 'verify', target: 'role=button[name="Delete"]', state: 'disabled', label: 'A2 Delete is disabled' }`);
   - give every step you will report in `run.json` a unique `id` (for example `{ op: 'verify', id: 'ac2-delete-disabled', ... }`). The result echoes it, so the time can be copied by id (step 6) and a merged or reordered step never takes another step's time.
3. **Rehearse.** Keep `clip: null`. Call `browser_run_code_unsafe` with `filename` = the absolute path of `flow.js`. If `errors` is not empty, fix that step and call it again. Repeat until `errors` is `[]`. A rehearsal records nothing and skips the pauses.
4. **Record.** Set `clip` to the absolute path `~/.runit/tickets/<KEY>/<run-id>.webm` and call the same file again. `<run-id>` is this journey's `runId` exactly as it will be written in its `run.json` (with several journeys it already ends in the journey slug), so a re-run never shares or overwrites an earlier run's clip and runit can tell them apart. Upload the clip under that name. Change no step between the last rehearsal and this call: the helper refuses to record a step that has not passed a rehearsal on this tab. The flow runs twice, so it must start from the same state both times: begin with a `goto`, and undo in the flow anything it saves (a cassette op that saves something must undo it).
5. **Do what `next` says.**
   - "Clip recorded": run `node scripts/check-clip.mjs <clip>`. It prints the size and length and the path of one frame; read that PNG. The page text must be readable. To look at a particular moment (for example a check's `at`), add `--at <seconds>`. If the text is not readable, or the script prints FAIL, tell the runner and stop. Do not call ffmpeg yourself: the Playwright builds differ and an older one cannot decode VP9, while the script tries every build, newest first.
   - "NOT usable": delete that clip with Bash, fix the step, rehearse again, then record again under the same name (`<run-id>.webm`). A journey has one clip per run. A clip that stopped on an error is never evidence and is never published.
6. **Copy the times, by id.** While recording, every result has `at` (mm:ss from the clip start) and the `id` of its step. In `run.json` put that `id` in the step's (or question's) `flowStep`, save the flow's returned JSON to a file, and run `node scripts/apply-flow-times.mjs <run.json> <result.json>`. It sets `videoTimestamp` on every step with a `flowStep` and refuses (writing nothing) if an id has no timed result. Do not copy times by hand. A journey has one clip per run: a recording to redo after a clip is deleted is made again under the same name, and anything you want to keep as separate evidence is a new run with its own run id.

The helper already does these, do not add them yourself: it starts and stops the recording inside the one call, so model think time never ends up in the clip; it records at the browser's real frame size (the 1440x900 viewport set in `.mcp.json`), so the text is sharp and there is no grey bar; it holds 2.5 s (`graceMs`) on every `verify` and every check op the cassette names, with the checked element outlined and a caption; it stops at the first error. The fixed waits inside a cassette's ops are real app latency and stay. One flow call also costs far fewer tokens than one call per step.

## Cassette
The cassette for this environment was settled before planning (SKILL.md, Cassette). Read its `cassette.md` before the coverage matrix, use its name for `compose-flow --cassette`, and record it in `env.cassette`. Without one the flow has only the generic operations.

## Status per AC
- **PASS**: every assertion passed and there is at least one.
- **FAIL**: an assertion failed. Include the failing step with its screenshot.
- **BLOCKED**: could not reach the state (login redirect, missing data, crash). Include the step and screenshot.
- **UNVERIFIABLE**: ambiguous or not browser-testable. State why.
- **NOT_RUN**: a check you did not run: a `proposed` AC the runner has not confirmed, an AC that does not apply to this journey (say "not applicable" and why) or one that could not be run. The reason goes in the report.
Retry a failed step once and record both attempts as separate steps.

## Observations (questions)
Raise a question when you see behavior no AC covers. Triggers in this prototype:
1. Console or network errors.
2. Unexpected UI, copy or state.

Dedupe: one question per distinct console error or element. Each question: `{ id, severity, text, relatedAc, screenshot, videoTimestamp, proposedAc }`.
Severity: `blocker` (the flow cannot be completed), `likely-bug`, `question`, `FYI`.

## Finish
Write `run.json` to `~/.runit/tickets/<KEY>/<run-id>-run.json`, next to the clip and the few error screenshots, with `video.path` and `screenshot` as bare file names. The clips are the main artifact: each one must have passed the frame check in Recording, step 5.
