<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Running Amble in Docker

You can run Amble on a server, VM, NAS or homelab box and use the full app from any browser. No
desktop app is needed.

## Published images

| Image                                   | Contents                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------ |
| `ghcr.io/amblecode/amble:latest-agents` | Daemon, web UI, Codex and OpenCode. Claude Code installs on first start. |
| `ghcr.io/amblecode/amble:latest`        | Daemon and web UI, with no agent CLIs.                                   |

Each release also has a version tag, such as `0.2.7` and `0.2.7-agents`. Set
`AMBLE_INSTALL_CLAUDE_CODE=false` to skip the Claude Code install. Sign in to each agent once,
as described under [Installing agents](#installing-agents).

## Host it with HTTPS

On a server with a domain pointing at it and ports 80 and 443 open, download
[`docker-compose.https.yml`](../docker/docker-compose.https.yml) and run:

```bash
printf 'AMBLE_DOMAIN=amble.example.com\nAMBLE_PASSWORD=a-long-password\n' > .env
docker compose -f docker-compose.https.yml up -d
```

Open `https://amble.example.com` and enter the password.

## Hosting providers

Every option needs a password and a persistent volume at `/home/paseo`.

- **Render:** open
  [render.com/deploy](https://render.com/deploy?repo=https://github.com/AmbleCode/Amble). The
  generated password is in the service's environment settings.
- **Fly.io:** copy [`fly.toml`](../docker/templates/fly.toml), change the app name, then run
  `fly launch --copy-config --no-deploy`, `fly volumes create amble_home`,
  `fly secrets set AMBLE_PASSWORD=...` and `fly deploy`.
- **Railway:** create a service from `ghcr.io/amblecode/amble:latest-agents`, attach a volume at
  `/home/paseo`, and set `AMBLE_PASSWORD`, `AMBLE_HOSTNAMES=.up.railway.app`,
  `AMBLE_TRUSTED_PROXIES=uniquelocal` and `PORT=6767`.
- **Any VPS with a Docker manager** (Hostinger and others): use the Compose file above.

## Build the image

From the root of a normal Git clone of this repository (the web UI build needs `.git`):

```bash
docker build -f app/docker/base/Dockerfile -t amble-daemon:local .
docker build -f app/docker/agents/Dockerfile -t amble-agents:local app/docker/agents
```

## How it works

The image:

- installs the daemon and CLI from the repository's `package-lock.json`, `overrides` and `patches/`, tracing the runtime files with the same script the Nix package uses (`scripts/trace-daemon.mjs`), and puts `paseo` on `PATH`
- runs the daemon as the non-root `paseo` user
- listens on `0.0.0.0:6767` inside the container
- enables the bundled daemon web UI with `PASEO_WEB_UI_ENABLED=true`
- stores daemon state and agent credentials under `/home/paseo`
- leaves agent CLIs out of the base image; the `-agents` image adds them

Open the container's HTTP origin, for example `http://localhost:6767`, to load the web UI. The
served app receives a same-origin connection hint and connects back to that daemon. Static UI
files load without daemon auth; API and WebSocket requests still require the daemon password
(`AMBLE_PASSWORD`) when one is configured.

Host-side CLI commands select the container explicitly, for example
`amble project ls --host 127.0.0.1:6767`. Without an endpoint selector the CLI looks for a local
home's supervisor. Container environment settings are deployment overrides; worker restart
preserves them. Your container manager owns full supervisor replacement.

## Quick start

```bash
docker run -d --name amble \
  -p 6767:6767 \
  -e AMBLE_PASSWORD=change-me \
  -v "$PWD/amble-home:/home/paseo" \
  -v "$PWD:/workspace" \
  ghcr.io/amblecode/amble:latest-agents
```

Then open `http://localhost:6767`. If you set a password, enter the same password when adding the
direct daemon connection in the web UI or another Amble client.

## Docker Compose

Use [`docker/docker-compose.example.yml`](../docker/docker-compose.example.yml):

```bash
cp app/docker/docker-compose.example.yml docker-compose.yml
$EDITOR docker-compose.yml
docker compose up -d
```

Minimal example:

```yaml
services:
  amble:
    image: ghcr.io/amblecode/amble:latest-agents
    restart: unless-stopped
    ports:
      - "6767:6767"
    environment:
      AMBLE_PASSWORD: "change-me"
    volumes:
      - ./amble-home:/home/paseo
      - ./workspace:/workspace
```

## Installing agents

The base image does not preinstall Claude Code, Codex, OpenCode, Copilot, Pi or other agent CLIs.
That keeps the image small and independent of third-party agent release cycles.

The published `-agents` image already has Codex and OpenCode, and installs Claude Code on first
start. For other agents, create a child image:

```Dockerfile
FROM ghcr.io/amblecode/amble:latest

USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code opencode-ai
```

Build it with `docker build -f Dockerfile -t amble-with-agents .`, then use
`image: amble-with-agents` in Compose.

Leave the child image user as root. The base entrypoint uses root only for first-run directory
setup, then drops the daemon and launched agents to the non-root `paseo` user. An example child
image is in [`docker/Dockerfile.agents.example`](../docker/Dockerfile.agents.example).

You can also mount credentials from the host or run agent login once inside the container:

```bash
docker exec -it --user paseo amble codex
docker exec -it --user paseo amble claude
```

Agent credentials and config persist in `/home/paseo`, alongside daemon state. Provider
environment variables such as `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_BASE_URL` or
`ANTHROPIC_BASE_URL` can be passed through `docker run -e` or `compose.environment`; the daemon
passes them to launched agents.

## Volumes

| Mount         | Purpose                                                                   |
| ------------- | ------------------------------------------------------------------------- |
| `/home/paseo` | Daemon state under `.paseo` plus agent config such as `.codex`, `.claude` |
| `/workspace`  | Code that the daemon and launched agents can read and write               |

The image defaults:

| Variable       | Default              |
| -------------- | -------------------- |
| `HOME`         | `/home/paseo`        |
| `PASEO_HOME`   | `/home/paseo/.paseo` |
| `PASEO_LISTEN` | `0.0.0.0:6767`       |

If you bind-mount host directories on Linux, make sure the container user can write them. The
built-in `paseo` user has uid/gid `1000:1000`. For a different host uid/gid, either adjust
ownership on the mounted directories or run the container with Docker's `--user` / Compose `user:`
option.

## Reverse proxies

When serving the daemon behind a reverse proxy, forward normal HTTP requests and WebSocket
upgrades to the same daemon port.

Caddy example:

```caddy
amble.example.com {
  reverse_proxy 127.0.0.1:6767
}
```

Nginx example:

```nginx
server {
    listen 443 ssl;
    server_name amble.example.com;

    location / {
        proxy_pass http://127.0.0.1:6767;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

If you reach the daemon by DNS name, set the allowed host names (`AMBLE_HOSTNAMES`) so host-header
validation allows that name:

```yaml
environment:
  AMBLE_HOSTNAMES: "amble.example.com,.lan"
```

IPs and `localhost` are allowed by default.

## Security

- Set a daemon password (`AMBLE_PASSWORD`) for any published port or network-reachable deployment.
- Prefer HTTPS at the reverse proxy for direct browser access.
- Do not expose the daemon port to untrusted networks. Use a private network or VPN you control
  instead.
- The container is the isolation boundary for agents. Agents can read and write whatever you mount
  into `/workspace` and whatever credentials you place in `/home/paseo`.
- The bundled web UI static files are public on the daemon origin. The daemon API and WebSocket
  remain protected by password auth when configured.

See [SECURITY.md](../SECURITY.md) for the daemon trust model.

## Building Locally

From the repository root:

```bash
docker build -f app/docker/base/Dockerfile -t amble-daemon:local .
```

Add `--build-arg PASEO_VERSION=<version in app/package.json>` to assert the source tree version
while building, and `--build-arg INCLUDE_WEB_UI=false` for a headless image without the web UI.

`.github/workflows/docker.yml` builds the images as a check and publishes
`ghcr.io/amblecode/amble` when a release asks for it. The Dockerfile builds the workspace
JavaScript once on the build host, then installs the daemon's dependencies from the lockfile with
`npm ci` and traces them on each target platform, so native packages (`node-pty`, the sherpa speech
runtime) match the image's architecture. The runtime stage runs no `npm` command and never contacts
the registry.

## Troubleshooting

- **The web UI loads but cannot connect**: if a password is set, add a direct connection with the
  same password.
- **403 Host not allowed**: set `AMBLE_HOSTNAMES` to the DNS names you use.
- **Provider not available**: install that agent CLI in a child image or mount a runtime where the
  binary is on `PATH`.
- **Permission errors in `/workspace`**: make the mounted directory writable by uid/gid
  `1000:1000`, or run the container as the host uid/gid.
- **Logs**: inspect `docker logs amble` or `/home/paseo/.paseo/daemon.log` inside the container.
