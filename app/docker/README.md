<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Amble Docker image

This directory holds the Dockerfile for the Amble daemon image. Amble does not publish a container
image: build it yourself from this repository.

The image runs the daemon headless and serves the bundled web UI from the same HTTP origin. From
the `app/` directory of a Git checkout:

```bash
docker build -f docker/base/Dockerfile -t amble-daemon:local .
docker run -d --name amble \
  -p 6767:6767 \
  -e PASEO_PASSWORD=change-me \
  -v "$PWD/amble-home:/home/paseo" \
  -v "$PWD:/workspace" \
  amble-daemon:local
```

Then open `http://localhost:6767`.

The base image does not bundle agent CLIs. Extend it with the agents you use:

```Dockerfile
FROM amble-daemon:local

USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code
```

See [docs/docker.md](../docs/docker.md) for Compose, reverse proxy, security, agent auth and
troubleshooting notes.
