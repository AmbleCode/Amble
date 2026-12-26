# The daemon image with agent CLIs, so a new server works on first run.
# Versions follow the pins in packages/server/src/features/providers/provider-install/recipes.ts.
ARG BASE_IMAGE=amble-daemon:local
FROM ${BASE_IMAGE}

USER root
# Codex (Apache-2.0) and OpenCode (MIT) ship in the image.
# OpenCode writes to HOME while installing. Point HOME and the XDG folders elsewhere so no
# root-owned files are left where the daemon user needs to write.
RUN export HOME=/tmp/h XDG_CONFIG_HOME=/tmp/h XDG_DATA_HOME=/tmp/h XDG_STATE_HOME=/tmp/h XDG_CACHE_HOME=/tmp/h \
    && npm install -g @openai/codex@0.154.0 @opencode/cli@2.1.2 \
    && npm cache clean --force && rm -rf /tmp/h

# Claude Code installs on first start; see the entrypoint.
ENV AMBLE_INSTALL_CLAUDE_CODE=true \
    CLAUDE_CODE_VERSION=2.1.354 \
    PATH=$PATH:/home/paseo/.local/amble-cli/bin
