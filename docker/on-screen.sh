#!/bin/sh
# `on-screen.sh <command>`: the command, once the screen is there. supervisord
# starts its programs together, priorities only order them: a desktop that
# beats Xvnc to the display comes up as a session with no window manager, no
# panel and no error — and stays so, since it never exits.
set -eu

number=${DISPLAY#:}
tries=0
until [ -S "/tmp/.X11-unix/X${number}" ]; do
    tries=$((tries + 1))
    [ "$tries" -gt 100 ] && { echo "on-screen: no display $DISPLAY after 10 s" >&2; exit 1; }
    sleep 0.1
done
exec "$@"
