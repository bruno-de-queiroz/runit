---
description: Check that runit is ready on this machine and say how to fix what is not
argument-hint: "[--env <url>] [--fix]"
---
Run `node "${CLAUDE_PLUGIN_ROOT}/lib/cli/main.mjs" doctor $ARGUMENTS` with the shell tool and tell the user the result in plain words: what is ready, then each problem with the one next step from its `fix:` line. Use `--fix` only if the user asked for it: it creates folders and the settings file and installs the video recorder, nothing else.
