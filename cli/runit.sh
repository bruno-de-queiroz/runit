#!/bin/bash
# runit in the terminal: a thin oosh front. Every command is lib/cli/main.mjs; these modules only add the command list, help and
# completion for bash and zsh. Put a symlink to this file named `runit` on your PATH (and source runit.comp.sh or runit.zcomp.sh for completion).
_s="$0"
while [ -L "$_s" ]; do _d="$(cd "$(dirname "$_s")" && pwd)"; _s="$(readlink "$_s")"; [[ "$_s" != /* ]] && _s="$_d/$_s"; done
export RUNIT_CLI_DIR="$(cd "$(dirname "$_s")" && pwd)"
export MODULES_DIR="${RUNIT_CLI_DIR}/modules"
unset _s _d

#import oo.sh
. "${RUNIT_CLI_DIR}/oo.sh"

# oo.sh splits and glob-expands what it is given, so commands get the arguments exactly as typed, saved here before it runs.
ARGS=("$@")

MODULES=""
for _f in "${MODULES_DIR}"/*.sh; do
  [[ -f "$_f" ]] && MODULES="${MODULES:+${MODULES} }$(basename "${_f%.sh}")"
done
unset _f

function _shortlist() {
  local all=("$@")
  local module="${all[0]}"
  if [[ -f "${MODULES_DIR}/${module}.sh" ]]; then
    all=("${all[@]:1}")
    "${MODULES_DIR}/${module}.sh" shortlist "${all[@]}"
  else
    _default_shortlist "$@"
    echo "$MODULES"
  fi
}

function _help() {
  printf "\n  ${_DIM}Usage:${_RST} ${_B}runit${_RST} ${_CY}[ ${MODULES} help ]${_RST}\n\n  ${_B}Commands:${_RST}\n"
  for module in $MODULES; do
    local description="" _l
    while IFS= read -r _l; do
      [[ "$_l" == '#@module'* ]] || continue
      description="${_l#\#@module }"
      break
    done < "${MODULES_DIR}/${module}.sh"
    printf "  ${_MG}%-12s${_RST} ${_DIM}%s${_RST}\n" "$module" "$description"
  done
  printf "\n  ${_DIM}runit <command> --help shows a command's options.${_RST}\n\n"
}

function _call() {
  local module="${ARGS[0]}"
  if [[ "$module" =~ ^[a-zA-Z0-9_-]+$ && -f "${MODULES_DIR}/${module}.sh" ]]; then
    exec "${MODULES_DIR}/${module}.sh" "${ARGS[@]:1}"
  else
    _default_call "$@"
  fi
}

main "$0" "$@"
