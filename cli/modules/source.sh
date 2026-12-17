#!/bin/bash
#@module Add, list, update or remove cassette sources
# Everything after the command name belongs to lib/cli/commands/source.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" source "$@"
