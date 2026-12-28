#!/bin/bash
# The passage of a container, proved: the volumes of the Python image given to the Node one.
#
#   packaging/proof/image.sh
#   NODE_IMAGE=ponos:ci packaging/proof/image.sh   # an image built already
#
# What compose does when a tag changes: a new container on the same volumes. An image that
# does not work leaves them as they were, the good one takes them over with nothing lost, and
# the tag from before still opens them. The Python image is
# the last one published. `docker` alone, two minutes once the images are there.
set -euo pipefail

root="$(cd -P "$(dirname "$0")/../.." && pwd)"
name="ponos-proof-image-$$"
data="$name-data"
broken="$name:broken"
trap 'docker rm -f "$name" >/dev/null 2>&1; docker volume rm "$data" >/dev/null 2>&1; docker image rm "$broken" >/dev/null 2>&1 || true' EXIT
trap 'exit 1' INT TERM

say()   { printf '\n==> %s\n' "$1"; }
wrong() { printf '\n✗ %s\n' "$1" >&2; docker logs --tail 60 "$name" >&2 2>&1 || true; exit 1; }
good()  { printf '  ✓ %s\n' "$1"; }
is()    { [ "$1" = "$2" ] || wrong "$3: « $1 », expected « $2 »"; good "$3"; }

say "The images"
python="${PYTHON_IMAGE:-ghcr.io/hermez-agency/ponos:1.1.0}"
node="${NODE_IMAGE:-ponos-node:proof}"
docker image inspect "$python" >/dev/null 2>&1 || docker pull --quiet "$python" >/dev/null
if [ -z "${NODE_IMAGE:-}" ]; then
    archive="dist/$(cd "$root/dist" 2>/dev/null && ls -t ponos-*.tar.gz 2>/dev/null | head -1 || true)"
    [ "$archive" != dist/ ] || { echo "first: node scripts/pack.mjs" >&2; exit 1; }
    docker build --quiet -t "$node" --build-arg ARCHIVE="$archive" "$root" >/dev/null
fi
# One whose console never comes up, and that says it is another version.
docker build --quiet -t "$broken" - >/dev/null <<EOF
FROM $node
USER root
RUN echo 'process.exit(1)' > /app/node_modules/@ponos/console/server.js \
 && sed -i 's/"commit": "[0-9a-f]*"/"commit": "$(printf 'b%.0s' $(seq 40))"/' /app/release.json
USER ponos
EOF

# start <image>: the container compose would make in the place of the one before.
start() {
    docker rm -f "$name" >/dev/null 2>&1 || true
    docker run --detach --name "$name" --label ponos-proof=image --volume "$data:/data" "$1" >/dev/null
}
healthy() {
    for _ in $(seq 90); do
        docker exec "$name" curl -fsS -m 2 http://127.0.0.1:8787/healthz >/dev/null 2>&1 && { good "the console answers"; return; }
        sleep 1
    done
    wrong "the console does not answer"
}
# The volume read by neither version: what Python's sqlite finds in the file.
on_volume() { docker run --rm --interactive --volume "$data:/data" --entrypoint "$1" "$python" "${@:2}"; }
contents() {
    on_volume python3 - <<'PY'
import hashlib, sqlite3
base = sqlite3.connect("/data/state/ponos/ponos.db")
said = [row for table in ("tickets", "ticket_comments", "board_pages", "history", "memories")
        for row in sorted(map(repr, base.execute(f"SELECT * FROM {table}")))]
print(base.execute("PRAGMA integrity_check").fetchone()[0], len(said), hashlib.sha256("\n".join(said).encode()).hexdigest()[:16])
PY
}
secret() { docker exec "$name" ponos vault list | grep -q "$1" || wrong "the vault has lost $1"; good "the vault opens, $1 in it"; }

say "The Python image, on a new volume, with something to lose"
start "$python"
healthy
docker exec --interactive --env PYTHONPATH=/app/src "$name" python3 - <<'PY'
from ponos import tickets
for number in range(40):
    made = tickets.create(f"Ticket {number} — é à ü", status="draft", mission=f"Mission {number}\n\n- un\n- deux")
    tickets.comment(made.id, f"Une remarque sur le ticket {number}")
PY
docker exec "$name" sh -c 'printf a-secret-value | ponos vault set PROOF_TOKEN --all-projects' >/dev/null
docker stop "$name" >/dev/null
before=$(contents)
config=$(on_volume sha256sum /data/config/ponos/config.toml)
good "40 tickets, 40 comments, one secret: $before"

say "A Node image that does not work"
start "$broken"
for _ in $(seq 60); do docker logs "$name" 2>&1 | grep -q "nothing was changed on it" && break; sleep 1; done
docker logs "$name" 2>&1 | grep -q "put back the tag" || wrong "it does not say what to do"
good "it stops, and says to put the tag back"
is "$(contents)" "$before" "the board is the same"
is "$(on_volume sha256sum /data/config/ponos/config.toml)" "$config" "and so is the configuration"
start "$python"
healthy
docker stop "$name" >/dev/null

say "The Node image"
start "$node"
healthy
is "$(docker exec "$name" ps -eo args= | grep -c 'main.js daemon')" 1 "one daemon runs"
is "$(docker exec "$name" ps -eo args= | grep -c 'python.*-m ponos' || true)" 0 "and nothing of the Python one"
is "$(contents)" "$before" "the board is the same"
secret PROOF_TOKEN
docker exec "$name" test -s /data/state/ponos/backups/before-node/ponos.db || wrong "no copy was kept"
good "with a copy of what Python left"
docker exec "$name" ponos doctor >"${TMPDIR:-/tmp}/$name.doctor" 2>&1 || true
grep -q 'Chromium starts\.' "${TMPDIR:-/tmp}/$name.doctor" || { cat "${TMPDIR:-/tmp}/$name.doctor"; wrong "the browser does not start"; }
rm "${TMPDIR:-/tmp}/$name.doctor"
good "the sessions' browser starts"
docker exec "$name" sh -c 'printf another | ponos vault set WRITTEN_ON_NODE --all-projects' >/dev/null
first=$(on_volume python3 -c 'import sqlite3; print(sqlite3.connect("/data/state/ponos/ponos.db").execute("SELECT id FROM tickets ORDER BY id").fetchone()[0])')
docker exec "$name" ponos edit "$first" --title "Changé sous Node" >/dev/null
docker restart "$name" >/dev/null
healthy
is "$(docker logs "$name" 2>&1 | grep -c 'trying this image')" 1 "the image is tried once, not at every start"
docker stop "$name" >/dev/null
after=$(contents)
[ "$after" != "$before" ] || wrong "the edit changed nothing"

say "Back to the Python image"
start "$python"
healthy
is "$(contents)" "$after" "what was done on Node is kept"
secret PROOF_TOKEN
secret WRITTEN_ON_NODE

printf '\nthe passage of the image is as it should be.\n'
