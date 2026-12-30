#!/bin/bash
# The installation, the crossing from Python and the update, proved in containers of their own.
#
#   packaging/proof/run.sh                       # every scenario, with and without systemd
#   packaging/proof/run.sh crossing:systemd      # one: install, crossing, failure or update
#
# The Python version is the tag `v1.1.0`, its last: the clone needs the history and the tags.
# What the test suites cannot see: install.sh as a stranger runs it, two versions of a program
# taking turns on one board, a daemon that dies once in use. The commit under test is what the
# working tree holds; nothing is published, and nothing outside the containers is written but
# a temporary directory. `docker`, `pnpm install` done, and some three minutes.
set -euo pipefail

root="$(cd -P "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'docker ps -q --filter "label=ponos-proof=$$" | xargs -r docker rm -f >/dev/null; rm -rf "$work"' EXIT
trap 'exit 1' INT TERM
who=(-c user.name=proof -c user.email=proof@example.invalid -c commit.gpgsign=false)

echo "==> The versions: a good one, a newer one, two that fail"
git clone --quiet --no-local "$root" "$work/repo"
# The working tree over it: what is tested is what is about to be committed.
(cd "$root" && git ls-files -co --exclude-standard -z | while IFS= read -r -d '' file; do [ -e "$file" ] && printf '%s\0' "$file"; done \
    | tar -cf - --null -T -) | tar -xf - -C "$work/repo"
(cd "$root" && git ls-files -d -z) | (cd "$work/repo" && xargs -0 -r rm -f)
cd "$work/repo"
git "${who[@]}" add -A
git "${who[@]}" commit --quiet --allow-empty -m "The commit under test"
git checkout --quiet -B main
# The last version in Python, with the installer it was published with.
git show v1.1.0:install.sh >"$work/python-install.sh"
# The releases already out on Node would take the numbers of the proof, or pass for the newest.
git tag --list | { grep -E '^[0-9]+\.[0-9]+\.[0-9]+' || true; } | xargs -r git tag -d >/dev/null
node "$root/scripts/pack.mjs" --out "$work/packed" --version 2.0.0

# archive <name> <version>: what is in $work/unpacked, under that number and the commit at hand.
archive() {
    git "${who[@]}" commit --quiet --allow-empty -m "Release $2"
    git tag "$2"
    node -e '
const { readFileSync, writeFileSync } = require("node:fs"), [, path, version, commit, copy] = process.argv
const said = { ...JSON.parse(readFileSync(path, "utf8")), version, commit }
for (const to of [path, copy]) writeFileSync(to, JSON.stringify(said, null, 2))' \
        "$work/unpacked/ponos/release.json" "$2" "$(git rev-parse HEAD)" "$work/$1.json"
    tar -czf "$work/$1.tar.gz" -C "$work/unpacked" ponos
    (cd "$work" && sha256sum "$1.tar.gz" >"$1.tar.gz.sha256")
    mkdir -p "$work/releases/$2"
    cp "$work/$1.tar.gz" "$work/releases/$2/ponos-$2.tar.gz"
    cp "$work/$1.tar.gz.sha256" "$work/releases/$2/ponos-$2.tar.gz.sha256"
}
fresh() { rm -rf "$work/unpacked"; mkdir -p "$work/unpacked/ponos"; tar -xzf "$work"/packed/*.tar.gz -C "$work/unpacked/ponos" --strip-components=1; }

fresh; archive good 2.0.0
git clone --quiet --bare . "$work/repo.git"
fresh; archive newer 2.0.1
git clone --quiet --bare . "$work/repo-newer.git"
# What a merge gives, which the stable channel must not see; then one whose archive is not out.
fresh; archive micro 2.0.2-next.1
git "${who[@]}" commit --quiet --allow-empty -m "Release 2.0.2-next.2"
git tag 2.0.2-next.2
git clone --quiet --bare . "$work/repo-micro.git"
# Its console never comes up: the copy of the board says so.
fresh; echo 'process.exit(1)' >"$work/unpacked/ponos/node_modules/@ponos/console/server.js"; archive broken 2.0.2
git clone --quiet --bare . "$work/repo-broken.git"
# It passes every trial, and its daemon dies once in use: what only the real start shows.
fresh; sed -i '1a if (process.argv[2] === "daemon") process.exit(1)' "$work/unpacked/ponos/dist/main.js"; archive failing 2.0.3

node_version="$(sed -n 's/^version //p' packaging/node.txt)"
case "$(uname -m)" in aarch64 | arm64) machine=arm64 ;; *) machine=x64 ;; esac
mkdir -p "$work/node/v$node_version"
curl -fsSL -o "$work/node/v$node_version/node-v$node_version-linux-$machine.tar.gz" \
    "${PONOS_NODE_MIRROR:-https://nodejs.org/dist}/v$node_version/node-v$node_version-linux-$machine.tar.gz"
chmod -R a+rX "$work"

echo "==> The machines"
docker build --quiet -t ponos-proof "$root/packaging/proof" >/dev/null
docker build --quiet -t ponos-proof-python --build-arg PYTHON="python3 python3-venv" "$root/packaging/proof" >/dev/null

scenario() {
    local what="${1%%:*}" services="${1#*:}" image=ponos-proof name="ponos-proof-$$-${1//:/-}" code=0
    case "$what" in crossing | failure) image=ponos-proof-python ;; esac
    # The public address of the repository leads to the one of the proof, in the container alone.
    local setup='git config --system --add safe.directory "*"
runuser -u ponos -- git config --global url."file:///proof/repo.git".insteadOf https://github.com/hermez-agency/ponos.git'
    local options=(--rm --detach --name "$name" --label "ponos-proof=$$" --volume "$work:/proof:ro") command=(sleep infinity)
    [ "$services" = systemd ] && options+=(--privileged --cgroupns=private) && command=(/sbin/init)
    docker run "${options[@]}" "$image" "${command[@]}" >/dev/null
    {
        docker exec --workdir / --env HOME=/home/ponos "$name" sh -c "$setup"
        if [ "$services" = systemd ]; then
            docker exec "$name" sh -c 'for _ in $(seq 60); do systemctl is-system-running 2>/dev/null | grep -Eq "running|degraded" && break; sleep 0.5; done; loginctl enable-linger ponos; sleep 1'
            docker exec "$name" su - ponos -c 'export XDG_RUNTIME_DIR=/run/user/$(id -u); exec bash /proof/repo/packaging/proof/inside.sh '"$what"
        else
            docker exec "$name" su - ponos -c "exec bash /proof/repo/packaging/proof/inside.sh $what"
        fi
    } >"$work/$name.log" 2>&1 || code=$?
    docker rm --force "$name" >/dev/null 2>&1 || true
    if [ "$code" = 0 ]; then echo "✓ $1"; else echo "✗ $1"; sed 's/^/    /' "$work/$name.log"; fi
    [ -z "${PROOF_LOGS:-}" ] || cp "$work/$name.log" "$PROOF_LOGS/${1//:/-}.log"
    return "$code"
}

echo "==> The scenarios"
wanted=("$@")
[ "$#" -gt 0 ] || wanted=(install:background install:systemd crossing:background crossing:systemd failure:background failure:systemd update:background update:systemd)
running=()
for one in "${wanted[@]}"; do scenario "$one" & running+=($!); done
failed=0
for pid in "${running[@]}"; do wait "$pid" || failed=$((failed + 1)); done
[ "$failed" = 0 ] || { echo "$failed scenario(s) failed" >&2; exit 1; }
echo "every scenario passes"
