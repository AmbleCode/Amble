#!/usr/bin/env bash
# Modified by Amble Contributors. See app/MODIFICATIONS.md.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$SCRIPT_DIR/../node_modules/.bin:$PATH"

source "$SCRIPT_DIR/dev-home.sh"

export AMBLE_LISTEN="${AMBLE_LISTEN:-127.0.0.1:6768}"
configure_dev_amble_home

if [ -z "${AMBLE_LOCAL_MODELS_DIR}" ]; then
  export AMBLE_LOCAL_MODELS_DIR="$HOME/.amble/models/local-speech"
  mkdir -p "$AMBLE_LOCAL_MODELS_DIR"
fi

echo "══════════════════════════════════════════════════════"
echo "  Amble Dev Daemon"
echo "══════════════════════════════════════════════════════"
echo "  Home:    ${AMBLE_HOME}"
echo "  Models:  ${AMBLE_LOCAL_MODELS_DIR}"
echo "  Listen:  ${AMBLE_LISTEN}"
echo "══════════════════════════════════════════════════════"

export AMBLE_CORS_ORIGINS="${AMBLE_CORS_ORIGINS:-*}"
export AMBLE_NODE_INSPECT="${AMBLE_NODE_INSPECT:---inspect=0}"

if [ "${AMBLE_SKIP_DEV_SERVER_BUILD:-0}" = "1" ]; then
  exec npm run dev:server:watch
fi

exec sh -c 'npm run build:server-deps && npm run dev:server:watch'
