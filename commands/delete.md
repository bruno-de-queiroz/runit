---
description: Delete a ticket's local runit files (lists them first, deletes only after you confirm)
argument-hint: "<TICKET-KEY> [--local]"
disable-model-invocation: true
---
Deleting is two steps, and the second needs the user's go-ahead.

1. Run `node "${CLAUDE_PLUGIN_ROOT}/lib/cli/main.mjs" delete $ARGUMENTS` with the shell tool. You have no terminal, so it deletes nothing: it prints the files that would go. Show the user the list as printed.
2. Ask the user whether to delete that list. Only if they say yes in this conversation, run the same command again with `--yes` added. Never add `--yes` on your own.

Without `--local` the whole entry goes (run files, clips, screenshots, summary). With `--local` only the clips and screenshots go. If it refuses because no remote copy is recorded for the files, tell the user; add `--force` only if they say the files are gone for good.

The command also prints where a remote copy of the ticket is held. runit never deletes it. Only if the user asks for the remote copy to go too (ask them, naming it), delete it yourself with the tools you have.
