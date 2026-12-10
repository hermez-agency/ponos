# A spike, not Ponos's image: does a browser an AI drives, that a person can
# take over, hold together inside one container? See README.md next to it for
# what was measured and what it changes in the plan.
#
# Debian's Chromium rather than Playwright's download or Google Chrome: it is
# a distribution package (security updates with apt, amd64 and arm64 alike),
# and Playwright MCP drives it through --executable-path. TigerVNC's Xvnc is
# the X server and the VNC server at once — one process instead of Xvfb plus
# x11vnc scraping it — and it only listens to localhost: the person comes in
# through websockify and noVNC, never through a VNC port.

FROM node:22-bookworm-slim AS node

FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    HOME=/home/ponos \
    DISPLAY=:1 \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl tini procps \
      chromium fonts-liberation fonts-dejavu-core fonts-noto-color-emoji \
      tigervnc-standalone-server tigervnc-tools \
      xfce4-session xfwm4 xfce4-panel xfdesktop4 xfce4-terminal xfce4-settings thunar \
      dbus-x11 at-spi2-core xclip \
      novnc python3-websockify \
 && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && npm install -g @playwright/mcp@0.0.86 \
 && npm cache clean --force

RUN useradd --create-home --uid 1000 --shell /bin/bash ponos \
 && mkdir -p /data/profiles \
 && chown -R ponos:ponos /data /home/ponos

COPY start.sh mcp.sh browser.sh /opt/spike/
COPY playwright-mcp.json /opt/spike/playwright-mcp.json
COPY --chown=ponos:ponos desktop/ /home/ponos/Desktop/
COPY --chown=ponos:ponos desktop/ /home/ponos/.local/share/applications/
RUN chmod 755 /opt/spike/start.sh /opt/spike/mcp.sh /opt/spike/browser.sh /home/ponos/Desktop/*.desktop

USER ponos
WORKDIR /home/ponos
# 6080: noVNC (websockify). 8931: Playwright MCP over HTTP, for a client
# outside the container. Publish both on 127.0.0.1 or a tailnet address only.
EXPOSE 6080 8931

ENTRYPOINT ["tini", "-g", "--", "/opt/spike/start.sh"]
