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

# A temporary folder of its own, short, whatever TMPDIR it was started with: a
# session's is too long for Chromium's socket and for Playwright's, and neither
# starts (`browser/`, in the daemon). Removed on the way out, hence no `exec`: the server is
# waited for, reads this script's input, and is told of its signals.
short=$(mktemp -d /tmp/ponos-browser.XXXXXX)
trap 'rm -rf "$short"' EXIT
exec 3<&0
TMPDIR=$short PWTEST_SOCKETS_DIR=$short playwright-mcp \
    --config /app/docker/playwright-mcp.json \
    --user-data-dir "${PONOS_PROFILES:-/data/profiles}/$profile" \
    --output-dir "/tmp/playwright-mcp/$profile" \
    "$@" <&3 3<&- &
server=$!
exec 3<&- </dev/null
trap 'kill -TERM "$server" 2>/dev/null || true' TERM INT HUP
code=0
wait "$server" || code=$?
# A signal ends the first wait before the server has closed its browser.
while kill -0 "$server" 2>/dev/null; do
    code=0
    wait "$server" || code=$?
done
exit "$code"
