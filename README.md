# pi-roam-sandbox

![Pi Roam](pi-roam.png)

Project-contained setup for running Pi Roam with an OpenAI-compatible model provider and Radius disabled. Everything downloaded or created at runtime stays under `./data`; the real home directory is not modified.

## How it works

- `scripts/install-host.sh` installs Pi Roam into a private home under `data/host/home`.
- `scripts/render-config.sh` writes Pi's provider config there from `.env`, with Radius disabled.
- `scripts/pi-roam` runs that installation, keeps Pi data, logs, and cache under `data/host`, and patches the local install to listen on all interfaces at `0.0.0.0:8799` with browser fallbacks for features unavailable on plain HTTP.
- The Podman sandbox is a separate install target under `data/container/home`, with its own Podman store under `data/podman`.

The server listens on `0.0.0.0:8799`, so it is reachable at [http://localhost:8799](http://localhost:8799) and from other devices on your network at `http://<host-ip>:8799`. On first start, open the owner sign-in link printed by `scripts/pi-roam` once to claim it, and do not share that link.

## Requirements

- Linux with `curl` and `jq`
- Podman and `podman-compose` (for the sandbox)
- An OpenAI-compatible API URL and model id
- Network access to `pi.dev`, `dl.earendil.com`, and GitHub releases for donsetch and yt-dlp

## Quick start

```bash
cp .env.example .env   # edit PI_LOCAL_BASE_URL and PI_LOCAL_MODEL
./scripts/install-host.sh
./scripts/render-config.sh
./scripts/pi-roam
```

The last command starts the server if needed and prints the owner sign-in link on first start. Then open http://localhost:8799 or `http://<host-ip>:8799` from another device on the same network.

Useful host commands:

```bash
./scripts/pi-roam status          # check whether the server is running
./scripts/pi-roam config check    # verify pi.json and models.json are applied
./scripts/pi-roam plugin list     # pi.radius should show as off
./scripts/pi-roam restart
./scripts/pi-roam stop
./scripts/pi-roam paths
```

Upgrade the host install:

```bash
./scripts/install-host.sh --yes --upgrade --no-enroll
```

## Configuration

Provider settings live in `.env` (ignored by Git):

| Variable | Purpose |
| --- | --- |
| `PI_LOCAL_BASE_URL` | OpenAI-compatible API base URL, usually ending in `/v1`. |
| `PI_LOCAL_API` | API type, default `openai-completions`. |
| `PI_LOCAL_API_KEY` | API key, or any non-empty value if the server ignores keys. |
| `PI_LOCAL_MODEL` | Model id served by the endpoint. |
| `PI_LOCAL_MODEL_NAME` | Optional display name. |
| `PI_LOCAL_CONTEXT_WINDOW` | Optional context window in tokens. |
| `PI_LOCAL_MAX_TOKENS` | Optional maximum output tokens. |
| `PI_LOCAL_DISCOVER_MODELS` | `1` adds every model from `/models`; `0` uses only `PI_LOCAL_MODEL`. |

`./scripts/render-config.sh` copies `scripts/pi.json` and generates `models.json` from `.env`:

- Host default: `data/host/home/.config/pi/server/default/`
- Sandbox: `data/container/home/.config/pi/server/default/`

After editing `.env` or `scripts/pi.json`, run `./scripts/render-config.sh` and `./scripts/pi-roam restart`. Model discovery keeps `PI_LOCAL_MODEL` first and falls back to that model alone if the endpoint is unreachable.

## Podman sandbox

`docker-compose.yml` runs Pi Roam in a disposable Debian container. Always use the wrapper, which keeps Podman config, storage, cache, and runtime state under `data/podman`. Do not call `podman compose` or `podman-compose` directly: they use the user's Podman store instead of the project store and will not see or stop these containers.

`./scripts/compose up` runs the installer or selected action in the foreground and exits when it finishes. It installs or upgrades Pi Roam; it does not start the Pi Roam server.

```bash
./scripts/compose up                                    # install or upgrade (--yes --no-enroll), then exit
INSTALL_ARGS="" ./scripts/compose up                    # interactive installer menu
INSTALL_ARGS="--yes --upgrade --no-enroll" ./scripts/compose up
INSTALL_ARGS="--uninstall" ./scripts/compose up
./scripts/compose down                                  # stop and remove sandbox containers, pods, and networks
```

To run the Pi Roam server in the sandbox after installing:

```bash
./scripts/compose serve                                # `server` is an alias
```

`./scripts/compose serve` runs `pi-roam server` in the foreground using the same sandbox container environment. It listens on http://127.0.0.1:8799 and prints the owner sign-in link on first start. Leave it running while using the sandbox; press Ctrl-C to stop it. The first start of a new container installs its packages before the server comes up, so port 8799 can take about 30 seconds to respond. `./scripts/compose down` stops and removes the sandbox container, its pod, and its network, even if a previous run was interrupted.

Container home and `/tmp` are bind-mounted from `data/container/home` and `data/container/tmp`, so the sandbox's Pi data, chats, config, and install persist across container recreation. `./scripts/compose down` does not delete them. The sandbox uses host networking, so `localhost` in the container reaches services on the host. Config is re-rendered into the container home on every run. Only startup package installation runs as root; Pi Roam and the web terminal run as uid/gid 1000. On container start the entrypoint installs `curl`, `jq`, `procps`, `ca-certificates`, native runtime libraries, Chromium with fonts, and the other tools needed for donsetch and for `web_screenshot`, then installs the pinned donsetch v5.7.17 build from GitHub releases under the persistent container path `data/container/home/.local/share/pi-roam/donsetch/v5.7.17` with a `current` symlink. A version marker makes later starts skip the download.

The sandbox's Pi Roam loads its own untracked plugin folders under `data/container/home/.config/pi/plugins/`. `donsetch-pi-roam` provides the direct `web_search`, `web_fetch`, `web_crawl`, and `web_screenshot` tools through donsetch's MCP server (`donsetch mcp --supervised`). The optional `yextractor-pi-roam` plugin lives in its own repository at `data/plugins/yextractor-pi-roam`; the sandbox works without it. When present, `docker-compose.yml` bind-mounts it into the container plugin folder and it provides the direct `yextractor_transcript`, `yextractor_info`, and `yextractor_comments` tools through yt-dlp: cleaned plain-text YouTube transcripts, video metadata, and top comments (default 30, max 100). If yt-dlp is not already available via `YEXTRACTOR_YTDLP`, the persistent install, or `PATH`, the plugin downloads and SHA-256-verifies the pinned `2026.12.12` build under `data/container/home/.local/share/pi-roam/yt-dlp` on its first tool call. Both plugin sources live under ignored `data/`, are maintained independently from this repository, and pick up edits after restarting the container's Pi Roam or running `apply`.

To install the optional `yextractor-pi-roam` plugin, clone it into the ignored `data/plugins/` directory, then start the container or run `apply` in the container's Pi Roam:

```bash
git clone git@github.com:grigio/yextractor-pi-roam.git data/plugins/yextractor-pi-roam
```

For other Pi Roam plugins, clone or place them directly under `data/container/home/.config/pi/plugins/`.

The sandbox and the host Pi Roam server are independent installs with separate data, so chats and settings are not shared between them. `./scripts/compose down` does not stop the host server; use `./scripts/pi-roam stop` for that.

## Where files live

| What | Location |
| --- | --- |
| Host install | `data/host/home/.local/share/pi/install` |
| Host config | `data/host/home/.config/pi/server/default` |
| Host data, logs, cache | `data/host/home/.local/share/pi`, `.local/state/pi`, `.cache/pi` |
| Sandbox home and `/tmp` | `data/container/home`, `data/container/tmp` |
| Sandbox donsetch install | `data/container/home/.local/share/pi-roam/donsetch` |
| Sandbox yt-dlp install | `data/container/home/.local/share/pi-roam/yt-dlp` |
| Sandbox plugins (untracked) | `data/container/home/.config/pi/plugins/donsetch-pi-roam`, optional `data/plugins/yextractor-pi-roam` (bind-mounted into `data/container/home/.config/pi/plugins/yextractor-pi-roam`) |
| Podman store and runtime | `data/podman/home`, `data/podman/run`, `data/podman/tmp` |

All of `data/` is ignored by Git.

## Radius disabled

`scripts/pi.json` disables the built-in Radius plugin:

```json
{
  "plugins": {
    "off": ["pi.radius"]
  }
}
```

Host installs default to `--yes --no-enroll`, and no Radius sign-in, models, MCP server, or machine enrollment is used.

## Reset

```bash
./scripts/pi-roam stop
rm -rf data/host        # reset host install
rm -rf data/container data/podman   # reset sandbox and Podman store
```

Re-run the install commands afterward.

## Security notes

- `.env` and `data/` are ignored by Git. Never commit or publish them; `data/` holds Pi data, credentials, logs, uploads, and Podman layers.
- Binding `0.0.0.0:8799` exposes the sign-in page and API to your local network. Use it only on trusted networks and keep the host firewall closed to untrusted interfaces.
- Generated `models.json` files are mode `600` and store the API key from `.env`.
- Download origins are HTTPS, and archives are checked by size and SHA-256, but the manifest itself is not signed. Review the installer if you do not trust `pi.dev` and `dl.earendil.com`.
- Inside rootless Podman, only startup package installation runs as root; Pi Roam and its web terminal run as uid 1000, mapped to your host user by `userns_mode: keep-id`. Bind-mounted files remain owned by your host user.

## License

MIT, see [LICENSE](LICENSE).
