<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Amble Docker image

This directory holds the Dockerfiles for Amble. Published images are
`ghcr.io/amblecode/amble:latest-agents` (with agents) and `:latest` (without).

The image runs the daemon headless and serves the bundled web UI from the same HTTP origin:

```bash
docker run -d --name amble \
  -p 6767:6767 \
  -e AMBLE_PASSWORD=change-me \
  -v amble-home:/home/paseo \
  -v "$PWD:/workspace" \
  ghcr.io/amblecode/amble:latest-agents
```

Then open `http://localhost:6767`.

To build from source, or for HTTPS and hosting providers, see the guide below. To add other
agents, extend an image:

```Dockerfile
FROM ghcr.io/amblecode/amble:latest

USER root
RUN npm install -g @openai/codex
```

See [docs/docker.md](../docs/docker.md) for Compose, reverse proxy, security, agent auth and
troubleshooting notes.
