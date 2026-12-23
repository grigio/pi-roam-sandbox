#!/bin/sh
# Entrypoint for the Podman sandbox.
# Starts as root only to install packages, then runs Pi Roam as uid/gid 1000.
# userns_mode: keep-id maps uid 1000 to the host user, so bind-mounted files
# under data/container stay owned by the host user.
set -eu

app_uid=1000
app_gid=1000
home_dir=${HOME:-/home/pi}
HOME=$home_dir
export HOME
# Donsetch and the Pi Roam terminal use these directly. Chromium and fonts
# support web_screenshot; ca-certificates, libgcc-s1 and libstdc++6 cover
# TLS and the bundled native donsetch, Bladebro and ONNX runtime libraries.
packages="ca-certificates chromium curl fonts-liberation gzip jq libatomic1 libgcc-s1 libstdc++6 procps tar"
deps_marker=/var/lib/pi-roam-packages

as_app() {
  setpriv --reuid="$app_uid" --regid="$app_gid" --clear-groups \
    --inh-caps=-all --ambient-caps=-all "$@"
}

run_as_app() {
  exec setpriv --reuid="$app_uid" --regid="$app_gid" --clear-groups \
    --inh-caps=-all --ambient-caps=-all "$@"
}

install_deps() {
  if [ -f "$deps_marker" ] && [ "$(cat "$deps_marker")" = "$packages" ]; then
    return 0
  fi
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  # The package list is intentionally word-split.
  # shellcheck disable=SC2086
  apt-get install -y -qq --no-install-recommends $packages
  rm -rf /var/lib/apt/lists/*
  printf '%s\n' "$packages" > "$deps_marker"
}

# Install packages even for `run ... pi-roam server`; those containers never
# execute the install branch below.
install_deps
# Package setup can leave the bind-mounted /tmp owned by container root;
# restore the app user (the host user under keep-id).
chown "$app_uid:$app_gid" /tmp 2>/dev/null || true

# donsetch lives in the persistent container home, installed as the app user
# so bind-mounted files stay owned by the host user.
mkdir -p "$home_dir"
chown "$app_uid:$app_gid" "$home_dir" 2>/dev/null || true
as_app sh /opt/pi-scripts/install-donsetch.sh

case "${1:-install}" in
  install)
    run_as_app sh -eu -c '
      PI_CONFIG_SRC=/opt/pi-scripts sh /opt/pi-scripts/render-config.sh "$HOME/.config/pi/server/default"
      curl -fsSL https://pi.dev/roam/install.sh -o /tmp/pi-roam-install.sh
      exec sh /tmp/pi-roam-install.sh ${INSTALL_ARGS-}
    '
    ;;
  *)
    run_as_app "$@"
    ;;
esac
