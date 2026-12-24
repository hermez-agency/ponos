#!/bin/sh
# `ponos-browser <profile>`: the same profile a session drives, opened by a
# person from the desktop — to sign in, or to get past a captcha. The same
# password store as Playwright (basic): cookies written by one are read by the
# other. Close the window with its × when done: Chromium writes its cookies on
# the way out, about every thirty seconds otherwise. While a session holds the
# profile, this opens a window in the session's own browser.
#
# Through the same proxy as the sessions' browsers when compose.yaml gives one
# (PLAYWRIGHT_MCP_PROXY_SERVER, Tailscale's SOCKS server): a site sees one
# address, whoever drives the profile. WebRTC is held to the proxy too, so that
# a page cannot learn the server's own address over UDP.
set -eu

profile=${1:?usage: ponos-browser <profile>}
shift
case $profile in
    */* | .*) echo "ponos-browser: $profile is not a profile name" >&2; exit 2 ;;
esac

# Its socket under /tmp, whatever TMPDIR this was started with: opened from a
# session, that one is too long for a socket's path, and Chromium does not start.
export TMPDIR=/tmp

exec chromium --user-data-dir="${PONOS_PROFILES:-/data/profiles}/$profile" \
    --password-store=basic --no-sandbox --test-type --start-maximized \
    --no-first-run --no-default-browser-check \
    --force-webrtc-ip-handling-policy=disable_non_proxied_udp \
    ${PLAYWRIGHT_MCP_PROXY_SERVER:+"--proxy-server=$PLAYWRIGHT_MCP_PROXY_SERVER"} "$@"
