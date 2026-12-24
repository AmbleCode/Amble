# Modified by Amble Contributors. See app/MODIFICATIONS.md.
# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
# Build the workspace packages once, on the build host. The output is plain JS and is
# the same for every target architecture.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build

ARG AMBLE_VERSION
# Headless hosts (the cloud image) set this to false: the web UI bundle needs a repository-root
# git checkout to build and is never served there.
ARG INCLUDE_WEB_UI=true

ENV ONNXRUNTIME_NODE_INSTALL=skip

# The packed server runs the web UI build (prepack), which shells out to git.
RUN apt-get update     && apt-get install -y --no-install-recommends git ca-certificates     && rm -rf /var/lib/apt/lists/*

# The lockfile is written and checked with this npm (NPM_VERSION in ci.yml); older npm rejects it.
RUN npm install -g npm@11.18.0 --ignore-scripts --no-audit --no-fund

# The build context is the repository root: the web UI build reads tracked files with git from one
# level above app/. A headless build (INCLUDE_WEB_UI=false) may also use app/ as its context.
WORKDIR /tmp/amble-src
COPY . .

RUN set -eux; \
    if [ -f app/package.json ]; then app_dir=app; else app_dir=.; fi; \
    ln -s "/tmp/amble-src/$app_dir" /tmp/paseo-app; \
    cp -r "$app_dir/docker/base/rootfs" /tmp/rootfs

RUN set -eux; \
    cd -P /tmp/paseo-app; \
    if [ -n "${AMBLE_VERSION:-}" ]; then \
      test "$(node -p "require('./package.json').version")" = "${AMBLE_VERSION}"; \
    fi; \
    node -e 'const fs=require("node:fs"); const pkg=JSON.parse(fs.readFileSync("package.json","utf8")); delete pkg.scripts.prepare; fs.writeFileSync("package.json", `${JSON.stringify(pkg)}\n`);'; \
    npm ci --ignore-scripts; \
    npm run postinstall; \
    node node_modules/esbuild/install.js; \
    node packages/app/node_modules/esbuild/install.js; \
    node packages/server/node_modules/esbuild/install.js

# The monorepo server compile exceeds Node's default heap (exit 134 at pack). Keep this above the compile peak.
ENV NODE_OPTIONS=--max-old-space-size=8192
RUN set -eux; \
    cd -P /tmp/paseo-app; \
    npm run build:clean --workspace=@amble/document-readers; \
    npm run build:server; \
    if [ "${INCLUDE_WEB_UI}" != "false" ]; then \
      npm run build:daemon-web-ui; \
    fi

# Assemble the daemon's runtime closure on the target platform, from the root
# package-lock.json, root overrides and root patches/, the way the Nix package does.
# Only the daemon workspaces are installed, so native packages (node-pty, the sherpa
# speech runtime) resolve for the architecture the image runs on.
FROM ${NODE_IMAGE} AS closure

ARG INCLUDE_WEB_UI=true
ENV ONNXRUNTIME_NODE_INSTALL=skip

RUN npm install -g npm@11.18.0 --ignore-scripts --no-audit --no-fund

WORKDIR /tmp/amble-src
COPY . .

RUN set -eux; \
    if [ -f app/package.json ]; then app_dir=app; else app_dir=.; fi; \
    ln -s "/tmp/amble-src/$app_dir" /tmp/paseo-app; \
    cd -P /tmp/paseo-app; \
    npm ci --ignore-scripts --include-workspace-root \
      --workspace=@amble/server \
      --workspace=@amble/cli; \
    PATH="$PWD/node_modules/.bin:$PATH" node scripts/postinstall-patches.mjs

# The build stage's sources, so the built output is copied from one place for either context.
COPY --from=build /tmp/amble-src /tmp/amble-built

RUN set -eux; \
    if [ -f app/package.json ]; then built=/tmp/amble-built/app; else built=/tmp/amble-built; fi; \
    cd -P /tmp/paseo-app; \
    for package in highlight relay protocol client document-readers plugin server cli; do \
      cp -r "$built/packages/$package/dist" "packages/$package/"; \
    done; \
    mkdir -p /opt/amble; \
    node scripts/trace-daemon.mjs > daemon-files.txt; \
    grep -v '^$' daemon-files.txt | tar --no-recursion -T - -cf - | tar -xf - -C /opt/amble; \
    cp package.json /opt/amble/; \
    # The trace follows imports only. Keep every file the server build copies beside its modules.
    for package in highlight relay protocol client document-readers plugin server cli; do \
      mkdir -p "/opt/amble/packages/$package"; \
      cp -r "packages/$package/dist" "packages/$package/package.json" "/opt/amble/packages/$package/"; \
    done; \
    if [ "${INCLUDE_WEB_UI}" != "false" ]; then \
      cp -r packages/server/dist/server/web-ui /opt/amble/packages/server/dist/server/; \
    fi

FROM ${NODE_IMAGE}

ENV HOME=/home/amble \
    AMBLE_HOME=/home/amble/.amble \
    AMBLE_LISTEN=0.0.0.0:6767 \
    AMBLE_WEB_UI_ENABLED=true \
    AMBLE_LOG_FORMAT=json \
    AMBLE_LOG_LEVEL=info \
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
      gosu \
      lbzip2 \
      openssh-client \
      procps \
      tini; \
    rm -rf /var/lib/apt/lists/*

COPY --from=closure /opt/amble /opt/amble
RUN set -eux; \
    chmod +x /opt/amble/packages/cli/bin/amble; \
    for name in paseo amble amble-foundation; do ln -s /opt/amble/packages/cli/bin/amble "/usr/local/bin/$name"; done; \
    server_entry=/opt/amble/packages/server/dist/scripts/supervisor-entrypoint.js; \
    test -f "$server_entry"; \
    printf '%s\n' "$server_entry" > /etc/amble-server-entry; \
    node --check "$server_entry"; \
    amble --version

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
      "$AMBLE_HOME" \
      "$CLAUDE_CONFIG_DIR" \
      "$CODEX_HOME" \
      "$XDG_CONFIG_HOME" \
      "$XDG_DATA_HOME" \
      "$XDG_STATE_HOME" \
      "$XDG_CACHE_HOME"; \
    chown -R amble:amble /home/amble /workspace

COPY --from=build /tmp/rootfs/ /
RUN chmod +x /usr/local/bin/amble-docker-entrypoint

WORKDIR /workspace

EXPOSE 6767
VOLUME ["/home/amble"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const listen=process.env.AMBLE_LISTEN||'0.0.0.0:6767'; const m=listen.match(/:(\\d+)$/); const port=m?Number(m[1]):6767; require('http').get({hostname:'127.0.0.1',port,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/amble-docker-entrypoint"]
