#!/bin/sh
# `ponos-browser-mcp <profile>`: Playwright MCP on one browser profile, shown on
# the container's screen — never headless: a headless browser is easier to
# detect, and a person watching through noVNC would see nothing. Over stdio, one
# server per session, which closes the browser when it leaves: an HTTP server a
# session forgot keeps the profile, and refuses everybody else until it is
# restarted (notes/essai-navigateur-conteneur-2026-12.md).
#
# One profile, one user at a time: Chromium locks its folder, and a second
# server, or a window a person opened, is refused at once with "Browser is
# already in use". The options are in playwright-mcp.json beside this script;
# `viewport: null` keeps the page the size of the maximised window. The proxy,
# when compose.yaml gives one, is Playwright MCP's own PLAYWRIGHT_MCP_PROXY_SERVER,
# read from the environment by this server and by the sessions' alike.
set -eu

profile=${1:?usage: ponos-browser-mcp <profile> [playwright-mcp options]}
shift
case $profile in
    */* | .*) echo "ponos-browser-mcp: $profile is not a profile name" >&2; exit 2 ;;
esac

exec playwright-mcp \
    --config /app/docker/playwright-mcp.json \
    --user-data-dir "${PONOS_PROFILES:-/data/profiles}/$profile" \
    --output-dir "/tmp/playwright-mcp/$profile" \
    "$@"
