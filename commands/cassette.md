---
description: List cassettes, match one to an environment, validate them, or export one to share
argument-hint: "list | match --env <url> [--cassette <name>] | validate [<name>] [--for-share] | export <name> --to <folder> [--force]"
---
Run `node "${CLAUDE_PLUGIN_ROOT}/lib/cli/main.mjs" cassette $ARGUMENTS` with the shell tool (quote any URL or folder) and report what it printed.

- `match` picks by the environment's host only. On a tie (including cassettes from different places) or no match, ask the user; do not choose for them. If it says the host must never be tested, stop and tell the user.
- `validate --for-share` also checks nothing private (emails, tokens, ids, ticket keys) is in the cassette. Fix what it lists before exporting.
- `export` copies the cassette into a folder, typically a clone of the shared repo. It never commits or pushes: that is the user's own `git`.
