typeset -g AMBLE_SHELL_INTEGRATION_DIR="${${(%):-%N}:A:h}"

if [[ -n "${AMBLE_ZSH_ZDOTDIR-}" ]]; then
  export ZDOTDIR="${AMBLE_ZSH_ZDOTDIR}"
else
  unset ZDOTDIR
fi

if [[ -n "${ZDOTDIR-}" ]]; then
  if [[ -f "${ZDOTDIR}/.zshenv" ]]; then
    source "${ZDOTDIR}/.zshenv"
  fi
elif [[ -f "${HOME}/.zshenv" ]]; then
  source "${HOME}/.zshenv"
fi

source "${AMBLE_SHELL_INTEGRATION_DIR}/amble-integration.zsh"
