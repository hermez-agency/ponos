#!/bin/bash
# The crossing and the way back, rehearsed on a copy of this account's own board.
#
#   packaging/proof/rehearsal.sh                 # what this checkout holds, committed
#   PONOS_PAGES=<directory> packaging/proof/rehearsal.sh   # and keep what each console answered
#
# `run.sh` proves the road on boards made up for it; this one says whether *this* board takes
# it: its size, its history, whatever a year of versions left in it. The installation is only
# read, through SQLite's own backup, while it goes on working.
#
# **A daemon runs on the copy, so the copy must reach nothing**: it holds real tickets, a
# validated one it would merge, the chats it writes to. The container is taken off the network
# before the copy goes in, and has neither `gh` nor `claude`. The Python version is installed
# and the build's tools fetched while it still has one; the crossing then builds offline, by
# the very command an installation that follows `main` is given: `ponos update --node`.
#
# The copy, vault included, is in that container and in a private directory, both gone at the
# end. `docker` and `python3`, two or three minutes.
set -euo pipefail

root="$(cd -P "$(dirname "$0")/../.." && pwd)"
state="${XDG_STATE_HOME:-$HOME/.local/state}/ponos"
config="${XDG_CONFIG_HOME:-$HOME/.config}/ponos"
work="$(mktemp -d)"
name="ponos-rehearsal-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
trap 'exit 1' INT TERM
[ -f "$state/ponos.db" ] || { echo "no board in $state" >&2; exit 1; }

echo "==> The copy, read while Ponos works"
mkdir -p "$work/copy/state" "$work/copy/config" "$work/proof"
python3 - "$state" "$work/copy/state" <<'PY'
import sqlite3, sys
from pathlib import Path
source, target = map(Path, sys.argv[1:])
for name in ("ponos.db", "vault.db"):
    if (source / name).exists():
        reading = sqlite3.connect(f"{(source / name).as_uri()}?mode=ro", uri=True)
        with sqlite3.connect(target / name) as writing:
            reading.backup(writing)
# As `ponos pause` leaves it: the sessions going now have neither process nor folder over there.
with sqlite3.connect(target / "ponos.db") as board:
    board.execute("UPDATE tickets SET status = 'paused' WHERE id IN (SELECT ticket FROM sessions)")
    for held in ("sessions", "claims"):
        board.execute(f"DELETE FROM {held}")
PY
for file in config.toml vault.key; do [ ! -f "$config/$file" ] || cp "$config/$file" "$work/copy/config/"; done
ls -lh "$work/copy/state" | awk 'NR > 1 { print "  " $9, $5 }'

echo "==> The version: $(git -C "$root" log -1 --format='%h %s')"
[ -z "$(git -C "$root" status --porcelain --untracked-files=no)" ] || echo "  ! what is not committed is left out"
git clone --quiet --bare "$root" "$work/proof/repo.git"
# The branch this installation follows, before and after: the last Python, then this commit.
git -C "$work/proof/repo.git" update-ref refs/heads/main "$(git -C "$root" rev-parse 'v1.1.0^{commit}')"
git -C "$work/proof/repo.git" update-ref refs/heads/next "$(git -C "$root" rev-parse HEAD)"
git -C "$work/proof/repo.git" symbolic-ref HEAD refs/heads/main
cp "$root/packaging/proof/rehearse.sh" "$root/packaging/proof/compare.py" "$work/proof/"
chmod 755 "$work" && chmod -R a+rX "$work/proof" && chmod 700 "$work/copy"

echo "==> The machine"
docker build --quiet -t ponos-proof-python --build-arg PYTHON="python3 python3-venv" "$root/packaging/proof" >/dev/null
docker run --rm --detach --name "$name" --privileged --cgroupns=private --volume "$work/proof:/proof:ro" ponos-proof-python /sbin/init >/dev/null
inside() { docker exec "$name" su - ponos -c 'export XDG_RUNTIME_DIR=/run/user/$(id -u); exec bash /proof/rehearse.sh '"$1"; }
docker exec "$name" sh -c 'for _ in $(seq 60); do systemctl is-system-running 2>/dev/null | grep -Eq "running|degraded" && break; sleep 0.5; done
loginctl enable-linger ponos; sleep 1; git config --system --add safe.directory "*"
runuser -u ponos -- git config --global url."file:///proof/repo.git".insteadOf https://github.com/hermez-agency/ponos.git'
# This machine's own time: a recurrence is due at an hour of it.
zone="$(readlink -f /etc/localtime)"
docker exec "$name" mkdir -p "$(dirname "$zone")"
docker cp --quiet "$zone" "$name:$zone" && docker exec "$name" ln -sf "$zone" /etc/localtime
inside install
git -C "$work/proof/repo.git" update-ref refs/heads/main refs/heads/next
chmod -R a+rX "$work/proof"

docker network disconnect bridge "$name"
! docker exec "$name" curl -sS -m 5 -o /dev/null https://github.com 2>/dev/null || { echo "the container still reaches the network" >&2; exit 1; }
echo "  ✓ the container reaches nothing any more: the copy goes in"
tar -cf - -C "$work" copy | docker exec -i "$name" sh -c 'tar -xf - -C /home/ponos && chown -R ponos:ponos /home/ponos/copy'
code=0
inside rehearse || code=$?
if [ -n "${PONOS_PAGES:-}" ]; then
    mkdir -p "$PONOS_PAGES" && chmod 700 "$PONOS_PAGES"
    docker exec "$name" tar -cf - -C /home/ponos pages | tar -xf - -C "$PONOS_PAGES"
fi
exit "$code"
