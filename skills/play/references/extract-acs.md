# Fetch and extract ACs

## Fetch
Read the ticket as `ticket.md` describes (Read the ticket). Note any earlier runit comment (it has a `Run ID:` line under its summary heading) and its replies.

## Extract
ACs in tickets have no consistent format (checklists, Given/When/Then, prose, comments). For each AC found output:

`{ id, text, sourceQuote, origin, confidence, testable, preconditions }`

- `id`: always `<journey letter><number>`: `A1`, `A2`, ... for journey A, `B1`, `B2`, ... for journey B (see "Per user journey"). Number in ticket order within a journey. Never `AC-1`, `AC1`, `A-1`, `a1`: the validator rejects any other form. A single journey is journey A. ACs you propose continue the numbering of their journey with `origin: proposed`.
- `text`: one testable statement in your own words.
- `sourceQuote`: **verbatim** text from the ticket or a comment (or, with no ticket system, from the text the runner gave you). If you cannot quote it, it is not a `ticket` AC.
- `origin`: `ticket` for explicit ACs. `proposed` for anything you infer (never judged). `approved` is reserved for later.
- `confidence`: 0 to 1, how sure you are that the quote is an acceptance criterion and your reading is right. Treat it as a rough signal, not a calibrated probability.
- `testable`: false if it cannot be checked in a browser (mark such ACs UNVERIFIABLE later).
- `preconditions`: login role, data, feature flags needed.

Never invent a `ticket` AC. Do not merge two ACs that could fail separately.

## Per user journey
**Every journey has a letter.** Give each journey its own, in the order the runner listed them: A, B, C, ... (a single journey is journey A). Journeys the runner says are the same one (the same behavior and permissions) share a letter. Do not infer journeys from anything else.
1. Name each journey in the runner's words (for example "A: single Store manager", "B: multiple Store manager", "D: Administrator") and show the letter-to-journey table at the checkpoint, with the confirmed permissions (SKILL.md, Permissions per journey), also recorded in `run.json` under `env.expectations`. Write that name, **short** (two to four words, at most 32 characters, for example `Store manager`), in `env.journeyName` of **every journey run of that journey**, the same words each time: it is the main label of the journey in runit (its tab, the criteria and the summary), the letter is only its prefix. Put the detail in `env.expectations`, not in the name.
2. **AC ids lead with the journey letter: `A1`, `A2`, ... `B1`, ...** One ticket-wide list. An AC that applies to every journey (for example show and hide) is written once per journey, each with its own id (`A3`, `B3`, ...), so each journey has its own evidence.
3. Every journey's `run.json` holds the **whole list** (all journeys, the same ids and texts) and `env.journey`: that journey's letter. The journey runs only the ACs whose id letter is its `env.journey`; the others stay in the file as ⚪ NOT_RUN with the reason "not applicable" (the validator requires NOT_RUN for them). runit shows the run's own journey as an open block, the other journeys folded and not counted.
4. Keep the ticket quote each AC came from in `sourceQuote`. A journey AC with no ticket text behind it is `proposed` (never judged) until the runner approves it.
5. Do not carry a ticket's journey-specific wording (for example "Store-only users") over to a journey it does not describe. Ask the runner which journey it belongs to.

## Mode
- **verification**: at least one `ticket` AC with confidence >= 0.6.
- **exploratory**: otherwise. No PASS or FAIL. Observations become questions.

## Checkpoint
Every run, with no exception (a dry run too, and a ticket the runner has tested before), print the extracted ACs **in the conversation itself**, before any browser step and before anything is recorded. Do not point to a file and do not shorten the list. Then ask for confirmation and wait for the answer.

Print, in this order:
1. **Summary of the ACs**, three or four lines: how many there are; how many come straight from the ticket and how many you propose (`proposed`, never judged unless the runner approves them); how many are untestable or ambiguous and why; for several journeys, how many belong to each journey. Name the environment, the cassette's parameters and the journey(s) the run will use.
2. **The table**: id (with the journey prefix), confidence (0 to 1), text, the ticket quote it comes from, testable, and the journey it belongs to. With several journeys, group the rows by journey and show the letter-to-journey table first.
3. **Questions** you could not settle from the ticket, if any.
4. The question: "Run these N ACs as <journey(s)> on <environment>? Reply yes to start, or tell me what to change."

**The confirmation is its own question, asked after the list is printed.** Never fold it into another question (the testing-project check, a journey choice, an environment question) and never treat an answer to something else as approval of the list: an answer to a different question is not a yes. If you use a question dialog, its text must be complete on its own, because the runner may see only the dialog and not the text before it: the summary lines, then **every AC with its id (the journey prefix included: A1, B2, ...), its confidence score and its full text**, one per line like `A1 (0.9): <text>` (not shortened, not "see above"), grouped by journey when there are several, then the environment, project, locale and journey(s). Its options are "Yes, run these", "No, stop" and a way to correct. This is the first question of a run that needs the runner's attention after the doctor check: no other question (the testing-project check, an environment question, a journey choice) comes before it, because the runner has no context for them yet. Put anything you need settled about the list (for example which ACs another journey's journey covers) in item 3 so it is answered inside this one confirmation, and ask the testing-project check (the cassette's) only after the list is confirmed and before the first browser step; never write "the AC list is approved" until the runner has answered this question.

Only a clear yes starts the run. Anything else is a correction: apply it, print the whole table again with the summary, and ask again. A yes to an older list is not a yes to the new one. If an AC is added, dropped or reworded later, stop, show the change, and get a new yes before recording more. Once confirmed, record the list in the run marker with `--confirmed` (SKILL.md, Run marker).
