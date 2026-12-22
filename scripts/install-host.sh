#!/bin/sh
# Install or upgrade Pi Roam into ./data/host/home, never into the real home.
# With no arguments, runs the installer with --yes --no-enroll.
set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)
PI_ROAM_ROOT=$root
export PI_ROAM_ROOT

. "$root/scripts/data-env.sh"

mkdir -p "$HOME" "$TMPDIR" "$XDG_RUNTIME_DIR"
chmod 700 "$HOME" "$TMPDIR" "$XDG_RUNTIME_DIR"

if [ "$#" -eq 0 ]; then
  set -- --yes --no-enroll
fi

installer=$TMPDIR/pi-roam-install.sh
curl -fsSL https://pi.dev/roam/install.sh -o "$installer"
trap 'rm -f "$installer"' EXIT HUP INT TERM
sh "$installer" "$@"
