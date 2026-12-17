#!/bin/bash
#@module Delete a ticket's local files (lists, then asks; --yes skips the question)
# Everything after the command name belongs to lib/cli/commands/delete.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" delete "$@"
