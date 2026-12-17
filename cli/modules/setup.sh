#!/bin/bash
#@module Prepare this machine and record where evidence is stored and the ticketing platform
# Everything after the command name belongs to lib/cli/commands/setup.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" setup "$@"
