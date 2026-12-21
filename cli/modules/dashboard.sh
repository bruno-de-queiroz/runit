#!/bin/bash
#@module Start the dashboard and open it in the browser (at a ticket, with a key)
# Everything after the command name belongs to lib/cli/commands/dashboard.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" dashboard "$@"
