#!/bin/bash
#@module Show or change the settings: storage, tickets, the background agent's model and budgets
# Everything after the command name belongs to lib/cli/commands/settings.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" settings "$@"
