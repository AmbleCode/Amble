<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Running Amble in Docker

You can run the Amble daemon in a container on a server, VM, NAS or homelab box. Amble does not
publish a container image: build it yourself from this repository. The image also serves the
bundled browser web UI, so one container gives you both the daemon API and a self-hosted UI.

The image source lives in [`docker/`](../docker/).

## Build the image

From the `app/` directory of a Git checkout of this repository (the web UI build needs the
checkout):

```bash
docker build -f docker/base/Dockerfile -t amble-daemon:local .
```

To assert the source tree version while building, pass the version in `app/package.json`:

```bash
docker build \
  --build-arg PASEO_VERSION="$(node -p "require('./package.json').version")" \
  -t amble-daemon:local \
  -f docker/base/Dockerfile \
  .
```

## How it works

The image:

- builds `@getpaseo/server` and `@getpaseo/cli` from source-built workspace tarballs
- runs the daemon as the non-root `paseo` user
- listens on `0.0.0.0:6767` inside the container
- enables the bundled daemon web UI with `PASEO_WEB_UI_ENABLED=true`
- stores daemon state and agent credentials under `/home/paseo`
- leaves agent CLIs out of the base image

Open the container's HTTP origin, for example `http://localhost:6767`, to load the web UI. The
served app receives a same-origin connection hint and connects back to that daemon. Static UI
files load without daemon auth; API and WebSocket requests still require the daemon password
(`PASEO_PASSWORD`) when one is configured.

Host-side CLI commands select the container explicitly, for example
`paseo project ls --host 127.0.0.1:6767`. Without an endpoint selector the CLI looks for a local
home's supervisor. Container environment settings are deployment overrides; worker restart
preserves them. Your container manager owns full supervisor replacement.

## Quick start

```bash
docker run -d --name amble \
  -p 6767:6767 \
  -e PASEO_PASSWORD=change-me \
  -v "$PWD/amble-home:/home/paseo" \
  -v "$PWD:/workspace" \
  amble-daemon:local
```

Then open `http://localhost:6767`. If you set a password, enter the same password when adding the
direct daemon connection in the web UI or another Amble client.

## Docker Compose

Use [`docker/docker-compose.example.yml`](../docker/docker-compose.example.yml), after building the
image as above:

```bash
cp docker/docker-compose.example.yml docker-compose.yml
$EDITOR docker-compose.yml
docker compose up -d
```

Minimal example:

```yaml
services:
  amble:
    image: amble-daemon:local
    restart: unless-stopped
    ports:
      - "6767:6767"
    environment:
      PASEO_PASSWORD: "change-me"
    volumes:
      - ./amble-home:/home/paseo
      - ./workspace:/workspace
```

## Installing agents

The base image does not preinstall Claude Code, Codex, OpenCode, Copilot, Pi or other agent CLIs.
That keeps the image small and independent of third-party agent release cycles.

Create a child image for the agents you use:

```Dockerfile
FROM amble-daemon:local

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

| Mount         | Purpose                                                                     |
| ------------- | --------------------------------------------------------------------------- |
| `/home/paseo` | Daemon state under `.paseo` plus agent config such as `.codex`, `.claude`   |
| `/workspace`  | Code that the daemon and launched agents can read and write                 |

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

If you reach the daemon by DNS name, set the allowed host names (`PASEO_HOSTNAMES`) so host-header
validation allows that name:

```yaml
environment:
  PASEO_HOSTNAMES: "amble.example.com,.lan"
```

IPs and `localhost` are allowed by default.

## Security

- Set a daemon password (`PASEO_PASSWORD`) for any published port or network-reachable deployment.
- Prefer HTTPS at the reverse proxy for direct browser access.
- Do not expose the daemon port to untrusted networks. Use a private network or VPN you control
  instead.
- The container is the isolation boundary for agents. Agents can read and write whatever you mount
  into `/workspace` and whatever credentials you place in `/home/paseo`.
- The bundled web UI static files are public on the daemon origin. The daemon API and WebSocket
  remain protected by password auth when configured.

See [SECURITY.md](../SECURITY.md) for the daemon trust model.

## Troubleshooting

- **The web UI loads but cannot connect**: if a password is set, add a direct connection with the
  same password.
- **403 Host not allowed**: set `PASEO_HOSTNAMES` to the DNS names you use.
- **Provider not available**: install that agent CLI in a child image or mount a runtime where the
  binary is on `PATH`.
- **Permission errors in `/workspace`**: make the mounted directory writable by uid/gid
  `1000:1000`, or run the container as the host uid/gid.
- **Logs**: inspect `docker logs amble` or `/home/paseo/.paseo/daemon.log` inside the container.
