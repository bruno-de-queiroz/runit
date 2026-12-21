# The repository's e2e setup

## Find it

Look in the repository root and its tooling files, in this order. In a repository with several packages (a monorepo), look in each package that holds the application under test, not only the root. Stop at the first hit that is an e2e setup for the browser (a folder named `integration` often holds backend tests: read it before trusting it):

1. Config files: `playwright.config.*`, `cypress.config.*`, `wdio.conf.*`, `nightwatch.conf.*`, `testcafe` settings, `codecept.conf.*`.
2. Scripts and dependencies in `package.json` (`e2e`, `test:e2e`, `playwright`, `cypress`, `@wdio/*`), `pyproject.toml` or `requirements*.txt` (`pytest-playwright`, `selenium`), `pom.xml` or `build.gradle*` (Selenium, Playwright for Java), `Gemfile` (Capybara).
3. Folders named `e2e`, `end-to-end`, `integration`, `acceptance`, `tests/e2e`, `cypress`.
4. The repository's continuous-integration configuration: the command a job runs for e2e is the command to use.

When found, read the config and two or three existing specs, then note:

- the run command and how to run one file;
- where specs live and how they are named;
- the base URL setting (config value or environment variable) and whether a dev server is started by the config;
- how login is handled (a fixture, a setup project, a saved login file, a helper) and reuse it;
- the locator style (roles and labels, test ids, page objects) and any shared helpers;
- the formatter and linter.

Say what you found in two or three lines, then write the tests to match. If an e2e setup exists but is broken (missing browsers, stale lockfile), say so and fix only what is needed to run the new tests.

## Wire it

Only when step 1 to 4 found nothing.

JavaScript or TypeScript repository (a `package.json`):

1. Use Playwright Test, because the runs were recorded with Playwright locators. Add `@playwright/test` as a development dependency with the repository's own package manager (the lockfile tells which). Do not add anything else.
2. Add `playwright.config.ts` (or `.js` when the repository has no TypeScript) with: the tests folder `e2e/`, the base URL read from an environment variable (default empty, so a missing value fails loudly instead of testing the wrong host), `use.trace: "retain-on-failure"`, screenshots on failure, and a login set per role: one saved-login file per role, its path read from its own environment variable and applied in that role's describe block (`test.use({ storageState })`), only for the roles the runs needed. Start a dev server from the config only when the repository has an obvious start script; otherwise leave the app's address to the base URL.
3. Add one script, `test:e2e`, running Playwright Test.
4. Add the report and result folders and the saved-login file to the ignore file.
5. Ask before installing: the dependency (network, install scripts, lockfile change) and the browsers (`npx playwright install`, once per machine, hundreds of megabytes) each need the user's yes.
6. Leave CI alone unless asked. Offer the one job that would run `test:e2e`.

Another language: use that language's Playwright binding when the repository's test runner has one (pytest, JUnit, the .NET test runner); otherwise ask which framework to use. Keep the same shape: tests folder, base URL from the environment, one run command.

## Remember it

The next run should not rediscover this. Write what you found as short one-line items for the cassette's section "End-to-end tests" (facts.json field `e2e`, each item at most 240 characters, plain text with no angle brackets (write a placeholder as FILE, not as a bracketed word), no credentials, no secrets, no ids):

- the repository, as its address without a login in it, or its folder name when it has none;
- the framework and the folder where specs live;
- the command that runs one file;
- the environment variable that sets the base URL, and the ones that point to saved logins, by role;
- how login is handled (fixture, setup project, helper) and where it lives;
- the locator style and the helper or page-object folder;
- the formatter and linter commands, when there are any.

Where it goes depends on the cassette that `cassette match` named, and on its origin as `cassette list` prints it:

- Origin `user`, and its folder holds `facts.json`: show the proposed lines to the user, grouped as they will be written, and write only the ones they approve (the cassette is given to future runs as knowledge, so a line you wrote from repository text must not go in unseen). Set the `e2e` list in `facts.json` with your file-writing tool, keeping every other field as it is, then run `node "${CLAUDE_PLUGIN_ROOT}/lib/cli/main.mjs" record render <name> --version <x.y.z>` with a version higher than the one in `cassette.json`. Skip the bump when no line changed.
- Any other origin (a source, the plugin, a shared folder): do not edit it, even if it holds `facts.json`. Print the lines under a heading "End-to-end tests" and tell the user to add them to their cassette.
- No cassette applies: print the lines and offer `/runit:record` (the lines go into its `e2e` field).
- Lines that were already right stay as they are; replace only the ones you corrected. Several repositories for one client: start each line with the repository's name.
