#!/bin/bash
#@module Check this machine and the settings, and say how to fix what is wrong
# Everything after the command name belongs to lib/cli/commands/doctor.mjs, which also prints its own --help.
[[ "$1" == shortlist ]] && exit 0
exec node "$(cd "$(dirname "$0")" && pwd)/../../lib/cli/main.mjs" doctor "$@"
