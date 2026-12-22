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
- Network access to `pi.dev` and `dl.earendil.com`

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

`docker-compose.yml` runs the installer in a disposable Debian container. Always use the wrapper, which keeps Podman config, storage, cache, and runtime state under `data/podman`:

```bash
./scripts/compose run --rm pi-roam                      # install or upgrade (--yes --no-enroll)
INSTALL_ARGS="" ./scripts/compose run --rm pi-roam      # interactive menu
INSTALL_ARGS="--yes --upgrade --no-enroll" ./scripts/compose run --rm pi-roam
INSTALL_ARGS="--uninstall" ./scripts/compose run --rm pi-roam
```

Container home and `/tmp` are bind-mounted from `data/container/home` and `data/container/tmp`. The sandbox uses host networking, so `localhost` in the container reaches services on the host. Config is re-rendered into the container home on every run.

## Where files live

| What | Location |
| --- | --- |
| Host install | `data/host/home/.local/share/pi/install` |
| Host config | `data/host/home/.config/pi/server/default` |
| Host data, logs, cache | `data/host/home/.local/share/pi`, `.local/state/pi`, `.cache/pi` |
| Sandbox home and `/tmp` | `data/container/home`, `data/container/tmp` |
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
- The container runs as root inside rootless Podman; bind-mounted files remain owned by your host user through user namespaces.

## License

MIT, see [LICENSE](LICENSE).
