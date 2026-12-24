#!/bin/sh
# `@ponos/core` and `@ponos/chat`, installed the way another project installs
# them: from an empty project, by a git dependency pinned to a commit and a
# subfolder — no npm account, nothing published, no release of Ponos either.
# See notes/reecriture-typescript/architecture.md.
#
#   scripts/consume-packages.sh            # the last commit of this checkout
#
# The commit is what is installed, so what is not committed is not tried. The
# project is made in a temporary directory, and pnpm builds the packages there.
set -eu

repository=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
commit=$(git -C "$repository" rev-parse HEAD)
manager=$(sed -n 's/.*"packageManager": "\(.*\)".*/\1/p' "$repository/package.json")
project=$(mktemp -d)
trap 'rm -rf "$project"' EXIT
cd "$project"

cat > package.json <<JSON
{
  "name": "empty",
  "private": true,
  "type": "module",
  "packageManager": "$manager",
  "dependencies": {
    "@ponos/chat": "git+file://$repository#$commit&path:/packages/chat",
    "@ponos/core": "git+file://$repository#$commit&path:/packages/core",
    "react": "19.2.9",
    "react-dom": "19.2.9"
  },
  "devDependencies": {
    "@types/react": "19.2.18",
    "@types/react-dom": "19.2.7",
    "typescript": "7.0.2"
  }
}
JSON
cat > pnpm-workspace.yaml <<'YAML'
# What pnpm asks before it runs the build of a git dependency.
onlyBuiltDependencies:
  - "@ponos/chat"
  - "@ponos/core"
YAML
cat > page.tsx <<'TSX'
import { Conversation } from "@ponos/chat"
import { bare, Voice } from "@ponos/core"
import { readFile } from "@ponos/core/agent"
import { renderToStaticMarkup } from "react-dom/server"

const page = renderToStaticMarkup(
  <Conversation
    labels={{ conversation: "Conversation", user: "Vous", assistant: "Ponos" }}
    messages={[{ id: "1", role: "user", text: bare("ab-cd") }]}
  />,
)
if (!page.includes(">abcd<")) throw new Error(page)
if (new Voice("fr").language !== "fr") throw new Error("the language is lost")
if (typeof readFile !== "function") throw new Error("the Agent's entry is missing")
console.log(page)
TSX

pnpm install --no-frozen-lockfile
pnpm exec tsc --strict --module nodenext --jsx react-jsx --skipLibCheck --types react page.tsx
node page.js
echo "consumed at $commit"
