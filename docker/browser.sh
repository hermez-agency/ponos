#!/bin/sh
# `ponos-browser <profile>`: the same profile a session drives, opened by a
# person from the desktop — to sign in, or to get past a captcha. The same
# password store as Playwright (basic): cookies written by one are read by the
# other. Close the window with its × when done: Chromium writes its cookies on
# the way out, about every thirty seconds otherwise. While a session holds the
# profile, this opens a window in the session's own browser.
set -eu

profile=${1:?usage: ponos-browser <profile>}
shift
case $profile in
    */* | .*) echo "ponos-browser: $profile is not a profile name" >&2; exit 2 ;;
esac

exec chromium --user-data-dir="${PONOS_PROFILES:-/data/profiles}/$profile" \
    --password-store=basic --no-sandbox --test-type --start-maximized \
    --no-first-run --no-default-browser-check "$@"
