#!/bin/bash
#@module Start a new cassette for a client, or render it from its facts
# Everything after the command name belongs to lib/cli/commands/record.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" record "$@"
