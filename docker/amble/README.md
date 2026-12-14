# Amble container image

This directory builds the Amble container image. It runs the daemon and serves
the bundled browser web UI from the same HTTP origin. One container gives you
the daemon API and a self-hosted UI.

The published image is `ghcr.io/amblecode/amble`. Build locally from the
repository root:

```bash
docker build -f docker/amble/Dockerfile -t amble:local .
```

## Run

```bash
docker run -d --name amble \
  -p 6767:6767 \
  -e PASEO_PASSWORD=change-me \
  -v "$PWD/amble-home:/home/amble" \
  -v "$PWD:/workspace" \
  amble:local
```

Open `http://localhost:6767`. Enter the same password when you add the direct
daemon connection in the web UI or another Amble client.

Set `PASEO_PASSWORD` before publishing the port. Without it the daemon accepts
unauthenticated control connections from anything that can reach the port.

## Volumes and ports

| Mount          | Purpose                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| `/home/amble`  | Daemon state and agent credentials/config such as `.claude` and `.codex`         |
| `/workspace`   | Code that Amble and the agents it launches can read and write                    |

The image listens on `0.0.0.0:6767` inside the container. Publish a different
host port with `-p 16767:6767`; the health check and the web UI use the
container port.

The default user is the non-root `amble` user with uid/gid `1000:1000`. When a
bind mount is not writable, fix ownership on the host or run the container with
`--user` matching the host uid/gid.

## Environment

The daemon reads the existing `PASEO_*` names. They are identifiers and keep
their names.

| Variable                     | Default              |
| ---------------------------- | -------------------- |
| `HOME`                       | `/home/amble`        |
| `PASEO_HOME`                 | `/home/amble/.paseo` |
| `PASEO_LISTEN`               | `0.0.0.0:6767`       |
| `PASEO_WEB_UI_ENABLED`       | `true`               |
| `PASEO_PASSWORD`             | unset                |
| `PASEO_HOSTNAMES`            | unset                |

Set `PASEO_HOSTNAMES` when you reach the daemon by DNS name behind a reverse
proxy. IP addresses and `localhost` are allowed by default.

## Agents

The image does not preinstall agent CLIs. Extend it with the agents you use:

```dockerfile
FROM ghcr.io/amblecode/amble:latest

USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code opencode-ai
```

Agent credentials persist in `/home/amble`. Provider environment variables such
as `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` reach launched agents through
`docker run -e` or Compose `environment`.

## Docker Compose

Copy [`docker-compose.example.yml`](docker-compose.example.yml), set a password,
then run `docker compose up -d`.

## Security boundary

The container is the isolation boundary for agents. An agent can read and write
whatever is mounted into `/workspace` and any credentials under `/home/amble`.
The web UI static files are public on the daemon origin; API and WebSocket
requests require the password when one is configured. Prefer HTTPS at a reverse
proxy for browser access over untrusted networks. Image builds bake in no
credentials.

The build uses the repository root as its context so the web UI can read the
repository's tracked inputs. [`Dockerfile.dockerignore`](Dockerfile.dockerignore)
keeps dependencies, build output and local state out of the context.
