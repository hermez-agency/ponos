#!/bin/bash
# The same profile, opened by a person from the desktop — to sign in, or to
# get past a captcha. Same password store as Playwright (basic): cookies
# written by one are read by the other. One profile, one user at a time: while
# this window is open, a session asking for the profile is refused.
exec chromium --user-data-dir="/data/profiles/${1:-${PROFILE:-test}}" \
  --password-store=basic --no-sandbox --test-type --start-maximized \
  --no-first-run --no-default-browser-check "${@:2}"
