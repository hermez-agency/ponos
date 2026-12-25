#!/bin/sh
# Give this version of Ponos the Node it runs on: `.node`, a link beside this file.
#
#   sh setup.sh        # says nothing and answers 0 once `.node/bin/node` runs
#
# Everything that puts a version on a machine runs it, before the version is put in
# use: install.sh, an update, and the last Python version when it hands over. The
# version of Node and its sums are in node.txt, which ships with the code tested on it:
# the machine's own node, when there is one, is any version and may change tomorrow.
#
# The Nodes are kept beside the versions, in `node/`, and shared by them: 60 MB are
# downloaded when Ponos moves to another Node, not at each update. Nothing is written
# over: an archive is checked, unpacked beside, and renamed into place.
#
# PONOS_NODE_MIRROR is another place to take the same archives from.
set -eu

here="$(cd -P "$(dirname "$0")" && pwd)"
shared="$(dirname "$here")/node"
die() { printf '%s\n' "$1" >&2; exit 1; }
pinned() { sed -n "s/^$1 //p" "$here/node.txt"; }
runs() { [ "$("$1" -p 'process.versions.node' 2>/dev/null)" = "$version" ]; }

version="$(pinned version)"
[ -n "$version" ] || die "node.txt names no version of Node"
if [ -x "$here/.node/bin/node" ] && runs "$here/.node/bin/node"; then exit 0; fi

case "$(uname -s)" in
    Linux) system=linux ;;
    Darwin) system=darwin ;;
    *) system="$(uname -s)" ;;
esac
case "$(uname -m)" in
    x86_64 | amd64) machine=x64 ;;
    aarch64 | arm64) machine=arm64 ;;
    *) machine="$(uname -m)" ;;
esac
# Node's own builds want glibc: Alpine and the like bring theirs.
if [ "$system" = linux ] && ls /lib/ld-musl-* >/dev/null 2>&1; then machine="$machine-musl"; fi
expected="$(pinned "$system-$machine")"

if [ -z "$expected" ]; then
    # No archive for this machine: its own Node, when it is recent enough to run this code.
    own="$(command -v node || true)"
    [ -n "$own" ] && "$own" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 24 || (a === 24 && b >= 15) ? 0 : 1)' \
        || die "no Node $version for $system-$machine: install Node 24.15 or newer, then run this again"
    rm -rf "$here/.node"
    mkdir -p "$here/.node/bin"
    ln -s "$own" "$here/.node/bin/node"
    exit 0
fi

name="node-v$version-$system-$machine"
if ! { [ -x "$shared/$name/bin/node" ] && runs "$shared/$name/bin/node"; }; then
    url="${PONOS_NODE_MIRROR:-https://nodejs.org/dist}/v$version/$name.tar.gz"
    mkdir -p "$shared"
    staging="$shared/.$name.$$"
    trap 'rm -rf "$staging"' EXIT
    mkdir -p "$staging/unpacked"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL --retry 3 -o "$staging/node.tar.gz" "$url" || die "Node $version could not be downloaded from $url"
    elif command -v wget >/dev/null 2>&1; then
        wget -q -O "$staging/node.tar.gz" "$url" || die "Node $version could not be downloaded from $url"
    else
        die "curl is missing: it is what downloads Node $version"
    fi
    if command -v sha256sum >/dev/null 2>&1; then sum="$(sha256sum "$staging/node.tar.gz")"
    else sum="$(shasum -a 256 "$staging/node.tar.gz")"; fi
    [ "${sum%% *}" = "$expected" ] || die "$url: the SHA-256 is not Node $version's"
    # npm with it, which builds a commit of main; not the headers, a third of the whole.
    tar -xzf "$staging/node.tar.gz" -C "$staging/unpacked" "$name/bin" "$name/lib" "$name/LICENSE"
    runs "$staging/unpacked/$name/bin/node" || die "Node $version does not run on this machine"
    # One that no longer runs is moved out of the way whole; a version running on it keeps its file open.
    [ -e "$shared/$name" ] && mv "$shared/$name" "$staging/replaced"
    mv "$staging/unpacked/$name" "$shared/$name"
fi
rm -rf "$here/.node"
# Relative, so that the whole directory can move without breaking it.
ln -s "../node/$name" "$here/.node"
