---
name: amble-docker
description: "Run Amble on a server in Docker, or fix an Amble container that won't work."
version: 1.0.0
author: Amble Contributors
license: MIT
platforms: [linux, macos, windows]
---

> Rewritten for Amble from `hermes-s6-container-supervision` in Hermes Agent by Nous Research (MIT).

# Amble in Docker

Amble publishes no container image. It is built from a Git checkout of
https://github.com/AmbleCode/Amble. The source of truth is `app/docker/` and `app/docs/docker.md`
in that checkout: read them before changing anything, in case they are newer than this.

Some environment variables and paths keep the older `PASEO_` and `paseo` names. They are correct.

## How the container is put together

- `tini` is PID 1 and runs `/usr/local/bin/paseo-docker-entrypoint`.
- The entrypoint creates the home directories as root, then drops to user `paseo` (uid 1000) with
  `gosu`. There is one supervised process, the Amble daemon. There is no s6 or systemd.
- Port 6767 serves the web UI, the API and the WebSocket. Health check: `GET /api/health`.
- `/home/paseo` holds Amble's state (`.paseo/`) and agent logins. `/workspace` holds the code.
- Published images: `ghcr.io/amblecode/amble:latest-agents` (Codex, OpenCode, and Claude Code
  installed on first start) and `:latest` (no agent CLIs).

## Run it

Ask before pulling or building (several GB) or exposing a port beyond this machine.

```bash
docker run -d --name amble -p 127.0.0.1:6767:6767 \
  -e AMBLE_PASSWORD \
  -v "$PWD/amble-home:/home/paseo" -v "$PWD:/workspace" \
  ghcr.io/amblecode/amble:latest-agents
```

Have the person set `AMBLE_PASSWORD` in their own shell first. Without it, anyone who can reach
the port controls the daemon. For Compose, start from `app/docker/docker-compose.example.yml`.

For HTTPS on a domain, use `app/docker/docker-compose.https.yml`. To build from source, run
`docker build -f app/docker/base/Dockerfile -t amble-daemon:local .` at the repository root.

Other agents go in a child image (see `app/docker/Dockerfile.agents.example`):

```Dockerfile
FROM ghcr.io/amblecode/amble:latest
USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code
```

Keep `USER root` at the end: the entrypoint needs it for first-run setup and drops privileges itself.

## When it doesn't work

Look first, in this order. All of these are read-only.

```bash
docker ps -a --filter name=amble
docker logs --tail 100 amble
docker exec amble tail -n 100 /home/paseo/.paseo/daemon.log
docker exec amble curl -fsS http://127.0.0.1:6767/api/health
```

| What you see                                | Likely cause                                  | Fix                                             |
| ------------------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| Web UI loads, won't connect                 | A password is set                             | Add a direct connection using the same password |
| `403` / host not allowed                    | Reached by a DNS name                         | Set `PASEO_HOSTNAMES=amble.example.com`         |
| Provider not available                      | That agent's CLI isn't in the image           | Add it in a child image                         |
| Permission denied in `/workspace`           | Mount not writable by uid 1000                | Fix the mount's owner, or run with `--user`     |
| Agent asks to log in again after recreate   | `/home/paseo` isn't a volume                  | Mount it                                        |
| Works directly, not behind a proxy          | WebSocket upgrade not forwarded               | Forward `Upgrade` and `Connection` headers      |
| `FATAL: /etc/paseo-server-entry is missing` | Image not built from `docker/base/Dockerfile` | Rebuild from that file                          |

Run commands inside the container as the daemon's user: `docker exec -it --user paseo amble bash`.
Files created as root under `/home/paseo` cause permission errors later.

Never delete the `/home/paseo` volume to fix something: it is the person's chats and logins.
