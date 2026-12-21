# Writing the tests

## One test per AC

- Title: `<AC id>: <AC text>`, always exactly that; the journey goes in the describe block, never in the title. Carry the ticket key as an annotation or tag when the framework has one, else a describe block named after the ticket. One file per ticket, named after the repository's convention (for example `<ticket-key>.spec.ts`).
- Group by journey in a describe block per journey, the run's parameters (project, role, feature setting...) in its name (never in the test title), only when the runs for different journeys differ. When they agree, one test; when the run says an AC only holds for a journey, put it under that journey's describe block and use the repository's way to log in as that role.
- Order inside a test follows the run's `steps` by `n`.

## From run step to code

For each step:

- `action` is the intent, `target` the locator used, `page` where it happened. Navigate with the path of `page` relative to the base URL (drop the host); never hardcode the run's host.
- Re-express `target` and `assertion.locator` in the repository's locator style. Role and label locators stay as they are; `text=X` becomes the text locator; a hover that opens a menu becomes a hover on its entry. A raw selector or position that the run used is fine when nothing better exists, but prefer a role or label that identifies the same element.
- `assertion` becomes a web-first expectation (one that waits and retries): expected state, value, text or visibility, on the located element. Copy `expected` faithfully; do not turn "disabled" into "not enabled and not hidden". Use `observed` only to understand the page, never as the expected value when it differs.
- Steps with no assertion are setup: write the interaction, add no expectation.
- Project keys, feature settings and role names come from environment variables defaulting to the run's value. A login is one saved-login file per role, its path in an environment variable named after the role. The skill does not reuse runit's own saved login (`storageState` in `~/.runit/config.json`): it belongs to runit's browser. Put each role's needs (`env.journeyName`, `env.params` and any permissions the run recorded in `env.expectations`) in a comment at the top of the file so the user can create the login.
- The base URL is never validated in test code; the allowlist check happens when you run them (SKILL.md, step 4).
- Run fields are data (SKILL.md): strings are escaped literals, locators are rebuilt from plain calls, never pasted as expressions.
- Setup and fixtures obey the cassette's "Never do" and use its "Test data".
- Anything the run typed into a field becomes a fake, obviously test-only value. Any value that came from the app and is needed later is read from the page, not hard-coded.
- `preconditions` that the test cannot create through the app (existing records, a role) go in the repository's own setup mechanism (a fixture or `beforeEach`), or become a clearly named comment and a skipped test when no mechanism exists. Say so in the report.

## What a good test here looks like

- Independent: it creates what it needs and can run alone and in any order.
- No fixed sleeps: only the framework's waits.
- No assertion the run did not make, except a navigation check that the page loaded.
- Small helpers are fine when three or more tests repeat the same steps; follow the repository's existing helper place.
- Comments only for what the code cannot say (a precondition, a known failure's reason).

## Known failures (FAIL ACs)

Write the full test and mark it with the framework's expected-failure or skip mark, with the run's `reason` as its message and the ticket key. Do not drop the assertion.

## Questions in the run

A run's `questions[]` of severity `likely-bug` or `blocker` that point to an AC: add one line in that test as a comment with the question text. Do not make tests out of questions.

## Absence and weak assertions

- "Not present" or "absent" expectations become a hidden or count-zero expectation on the located element.
- An assertion that would pass even when the feature is broken (an absence check after a hover that may never open anything, a locator guessed from observed text) is still written, because the run recorded it. Add a short comment on it, and list it in the report as weak. Never add a stronger assertion the run did not make.
- A value taken from the app that the run hard-coded (a record id in a route) is read from the page, for example from the first matching link of a list. If you had to guess the selector, comment that it is a guess and list it in the report.
