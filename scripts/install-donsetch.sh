#!/bin/sh
# Install the pinned donsetch build into the persistent container home.
# The entrypoint runs this as uid/gid 1000, so everything it creates stays
# owned by the host user under ./data/container/home. Re-runs are no-ops once
# the version marker and current symlink are in place.
set -eu

version=5.7.17
archive_url="https://github.com/dondai44423/donsetch/releases/download/v${version}/donsetch-linux-x64.tar.gz"
archive_sha256=4bb363c6c10dcedf9d9a0006879d7c097d88d6f817d5449150b7bb2672052c05
bladebro_sha256=f01a4f9b987f53b8c4a92e129fadd626b01bc1b16edb79d324f0a1ba83ba9a6a
donsetch_sha256=bcb5283cdcb426b9cce77dfa2fa259124584285957cfe5d0e7ea3124bb55cefc
onnx_sha256=ffc84d48e845cf0b562ba4ea5ca32aaafc0d4069019fef4f63095b307d0270ad

home_dir=${HOME:-}
if [ -z "$home_dir" ]; then
  printf 'install-donsetch: HOME is not set\n' >&2
  exit 1
fi

arch=$(uname -m)
if [ "$arch" != x86_64 ]; then
  printf 'install-donsetch: unsupported architecture %s (only x86_64 is pinned)\n' "$arch" >&2
  exit 1
fi

install_root=$home_dir/.local/share/pi-roam/donsetch
version_dir=$install_root/v$version
marker=$version_dir/.installed
current=$install_root/current

if [ -f "$marker" ] \
  && [ "$(cat "$marker" 2>/dev/null || true)" = "$version" ] \
  && [ -x "$version_dir/donsetch" ] \
  && [ -x "$version_dir/bladebro" ] \
  && [ -f "$version_dir/libonnxruntime.so" ]; then
  if [ -L "$current" ] && [ "$(readlink "$current" 2>/dev/null || true)" = "v$version" ]; then
    exit 0
  fi
  rm -f "$current"
  ln -s "v$version" "$current"
  exit 0
fi

for tool in curl sha256sum tar; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'install-donsetch: %s is required\n' "$tool" >&2
    exit 1
  fi
done

mkdir -p "$install_root"
work=$(mktemp -d "${TMPDIR:-/tmp}/donsetch-install.XXXXXX")
stage=
cleanup() {
  rm -rf "$work"
  if [ -n "$stage" ]; then
    rm -rf "$stage"
  fi
}
trap cleanup EXIT HUP INT TERM

archive=$work/donsetch-linux-x64.tar.gz
curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 15 -o "$archive" "$archive_url"

verify_file() {
  file=$1
  expected=$2
  if ! printf '%s  %s\n' "$expected" "$file" | sha256sum -c - >/dev/null 2>&1; then
    printf 'install-donsetch: checksum mismatch for %s\n' "$file" >&2
    exit 1
  fi
}
verify_file "$archive" "$archive_sha256"

stage=$install_root/.install.$$
rm -rf "$stage"
mkdir -p "$stage"
tar -xzf "$archive" -C "$stage"

for name in bladebro donsetch libonnxruntime.so; do
  if [ ! -f "$stage/$name" ]; then
    printf 'install-donsetch: archive is missing %s\n' "$name" >&2
    exit 1
  fi
done
verify_file "$stage/bladebro" "$bladebro_sha256"
verify_file "$stage/donsetch" "$donsetch_sha256"
verify_file "$stage/libonnxruntime.so" "$onnx_sha256"

chmod 755 "$stage/bladebro" "$stage/donsetch"
chmod 644 "$stage/libonnxruntime.so"
printf '%s\n' "$version" > "$stage/.installed"
chmod 644 "$stage/.installed"

rm -rf "$version_dir"
mv "$stage" "$version_dir"
stage=
rm -f "$current"
ln -s "v$version" "$current"
