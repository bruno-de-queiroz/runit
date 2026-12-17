---
description: Show or change the runit settings (storage, tickets, the background agent's model and budgets)
---

1. Run `node "${CLAUDE_PLUGIN_ROOT}/lib/cli/main.mjs" settings` with the shell tool and show the user what it printed, in a short table.
2. If the user wants a change, run the same command with the option for it, for example `settings --model sonnet`, `settings --fetch-budget 2` or `settings --storage '<https link>' --storage-tool 'cli:<command>'`. Run `settings --help` for the list. Only names, links, a model name and dollar amounts are ever recorded: never ask for or write a password or token.
3. The dashboard has the same settings at `/settings`. Allowed hosts are changed with `/runit:setup`.
