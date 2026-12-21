# Summary template

The summary of every run (the text that becomes the ticket comment when the runner asks to post it) uses this layout exactly: same headings, same order, nothing added, nothing dropped. Fill the placeholders from `run.json`. Never abbreviate it when showing the summary to the runner: show the full text.

## Template

```
## runit Summary
- Date: $dateTime
- Run ID: <run-id>
- Environment: <url>
- <Label>: <value>   (one line for each parameter the cassette asked for, in its order; none when it asked for nothing)
- Evidence: <remote-folder-link>
- Journeys: 
    - <journey-1>
    - <journey-2>
    ...

### Acceptance Criterias

- <A1>: <definition>
- <A2>: <definition>
...

### Validations

| AC | <journey-1> | <journey-2> | ... | 
----------------------------------
| <A1> | <✅, ❌ ,🚫, ❓, ⚪> | <✅, ❌ ,🚫, ❓, ⚪> | ... |
| <A2> | <✅, ❌ ,🚫, ❓, ⚪> | <✅, ❌ ,🚫, ❓, ⚪> | ... |
...

#### Recordings
- [<journey-1>](<recording-link-1>)
...

Every AC is written with its id, the journey prefix included (A1, A2, B1, ...), everywhere it appears: the criteria list, the table, Blockers, Bugs and Questions. A criterion is never listed by its text alone, and with several journeys each id appears once.

(Blockers, Bugs and Questions: include a block only when it has entries; omit its heading otherwise.)

#### Blockers
- <A$n>
    - <journey-$n or $allJourneys>: 
        - <screenshot>
        - <error logs>
...

#### Bugs
- <A$n>
    - <journey-$n or $allJourneys>: 
        - <screenshot>
        - <error logs>
...

#### Questions
- Q1: 
- Q2:
...


####
This run took $ellapsedTime and has used $tokensUsed tokens with the model $modelUsed
```

## Filling it

- **Date**: the start of the recording, as `YYYY-MM-DD HH:MM UTC`.
- **Run ID**: the `runId` from `run.json` (for several journeys, the base id without the journey suffix). It is how a later run finds this comment.
- **Environment**: the environment URL, or its PR preview name when the runner prefers not to publish the URL (confirm with the runner, since a preview may be gone later).
- **Evidence**: the link to the run's remote folder (always named `<KEY>`), which holds the recordings, `run.json` and the report. If nothing could be uploaded (or storage is local), write where the files are on the runner's machine instead of a link.
- **Journeys**: one nested bullet per journey, in the order tested, named as the runner named it: `<journey name> (journey C)`.
- **Acceptance Criterias**: one bullet per AC that is not `proposed` (`ticket` or `approved`), containing only the AC text from `run.json`. No scope, notes or caveats in the bullet. Do not list `proposed` ACs.
- **Validations**: one row per AC, one column per journey. Each cell holds only the status emoji: ✅ PASS, ❌ FAIL, 🚫 BLOCKED, ❓ UNVERIFIABLE, ⚪ NOT_RUN. No text in the cells. The scope of each PASS and the reason for each ❓, 🚫 or ⚪ go in the report, per AC and journey.
- **Recordings**: one bullet per journey with a markdown link to its clip, `[<journey>](<link>)`. If a clip could not be uploaded, say where it is instead of linking.
- **Blockers** and **Bugs**: only the ACs that have them. Under each AC, one entry per journey, or `$allJourneys` when all journeys show it, with the error screenshot link and the error logs. If there are none, omit the whole block, heading included.
- **Questions**: Q1, Q2, ... every open question from `run.json`, each with its related AC in parentheses. Mark an FYI as such. A question the runner has answered is not listed. If there are none, omit the whole block, heading included.
- **Every journey has a run.** Each journey must have its applicable ACs executed and recorded in `run.json`. ⚪ is only for an AC that does not apply to that journey or could not be run, and its reason is in the report. A journey with no executed AC is not ready to publish.
- **Footer** (after the lone `####`): one line with the elapsed time, the tokens used and the model. Take the numbers from `node scripts/effort.mjs` (measured, never estimated). When the session wall-clock includes time spent waiting for the runner, give the time to finish the browser tests and the wall-clock total separately. State the tokens as input and output. Name the model that ran the session. Say if posting is not included.

The older `[runit:<run-id>]` first line and "Written by the runit agent on behalf of <runner>" line are not part of the template; the `Run ID:` bullet replaces the tag. Earlier comments may still carry the old tag.
