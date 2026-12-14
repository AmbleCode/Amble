# syntax=docker/dockerfile:1

# Amble container image: the daemon plus the bundled browser web UI.
# Build from the repository root:
#   docker build -f docker/amble/Dockerfile -t amble:local .

ARG NODE_IMAGE=node:22-bookworm-slim

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS source-pack

ARG AMBLE_VERSION
# Set to false only for an image that must not serve the web UI. The UI bundle
# needs a git checkout of this repository and is part of the shipped image.
ARG INCLUDE_WEB_UI=true

ENV ONNXRUNTIME_NODE_INSTALL=skip

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /tmp/amble-src
COPY . .

# The web UI digest lists its inputs with `git ls-files`. A linked worktree keeps
# its real git directory outside the build context, so rebuild a local index.
RUN set -eux; \
    if [ ! -d .git ]; then \
      rm -f .git; \
      git init -q; \
      git -c user.name=amble-build -c user.email=build@amble.invalid add -A; \
      git -c user.name=amble-build -c user.email=build@amble.invalid commit -qm amble-docker-build; \
    fi

WORKDIR /tmp/amble-src/app

RUN set -eux; \
    if [ -n "${AMBLE_VERSION:-}" ]; then \
      test "$(node -p "require('./packages/desktop/package.json').version")" = "${AMBLE_VERSION}"; \
    fi; \
    node -e 'const fs=require("node:fs"); const pkg=JSON.parse(fs.readFileSync("package.json","utf8")); delete pkg.scripts.prepare; fs.writeFileSync("package.json", `${JSON.stringify(pkg)}\n`);'; \
    npm ci

# The server compile exceeds the default Node heap. Keep this above the compile peak.
ENV NODE_OPTIONS=--max-old-space-size=8192
RUN set -eux; \
    mkdir -p /tmp/amble-packs; \
    npm pack --workspace=@getpaseo/highlight --pack-destination /tmp/amble-packs; \
    npm pack --workspace=@getpaseo/relay --pack-destination /tmp/amble-packs; \
    npm pack --workspace=@getpaseo/protocol --pack-destination /tmp/amble-packs; \
    npm pack --workspace=@getpaseo/client --pack-destination /tmp/amble-packs; \
    npm pack --workspace=@amble/plugin --pack-destination /tmp/amble-packs; \
    plugin_version="$(node -p "require('./packages/plugin/package.json').version")"; \
    node -e 'const fs=require("node:fs"); const file="packages/server/package.json"; const pkg=JSON.parse(fs.readFileSync(file,"utf8")); pkg.dependencies["@getpaseo/plugin"]="file:/tmp/amble-packs/amble-plugin-"+process.argv[1]+".tgz"; fs.writeFileSync(file, JSON.stringify(pkg,null,2)+"\n");' "$plugin_version"; \
    if [ "${INCLUDE_WEB_UI}" = "false" ]; then \
      npm run build:clean --workspace=@getpaseo/server; \
      npm pack --ignore-scripts --workspace=@getpaseo/server --pack-destination /tmp/amble-packs; \
    else \
      npm pack --workspace=@getpaseo/server --pack-destination /tmp/amble-packs; \
    fi; \
    npm pack --workspace=@getpaseo/cli --pack-destination /tmp/amble-packs

FROM ${NODE_IMAGE}

LABEL org.opencontainers.image.title="Amble" \
      org.opencontainers.image.description="Amble daemon with the bundled browser web UI" \
      org.opencontainers.image.url="https://amblecode.com" \
      org.opencontainers.image.source="https://github.com/AmbleCode/Amble" \
      org.opencontainers.image.licenses="Apache-2.0"

ENV HOME=/home/amble \
    PASEO_HOME=/home/amble/.paseo \
    PASEO_LISTEN=0.0.0.0:6767 \
    PASEO_WEB_UI_ENABLED=true \
    PASEO_LOG_FORMAT=json \
    PASEO_LOG_LEVEL=info \
    CLAUDE_CONFIG_DIR=/home/amble/.claude \
    CODEX_HOME=/home/amble/.codex \
    XDG_CONFIG_HOME=/home/amble/.config \
    XDG_DATA_HOME=/home/amble/.local/share \
    XDG_STATE_HOME=/home/amble/.local/state \
    XDG_CACHE_HOME=/home/amble/.cache \
    ONNXRUNTIME_NODE_INSTALL=skip

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      lbzip2 \
      openssh-client \
      procps \
      tini; \
    rm -rf /var/lib/apt/lists/*

COPY --from=source-pack /tmp/amble-packs /tmp/amble-packs
RUN set -eux; \
    npm install -g /tmp/amble-packs/*.tgz; \
    rm -rf /tmp/amble-packs; \
    npm cache clean --force; \
    server_entry="$(npm root -g)/@getpaseo/server/dist/scripts/supervisor-entrypoint.js"; \
    test -f "$server_entry"; \
    printf '%s\n' "$server_entry" > /etc/amble-server-entry; \
    node --check "$server_entry"

RUN set -eux; \
    existing_group="$(getent group 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_group" ] && [ "$existing_group" != "amble" ]; then \
      groupmod --new-name amble "$existing_group"; \
    elif [ -z "$existing_group" ]; then \
      groupadd --gid 1000 amble; \
    fi; \
    existing_user="$(getent passwd 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_user" ] && [ "$existing_user" != "amble" ]; then \
      usermod --login amble --gid amble --home /home/amble --shell /bin/bash "$existing_user"; \
    elif [ -z "$existing_user" ]; then \
      useradd --uid 1000 --gid amble --create-home --home-dir /home/amble --shell /bin/bash amble; \
    fi; \
    mkdir -p \
      /workspace \
      "$PASEO_HOME" \
      "$CLAUDE_CONFIG_DIR" \
      "$CODEX_HOME" \
      "$XDG_CONFIG_HOME" \
      "$XDG_DATA_HOME" \
      "$XDG_STATE_HOME" \
      "$XDG_CACHE_HOME"; \
    chown -R amble:amble /home/amble /workspace

COPY docker/amble/rootfs/ /
RUN chmod +x /usr/local/bin/amble-docker-entrypoint

# The daemon and any agent it launches run as this non-root user. Runs without
# arguments start the daemon; arguments run instead, with the same identity.
USER amble

WORKDIR /workspace

EXPOSE 6767
VOLUME ["/home/amble"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const listen=process.env.PASEO_LISTEN||'0.0.0.0:6767'; const m=listen.match(/:(\\d+)$/); const port=m?Number(m[1]):6767; require('http').get({hostname:'127.0.0.1',port,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/amble-docker-entrypoint"]
