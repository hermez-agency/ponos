#!/bin/sh
# What the container does before anything else: prove that this image opens this volume.
#
# A container has no version to keep beside another, and nobody at its terminal: the image
# has replaced the one before. So the first start of each image tries it on a copy of the
# board (dist/trial.js), and one that fails stops there, with the volumes as they were: the
# tag that ran before runs again. The first time it finds a board the Python image wrote, it
# also leaves a copy of the databases and the configuration, in backups/before-node.
#
# Then docker/entrypoint.sh, as ever. A command given to the container is run without this.
set -eu
umask 077

state="${XDG_STATE_HOME:-$HOME/.local/state}/ponos"
seen="$state/image"
this="$(sed -n 's/.*"commit": "\([0-9a-f]*\)".*/\1/p' /app/release.json)"

if [ "$#" -eq 0 ] && [ -f "$state/ponos.db" ] && [ "$(cat "$seen" 2>/dev/null || true)" != "$this" ]; then
    echo "ponos: trying this image on a copy of the board"
    set -- /app/dist/trial.js
    [ -f "$seen" ] || { mkdir -p "$state/backups"; set -- "$@" --backup "$state/backups/before-node"; }
    if ! node "$@"; then
        echo "ponos: this image does not work on this volume, and nothing was changed on it." >&2
        echo "ponos: put back the tag that ran before in the compose file, then: docker compose up -d" >&2
        # Not started again at once, over and over: whoever looks finds the reason in the log.
        sleep 30
        exit 1
    fi
    set --
fi
if [ "$#" -eq 0 ]; then
    mkdir -p "$state"
    printf '%s\n' "$this" > "$seen"
fi
umask 022
exec /app/docker/entrypoint.sh "$@"
