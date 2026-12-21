# Summary template

The summary of every run (the text that becomes the ticket comment when the runner asks to post it) uses this layout exactly: same headings, same order, nothing added, nothing dropped. Fill the placeholders from `run.json`. Never abbreviate it when showing the summary to the runner: show the full text.

## Template

```
## UAT Agent Summary
- Date: $dateTime
- Run ID: <run-id>
- Environment: <url>
- Project: <project>
- Evidence: <remote-folder-link>
- Teams: 
    - <team-1>
    - <team-2>
    ...

### Acceptance Criterias

- <A1>: <definition>
- <A2>: <definition>
...

### Validations

| AC | <team-1> | <team-2> | ... | 
----------------------------------
| <A1> | <✅, ❌ ,🚫, ❓, ⚪> | <✅, ❌ ,🚫, ❓, ⚪> | ... |
| <A2> | <✅, ❌ ,🚫, ❓, ⚪> | <✅, ❌ ,🚫, ❓, ⚪> | ... |
...

#### Recordings
- [<team-1>](<recording-link-1>)
...

Every AC is written with its id, the journey prefix included (A1, A2, B1, ...), everywhere it appears: the criteria list, the table, Blockers, Bugs and Questions. A criterion is never listed by its text alone, and with several teams each id appears once.

(Blockers, Bugs and Questions: include a block only when it has entries; omit its heading otherwise.)

#### Blockers
- <A$n>
    - <team-$n or $allTeams>: 
        - <screenshot>
        - <error logs>
...

#### Bugs
- <A$n>
    - <team-$n or $allTeams>: 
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
- **Run ID**: the `runId` from `run.json` (for several teams, the base id without the team suffix). It is how a later run finds this comment.
- **Environment**: the environment URL, or its PR preview name when the runner prefers not to publish the URL (confirm with the runner, since a preview may be gone later).
- **Evidence**: the link to the run's remote folder (always named `<KEY>`), which holds the recordings, `run.json` and the report. If nothing could be uploaded (or storage is local), write where the files are on the runner's machine instead of a link.
- **Teams**: one nested bullet per team, in the order tested, with its journey and the journey's name when the run has one: `<team> (journey C: <journey name>)`.
- **Acceptance Criterias**: one bullet per AC that is not `proposed` (`ticket` or `approved`), containing only the AC text from `run.json`. No scope, notes or caveats in the bullet. Do not list `proposed` ACs.
- **Validations**: one row per AC, one column per team. Each cell holds only the status emoji: ✅ PASS, ❌ FAIL, 🚫 BLOCKED, ❓ UNVERIFIABLE, ⚪ NOT_RUN. No text in the cells. The scope of each PASS and the reason for each ❓, 🚫 or ⚪ go in the report, per AC and team.
- **Recordings**: one bullet per team with a markdown link to its clip, `[<team>](<link>)`. If a clip could not be uploaded, say where it is instead of linking.
- **Blockers** and **Bugs**: only the ACs that have them. Under each AC, one entry per team, or `$allTeams` when all teams show it, with the error screenshot link and the error logs. If there are none, omit the whole block, heading included.
- **Questions**: Q1, Q2, ... every open question from `run.json`, each with its related AC in parentheses. Mark an FYI as such. A question the runner has answered is not listed. If there are none, omit the whole block, heading included.
- **Every team has a run.** Each team journey must have its applicable ACs executed and recorded in `run.json`. ⚪ is only for an AC that does not apply to that team or could not be run, and its reason is in the report. A team with no executed AC is not ready to publish.
- **Footer** (after the lone `####`): one line with the elapsed time, the tokens used and the model. Take the numbers from `node scripts/effort.mjs` (measured, never estimated). When the session wall-clock includes time spent waiting for the runner, give the time to finish the browser tests and the wall-clock total separately. State the tokens as input and output. Name the model that ran the session. Say if posting is not included.

The older `[UAT:<run-id>]` first line and "Written by the UAT agent on behalf of <runner>" line are not part of the template; the `Run ID:` bullet replaces the tag. Earlier comments may still carry the old tag.
