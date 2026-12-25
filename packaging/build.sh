#!/bin/sh
# Build this checkout of Ponos into the directory of a version.
#
#   sh packaging/build.sh <directory>        # does not exist yet, or is empty
#
# For whoever follows a branch rather than the releases (`update_channel = "main"`), or
# installs from a clone: a commit has no archive to download. The Node and the pnpm are the
# ones the checkout names, brought for the time of the build beside the shared Nodes, so
# that the machine needs neither. The checkout is only written in its git-ignored folders.
set -eu

[ "$#" = 1 ] || { echo "usage: sh packaging/build.sh <directory>" >&2; exit 2; }
target="$1"
mkdir -p "$(dirname "$target")"
versions="$(cd -P "$(dirname "$target")" && pwd)"
source="$(cd -P "$(dirname "$0")/.." && pwd)"

tools="$versions/.build-$$"
trap 'rm -rf "$tools"' EXIT
trap 'exit 1' INT TERM
mkdir -p "$tools/home"
cp "$source/packaging/setup.sh" "$source/packaging/node.txt" "$tools/"
sh "$tools/setup.sh"
PATH="$tools/.node/bin:$PATH"
export PATH
# Never the machine's own NODE_OPTIONS, nor a npm configured for somebody's project.
unset NODE_OPTIONS NODE_ENV || true

pnpm="$(node -p 'require(process.argv[1]).packageManager.split("+")[0]' "$source/package.json")"
cd "$source"
npm exec --yes --prefix "$tools/home" -- "$pnpm" install --frozen-lockfile --reporter=silent </dev/null >&2
node scripts/pack.mjs --into "$target" >&2
