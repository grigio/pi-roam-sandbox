# AGENTS.md

`README.md` is the user-facing guide (setup, commands, configuration, file locations, security). This file covers implementation invariants and how to change the repo safely.

## Conventions

- Keep all runtime state under `data/`. Host scripts set `PI_ROAM_ROOT` and source `scripts/data-env.sh` instead of relying on the real `$HOME` or XDG paths. `scripts/data-env.sh` is sourced, not executed.
- Shell entry points are POSIX `sh` with `set -eu` and resolve the repo root through symlinks; avoid bashisms. `scripts/patch-lan-bind.mjs` is Node ESM.
- Treat runtime output under `data/` as disposable, with two intentional exceptions under ignored `data/container/home`: the persistent donsetch install and the independent untracked plugin folder `data/container/home/.config/pi/plugins/donsetch-pi-roam`. Never commit those artifacts. Startup and download behavior belongs in `scripts/` so a reinstall reproduces the donsetch binary and container setup.
- `scripts/pi.json` is copied verbatim as the Pi config on render; edit it in `scripts/`, not in `data/`.

## Invariants

- `scripts/pi-roam` runs `scripts/patch-lan-bind.mjs` on every start. The patcher is idempotent, but matches exact source strings in the installed `@earendil-works/pi-roam` and `@earendil-works/chord` files and fails if a unique match is missing ("unsupported Pi Roam version"). LAN binding and plain-HTTP browser/admission behavior live there; update the matched strings when upgrading Pi Roam.
- `scripts/render-config.sh` is shared by host and container. The container calls it with an explicit target directory and `PI_CONFIG_SRC=/opt/pi-scripts`; it also honors `PI_ENV_FILE` and `PI_ROAM_DATA_DIR`. Keep those interfaces working, keep generated files private (mode 600; they contain the API key), and keep the no-`models.json` fallback when required env values are missing.
- `scripts/compose` must wrap all Podman Compose operations. It isolates HOME, XDG dirs, `XDG_RUNTIME_DIR`, and `TMPDIR` under `data/podman` and generates the project-local Podman `storage.conf`; do not use the user's Podman state directly.
- Host and container are independent installs with separate homes and configs. Changes to one do not apply to the other (the container re-renders config on each run).
- `scripts/container-entrypoint.sh` runs as root in the container to install its package list (`curl`, `jq`, `procps`, `ca-certificates`, native runtime libraries, Chromium and fonts for donsetch screenshots) before dropping to uid/gid 1000 for every command, not only `install`. Keep the package list in that script; a marker file in the container layer avoids repeated `apt-get` runs on restart. The same entrypoint runs `scripts/install-donsetch.sh` as uid/gid 1000 to install the pinned donsetch v5.7.17 build (verified by archive and per-file SHA-256) into `$HOME/.local/share/pi-roam/donsetch/v5.7.17` with a `current` symlink and version marker under container home. Keep the version, URL, hashes, and marker logic in that script so a reinstall reproduces the install and later starts skip the download.
- The container's Pi Roam loads its own untracked plugin folder `data/container/home/.config/pi/plugins/donsetch-pi-roam`. It is an independent plugin source under ignored `data/`, not part of this repository and not derived from host plugin registrations. Its `worker.ts` contributes an always-installed `HarnessPlugins` extension exposing direct `web_search`, `web_fetch`, `web_crawl`, and `web_screenshot` tools through a limited-environment MCP stdio bridge (`donsetch mcp --supervised`), with fencing of text and failures, abort/timeout cancellation, session reuse, and process cleanup on plugin reload/worker end. `tools.ts` mirrors the tool metadata from donsetch v5.7.17 `tools/list`; update it when upgrading the pinned donsetch version. Reset/removal of `data/container` removes both this plugin folder and the persistent donsetch install.

## Checks

No automated test suite is included. Syntax-check script changes (`sh -n scripts/<file>`, `node --check scripts/patch-lan-bind.mjs`), run `pi-roam plugin check` on the container plugin folder, and smoke-test runtime changes through `./scripts/pi-roam` and the container sandbox.
