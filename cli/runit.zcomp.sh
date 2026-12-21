# zsh completion for runit: source this file after compinit. The runit on your PATH answers `shortlist`.
_runit() {
  local opts
  opts=$("$(command -v runit)" shortlist "${(@)words[2,$((CURRENT-1))]}" 2>/dev/null)
  [[ -n "$opts" ]] && compadd -- ${=opts}
}
compdef _runit runit
