#!/usr/bin/env bash
# Start the packaged client on a virtual display, keep it up for a minute and take a screenshot.
# A pass shows that it starts and stays running. It says nothing about speed: rendering is in software.
set -euo pipefail
out="$(cd "$1" && pwd)"
work="$(mktemp -d)"
tar -xzf "$out/amble-experimental-linux-x64.tar.gz" -C "$work"
export ZED_ALLOW_EMULATED_GPU=1
xvfb-run -a -s '-screen 0 1600x1000x24' bash -c '
  "$1/amble-experimental-linux-x64/amble-experimental" >"$2/client.log" 2>&1 &
  client=$!
  sleep 60
  import -window root "$2/window.png"
  if ! kill -0 "$client" 2>/dev/null; then
    cat "$2/client.log"
    echo "The client exited within a minute." >&2
    exit 1
  fi
  kill "$client"
' bash "$work" "$out"
cat "$out/client.log"
