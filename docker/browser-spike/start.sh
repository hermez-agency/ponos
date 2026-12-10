#!/bin/bash
# The screen, the desktop on it, the door for a person (noVNC), and — when
# MCP_PORT is set — a Playwright MCP server for a client outside the
# container. Whatever dies, the container stops: tini and the restart policy
# do the rest.
set -euo pipefail

geometry=${GEOMETRY:-1600x1000}

# A display left over by a stopped container: Xvnc refuses to start on it.
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1

# A Chromium killed with its container leaves its lock in the profile, named
# after the container's hostname. A new container has another one: Chromium
# then takes the profile for another computer's, opens a dialog on the screen
# and waits for a click — the MCP session hangs, with no error. Nothing runs
# Chromium yet at this point, so every lock left is stale.
rm -f /data/profiles/*/SingletonLock /data/profiles/*/SingletonCookie /data/profiles/*/SingletonSocket

Xvnc :1 -geometry "$geometry" -depth 24 -localhost -SecurityTypes None \
     -AlwaysShared -AcceptSetDesktopSize >/tmp/xvnc.log 2>&1 &
for _ in $(seq 50); do [ -S /tmp/.X11-unix/X1 ] && break; sleep 0.1; done

# The clipboard between the desktop and the noVNC panel goes through it.
vncconfig -nowin >/dev/null 2>&1 &
dbus-launch --exit-with-session startxfce4 >/tmp/xfce.log 2>&1 &
websockify --web /usr/share/novnc 6080 localhost:5901 >/tmp/websockify.log 2>&1 &

if [ -n "${MCP_PORT:-}" ]; then
  /opt/spike/mcp.sh --port "$MCP_PORT" --host 0.0.0.0 --allowed-hosts '*' \
    >/tmp/mcp-http.log 2>&1 &
fi

wait -n
