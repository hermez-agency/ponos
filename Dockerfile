# Ponos in a container — another way to install it, not another program.
#
# The runner is the same Python and the same packages (requirements.txt); what
# the image adds is what install.sh would have found on the machine — git, gh,
# Node and Claude Code — and what the machine's desktop gave the sessions: a
# browser a person can take over. The console is not built here: it is
# committed, built, in src/ponos/web/static.
#
# The browser is Debian's Chromium, driven by Playwright MCP (`@playwright/mcp`,
# pinned) through `ponos-browser-mcp <profile>`, shown on a screen of its own —
# never headless — with an XFCE desktop around it and noVNC to see it from a
# browser. Debian's rather than Playwright's download or Google Chrome: a
# distribution package, updated by apt, on amd64 and arm64 alike. What the
# spike measured and why these options: notes/essai-navigateur-conteneur-2026-12.md.
# The sessions reach it as `browser-<profile>` servers (profiles.py), started by
# PONOS_PLAYWRIGHT_MCP with the same options as `ponos-browser-mcp`.
# Bookworm, as the spike was: the packages and versions it validated.
#
# Everything that has to outlive the container is on a volume
# (compose.yaml): /data (XDG_CONFIG_HOME and XDG_STATE_HOME — the
# configuration, the board, the logs, the vault, the attachments, the worktrees,
# gh's sign-in and git's global configuration), /data/profiles (the browser
# profiles), /workspace (the clones), ~/.claude (Claude Code's sign-in and
# sessions), ~/.ssh and ~/.cache (npm's cache among others). Nothing in it knows
# a user's name or home: HOME, the XDG directories and CLAUDE_CONFIG_DIR say
# where everything is.
#
# PONOS_CONTAINER tells the runner where it is: no systemd, no auto-update — a
# new version is a new image — and a console that listens to the network behind
# an installation code. See guide/server.md, "Docker".

FROM node:22-bookworm-slim AS node

# The Docker client and its compose plugin, for the projects whose tests start
# a database or a stack: static binaries, talking to compose.yaml's `docker`
# service (docker:dind) through DOCKER_HOST — never to the host's socket.
FROM docker:29-cli AS docker

FROM python:3.13-slim-bookworm

# The user the runner is: never root, Claude Code refuses bypassPermissions to
# root. Its numbers can follow a host's, for a bind mount instead of a volume.
ARG PONOS_UID=1000
ARG PONOS_GID=1000

ENV PONOS_CONTAINER=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app/src \
    DEBIAN_FRONTEND=noninteractive \
    HOME=/home/ponos \
    XDG_CONFIG_HOME=/data/config \
    XDG_STATE_HOME=/data/state \
    CLAUDE_CONFIG_DIR=/home/ponos/.claude \
    DISABLE_AUTOUPDATER=1 \
    npm_config_cache=/home/ponos/.cache/npm \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    DISPLAY=:1 \
    PONOS_PROFILES=/data/profiles \
    PONOS_BROWSER_PROFILES=default \
    PONOS_PLAYWRIGHT_MCP="playwright-mcp --config /app/docker/playwright-mcp.json"

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git openssh-client tini procps supervisor \
      chromium fonts-liberation fonts-dejavu-core fonts-noto-color-emoji \
      tigervnc-standalone-server tigervnc-tools \
      xfce4-session xfwm4 xfce4-panel xfdesktop4 xfce4-terminal xfce4-settings thunar \
      dbus-x11 at-spi2-core xclip \
      novnc python3-websockify \
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
      -o /usr/share/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
      > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-compose \
     /usr/local/libexec/docker/cli-plugins/docker-compose
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && npm install -g --cache /tmp/npm @anthropic-ai/claude-code @playwright/mcp@0.0.86 \
 && rm -rf /tmp/npm

# The directories the volumes mount on exist, owned by the user, so a fresh
# named volume starts out writable by it. ~/.config/gh among them for the
# Dokploy template, which still mounts a volume there: gh itself writes under
# XDG_CONFIG_HOME, on /data.
RUN groupadd --gid "$PONOS_GID" ponos \
 && useradd --create-home --uid "$PONOS_UID" --gid "$PONOS_GID" --shell /bin/bash ponos \
 && mkdir -p /data/config /data/state /data/profiles /workspace \
      /home/ponos/.claude /home/ponos/.ssh /home/ponos/.cache/npm /home/ponos/.config/gh \
      /home/ponos/Desktop \
 && chmod 700 /home/ponos/.ssh \
 && chown -R ponos:ponos /data /workspace /home/ponos

# What the code imports beyond the standard library — httpx for the runner,
# FastAPI and uvicorn for the console, and what they pull in, with their
# hashes — into the image's own Python: a container is never updated in place,
# so there is no per-version environment to make (see environment.py).
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --disable-pip-version-check --require-hashes -r /app/requirements.txt

COPY src /app/src
COPY config.example.toml /app/config.example.toml
COPY docker/entrypoint.sh docker/screen.sh docker/on-screen.sh docker/browser.sh docker/browser-mcp.sh \
     docker/supervisord.conf docker/playwright-mcp.json /app/docker/
COPY bin/ponos.in /app/bin/ponos.in
RUN sed -e "s|@APP_DIR@|/app|" -e "s|@PYTHON@|$(command -v python3)|" /app/bin/ponos.in \
      > /usr/local/bin/ponos \
 && ln -s /app/docker/browser.sh /usr/local/bin/ponos-browser \
 && ln -s /app/docker/browser-mcp.sh /usr/local/bin/ponos-browser-mcp \
 && chmod 755 /usr/local/bin/ponos /app/docker/entrypoint.sh /app/docker/screen.sh /app/docker/on-screen.sh \
      /app/docker/browser.sh /app/docker/browser-mcp.sh

USER ponos
WORKDIR /workspace
# The console. noVNC (6080) listens to the container's loopback only, unless
# PONOS_DESKTOP_HOST says otherwise; the VNC server never leaves it.
EXPOSE 8787

# The console answers: /healthz needs no key and says nothing else. A minute of
# grace, for a first start that writes its configuration and draws its token.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8787/healthz || exit 1

ENTRYPOINT ["tini", "-g", "--", "/app/docker/entrypoint.sh"]
