# Amble bot desktop: a per-bot Linux desktop on Fly Machines.
#
# Build and push (needs a Fly token; not done in CI here):
#   docker build -t registry.fly.io/<app>:desktop app/docker/bot-desktop
#   docker push registry.fly.io/<app>:desktop
# Then pin the pushed digest in AMBLE_FLY_BOT_DESKTOP_IMAGE (registry.fly.io/<app>@sha256:...).
#
# Components (each a separate program in the image; none is linked into or shipped with Amble):
#   Node.js (MIT)  Xvfb / X.Org (MIT/X11)  fluxbox (MIT)  xdotool (BSD-3-Clause)
#   ImageMagick `import` (ImageMagick License, Apache-2.0-like)  Chromium (BSD-3-Clause)
# The base distribution and iptables carry GPL terms; they run as separate processes in a
# server-side image that Amble does not distribute. No VNC server is used (x11vnc and
# TigerVNC are GPL): frames are captured by the agent and sent over HTTPS.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      xvfb fluxbox xdotool imagemagick chromium fonts-dejavu-core fonts-wqy-zenhei fonts-noto-color-emoji ca-certificates iptables \
      libc-bin \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix \
 && useradd --create-home --shell /bin/bash bot

COPY agent.mjs /opt/amble/agent.mjs
COPY entrypoint.sh /opt/amble/entrypoint.sh
RUN chmod 0755 /opt/amble/entrypoint.sh

ENV LANG=C.UTF-8 LC_ALL=C.UTF-8 DISPLAY=:99 AMBLE_DESKTOP_PORT=8080 NODE_ENV=production
EXPOSE 8080
# Starts as root only to apply the egress policy, then drops to the unprivileged `bot` user.
ENTRYPOINT ["/opt/amble/entrypoint.sh"]
