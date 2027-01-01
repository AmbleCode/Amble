#!/usr/bin/env bash
# Upgrades the published package under the earlier name to a newly built one, in a throwaway
# container or runner. Usage: linux-package-upgrade.sh deb|rpm <old package> <new package>
set -euo pipefail
kind=$1 old=$2 new=$3

mkdir -p "$HOME/.config/Lyre Foundation" "$HOME/.lyre-foundation"
echo session >"$HOME/.config/Lyre Foundation/account-session.enc"
echo keys >"$HOME/.lyre-foundation/daemon-keypair.json"

if [ "$kind" = deb ]; then
  apt-get update -qq
  apt-get install -y -qq "$old" >/dev/null
  test -x /opt/Amble/lyre.bin
  # What the released updater runs.
  dpkg -i "$new" || apt-get install -f -y -qq
  installed() { dpkg-query -W -f='${db:Status-Status}' "$1" 2>/dev/null | grep -qx installed; }
else
  dnf install -y -q "$old" >/dev/null
  test -x /opt/Amble/lyre
  dnf install -y -q "$new" >/dev/null
  installed() { rpm -q "$1" >/dev/null; }
fi

if installed lyre-foundation; then
  echo "The earlier package is still installed" >&2
  exit 1
fi
installed amble-desktop
test -x /opt/Amble/amble-desktop
test -x /usr/bin/amble-desktop
# Autostart entries and scripts name the earlier path.
test "$(readlink -f /opt/Amble/lyre)" = /opt/Amble/amble-desktop
# An update started inside the earlier app restarts this binary.
test "$(readlink -f /opt/Amble/lyre.bin)" = /opt/Amble/amble-desktop.bin
test -x /opt/Amble/lyre.bin
test -f /usr/share/applications/amble-desktop.desktop
# "amble" is the command line tool's name; the desktop package must not take it.
test ! -e /usr/bin/amble
test "$(cat "$HOME/.config/Lyre Foundation/account-session.enc")" = session
test "$(cat "$HOME/.lyre-foundation/daemon-keypair.json")" = keys
echo "Upgrade from the earlier $kind package passed"
