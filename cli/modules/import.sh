#!/bin/bash
#@module Import a ticket's runs from a folder or link
# Everything after the command name belongs to lib/cli/commands/import.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" import "$@"
