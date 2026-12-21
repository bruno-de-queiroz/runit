#!/bin/bash
# bash completion for runit: source this file. The runit on your PATH answers `shortlist`.
_runit() {
  local cur opts
  cur="${COMP_WORDS[COMP_CWORD]}"
  opts=$("$(command -v runit)" shortlist "${COMP_WORDS[@]:1:COMP_CWORD-1}" 2>/dev/null)
  COMPREPLY=($(compgen -W "${opts}" -- "${cur}"))
}
complete -F _runit runit
