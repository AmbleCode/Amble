#!/usr/bin/env bash
# Modified by Amble Contributors. See app/MODIFICATIONS.md.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT_DIR="$(cd "$DESKTOP_DIR/../.." && pwd)"

source "$ROOT_DIR/scripts/dev-home.sh"

export PATH="$ROOT_DIR/node_modules/.bin:$PATH"
export AMBLE_LISTEN="${AMBLE_LISTEN:-127.0.0.1:6768}"
configure_dev_amble_home

DEV_ROOT="${AMBLE_DEV_ROOT:-${AMBLE_DEV_ROOT:-$(default_dev_amble_root)}}"
export AMBLE_DEV_ROOT="$DEV_ROOT"
export AMBLE_DEV_RUNTIME_FALLBACK_ROOT="$DEV_ROOT"
DEV_RUNTIME="$(node "$SCRIPT_DIR/dev-runtime.mjs")"
export AMBLE_ELECTRON_FLAGS="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).electronFlags)' "$DEV_RUNTIME")"
export AMBLE_ELECTRON_USER_DATA_DIR="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).userDataDir)' "$DEV_RUNTIME")"
unset AMBLE_DEV_RUNTIME_FALLBACK_ROOT
mkdir -p "$AMBLE_ELECTRON_USER_DATA_DIR"

if [ -z "${EXPO_PORT:-}" ]; then
  EXPO_PORT=$(NO_COLOR=1 FORCE_COLOR=0 "$ROOT_DIR/node_modules/.bin/get-port" 8082 8083 8084 8085 8086 8087 8088 8089)
fi
export EXPO_PORT
export EXPO_DEV_URL="http://localhost:${EXPO_PORT}"

DAEMON_ENDPOINT="$(resolve_dev_daemon_endpoint)"
export AMBLE_DAEMON_ENDPOINT="$DAEMON_ENDPOINT"

export AMBLE_CORS_ORIGINS="${AMBLE_CORS_ORIGINS:-*}"

npm --prefix "$DESKTOP_DIR" run build:main
node "$SCRIPT_DIR/build-marketplace-config.cjs" --from-root-env

echo "══════════════════════════════════════════════════════"
echo "  Amble Desktop Dev"
echo "══════════════════════════════════════════════════════"
echo "  Metro:      ${EXPO_DEV_URL}"
echo "  Daemon:     ${AMBLE_LISTEN}"
echo "  Home:       ${AMBLE_HOME}"
echo "  userData:   ${AMBLE_ELECTRON_USER_DATA_DIR}"
echo "══════════════════════════════════════════════════════"

exec node "$SCRIPT_DIR/dev-runner.mjs"
