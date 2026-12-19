# Modified by Amble Contributors. See app/MODIFICATIONS.md.
# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS source-pack

ARG PASEO_VERSION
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
WORKDIR /tmp/paseo-src
COPY . .

RUN set -eux; \
    if [ -f app/package.json ]; then app_dir=app; else app_dir=.; fi; \
    ln -s "/tmp/paseo-src/$app_dir" /tmp/paseo-app; \
    cp -r "$app_dir/docker/base/rootfs" /tmp/rootfs

RUN set -eux; \
    cd -P /tmp/paseo-app; \
    if [ -n "${PASEO_VERSION:-}" ]; then \
      test "$(node -p "require('./package.json').version")" = "${PASEO_VERSION}"; \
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
    mkdir -p /tmp/paseo-packs; \
    npm pack --workspace=@getpaseo/highlight --pack-destination /tmp/paseo-packs; \
    npm pack --workspace=@getpaseo/relay --pack-destination /tmp/paseo-packs; \
    npm pack --workspace=@getpaseo/protocol --pack-destination /tmp/paseo-packs; \
    npm pack --workspace=@getpaseo/client --pack-destination /tmp/paseo-packs; \
    npm pack --workspace=@amble/plugin --pack-destination /tmp/paseo-packs; \
    plugin_version="$(node -p "require('./packages/plugin/package.json').version")"; \
    node -e 'const fs=require("node:fs"); const file="packages/server/package.json"; const pkg=JSON.parse(fs.readFileSync(file,"utf8")); pkg.dependencies["@getpaseo/plugin"]="file:/tmp/paseo-packs/amble-plugin-"+process.argv[1]+".tgz"; fs.writeFileSync(file, JSON.stringify(pkg,null,2)+"\n");' "$plugin_version"; \
    if [ "${INCLUDE_WEB_UI}" = "false" ]; then \
      npm run build:clean --workspace=@getpaseo/server; \
      npm pack --ignore-scripts --workspace=@getpaseo/server --pack-destination /tmp/paseo-packs; \
    else \
      npm pack --workspace=@getpaseo/server --pack-destination /tmp/paseo-packs; \
    fi; \
    npm pack --workspace=@getpaseo/cli --pack-destination /tmp/paseo-packs

FROM ${NODE_IMAGE}

ENV HOME=/home/paseo \
    PASEO_HOME=/home/paseo/.paseo \
    PASEO_LISTEN=0.0.0.0:6767 \
    PASEO_WEB_UI_ENABLED=true \
    PASEO_LOG_FORMAT=json \
    PASEO_LOG_LEVEL=info \
    CLAUDE_CONFIG_DIR=/home/paseo/.claude \
    CODEX_HOME=/home/paseo/.codex \
    XDG_CONFIG_HOME=/home/paseo/.config \
    XDG_DATA_HOME=/home/paseo/.local/share \
    XDG_STATE_HOME=/home/paseo/.local/state \
    XDG_CACHE_HOME=/home/paseo/.cache \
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

COPY --from=source-pack /tmp/paseo-packs /tmp/paseo-packs
RUN set -eux; \
	npm install -g /tmp/paseo-packs/*.tgz; \
    rm -rf /tmp/paseo-packs; \
    npm cache clean --force; \
    server_entry="$(npm root -g)/@getpaseo/server/dist/scripts/supervisor-entrypoint.js"; \
    test -f "$server_entry"; \
    printf '%s\n' "$server_entry" > /etc/paseo-server-entry; \
    node --check "$server_entry"

RUN set -eux; \
    existing_group="$(getent group 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_group" ] && [ "$existing_group" != "paseo" ]; then \
      groupmod --new-name paseo "$existing_group"; \
    elif [ -z "$existing_group" ]; then \
      groupadd --gid 1000 paseo; \
    fi; \
    existing_user="$(getent passwd 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_user" ] && [ "$existing_user" != "paseo" ]; then \
      usermod --login paseo --gid paseo --home /home/paseo --shell /bin/bash "$existing_user"; \
    elif [ -z "$existing_user" ]; then \
      useradd --uid 1000 --gid paseo --create-home --home-dir /home/paseo --shell /bin/bash paseo; \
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
    chown -R paseo:paseo /home/paseo /workspace

COPY --from=source-pack /tmp/rootfs/ /
RUN chmod +x /usr/local/bin/paseo-docker-entrypoint

WORKDIR /workspace

EXPOSE 6767
VOLUME ["/home/paseo"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const listen=process.env.PASEO_LISTEN||'0.0.0.0:6767'; const m=listen.match(/:(\\d+)$/); const port=m?Number(m[1]):6767; require('http').get({hostname:'127.0.0.1',port,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/paseo-docker-entrypoint"]
