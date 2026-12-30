#!/bin/bash
# One scenario of packaging/proof/run.sh, in its container, as an ordinary user.
#
#   inside.sh install | crossing | failure | update
#
# /proof holds the archives (good, newer, micro, broken, failing), the repository and Node's own
# archive. Every step says what it expects; the first one that is wrong ends the scenario.
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH" TR_NO_OPEN=1 PONOS_NODE_MIRROR=file:///proof/node PONOS_RELEASES=file:///proof/releases
APP_ROOT="$HOME/.local/share/ponos"
STATE="$HOME/.local/state/ponos"
CONSOLE=http://127.0.0.1:8787

say()   { printf '\n==> %s\n' "$1"; }
wrong() { printf '\n✗ %s\n' "$1" >&2; tail -n 30 "$STATE"/web/*.log 2>/dev/null >&2 || true; journalctl --user -n 40 --no-pager 2>/dev/null >&2 || true; exit 1; }
good()  { printf '  ✓ %s\n' "$1"; }
is()    { [ "$1" = "$2" ] || wrong "$3: « $1 », expected « $2 »"; good "$3"; }
# What runs, as the machine sees it: the program the console and the daemon were started from.
running() { ps -eo args= | grep -E -- "$1" | grep -v grep || true; }
# How many of them. What a program starts bears its command line until its own `exec`: a child of
# one already counted is a `git` about to run, not a second daemon.
count() {
    ps -eo pid=,ppid=,args= | wanted="$1" awk '
        { pid = $1; from = $2; $1 = $2 = "" }
        $0 ~ ENVIRON["wanted"] { parent[pid] = from }
        END { for (pid in parent) if (!(parent[pid] in parent)) found++; print found + 0 }'
}
healthy() {
    for _ in $(seq 60); do curl -fsS -m 2 "$CONSOLE/healthz" >/dev/null 2>&1 && { good "the console answers"; return; }; sleep 0.5; done
    wrong "the console does not answer"
}
on_node() {
    is "$(readlink "$APP_ROOT/app")" "app-$1" "the version in use is $1"
    healthy
    for _ in $(seq 40); do [ -n "$(running "app-$1.*main.js daemon")" ] && break; sleep 0.5; done
    [ -n "$(running "app-$1.*main.js daemon")" ] || wrong "no daemon runs on $1: $(running 'daemon')"
    good "the daemon runs on it"
    [ -z "$(running 'python.*-m ponos')" ] || wrong "a Python Ponos still runs: $(running 'python.*-m ponos')"
    is "$(count 'main.js daemon')" 1 "one daemon, and no other"
    is "$(count '@ponos/console/server.js')" 1 "one console, and no other"
    [ -n "$(running "app-$1.*console/server.js")" ] || wrong "the console runs on another version"
}
on_python() {
    is "$(readlink "$APP_ROOT/app")" "$PYTHON_APP" "the version in use is the Python one again"
    healthy
    for _ in $(seq 40); do [ -n "$(running '-m ponos daemon')" ] && break; sleep 0.5; done
    is "$(count '-m ponos daemon')" 1 "one Python daemon runs"
    is "$(count '-m ponos service run')" 1 "one Python console runs"
    is "$(running 'main.js daemon|console/server.js')" "" "nothing of the Node version runs any more"
}
commit() { sed -n 's/.*"commit": "\([0-9a-f]\{12\}\).*/\1/p' "/proof/$1.json"; }

GOOD=$(commit good); NEWER=$(commit newer); MICRO=$(commit micro)

install_scenario() {
    say "An installation from nothing: no Python, no Node"
    ! command -v python3 >/dev/null || wrong "this machine has a python3"
    ! command -v node >/dev/null || wrong "this machine has a node"
    sh </proof/repo/install.sh
    is "$(ponos --version)" "ponos 2.0.0" "the newest release is installed"
    on_node "$GOOD"
    curl -fsS "$CONSOLE/api/setup" | grep -q '"claimed": *false' || wrong "a fresh console is claimed already"
    good "nobody has claimed it"
    curl -fsS "$CONSOLE/api/setup" | grep -q '"version": *"2.0.0"' || wrong "the console names another version"
    good "the console names the version installed"
    ponos doctor || true
    ponos update --check
    say "The same again, over it"
    sh </proof/repo/install.sh >/dev/null
    is "$(ponos --version)" "ponos 2.0.0" "installed twice, it still starts"
    healthy
    say "ponos extras, service, uninstall"
    ponos extras list
    if systemctl --user show-environment >/dev/null 2>&1; then
        ponos service off
        is "$(running 'main.js daemon|console/server.js')" "" "service off stops both"
        ponos service on
        on_node "$(readlink "$APP_ROOT/app" | cut -c5-)" # installed twice, its directory has a number more
    fi
    sh /proof/repo/uninstall.sh </dev/null
    [ ! -e "$APP_ROOT/app" ] || wrong "uninstall.sh leaves the versions"
    is "$(running 'dist/main.js|console/server.js')" "" "nothing of it runs any more"
}

seed() {
    say "A board with something to lose"
    local python="$APP_ROOT/app/.venv/bin/python"
    PYTHONPATH="$APP_ROOT/app/src" "$python" - <<'PY'
from ponos import tickets
for number in range(40):
    made = tickets.create(f"Ticket {number} — é à ü", status="draft", mission=f"Mission {number}\n\n- un\n- deux")
    tickets.comment(made.id, f"Une remarque sur le ticket {number}")
PY
    printf 'a-secret-value' | ponos vault set PROOF_TOKEN --all-projects
    before=$(contents)
    good "40 tickets, 40 comments, one secret"
}
# Every ticket, comment and page, whoever wrote the file last.
contents() {
    python3 - "$STATE/ponos.db" <<'PY'
import hashlib, sqlite3, sys
base = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
said = [repr(row) for table in ("tickets", "ticket_comments", "board_pages", "history", "memories")
        for row in sorted(map(repr, base.execute(f"SELECT * FROM {table}")))]
print(len(said), hashlib.sha256("\n".join(said).encode()).hexdigest()[:16])
PY
}
secret() {
    PYTHONPATH="$APP_ROOT/$PYTHON_APP/src" "$APP_ROOT/$PYTHON_APP/.venv/bin/python" -c '
import sys
from ponos import vault_store
print([one["name"] for one in vault_store.listing()])'
}

python_installed() {
    say "The last Python version, installed as it is published"
    sh </proof/python-install.sh
    PYTHON_APP=$(readlink "$APP_ROOT/app")
    on_python
    seed
}

failure_scenario() {
    python_installed
    config=$(sha256sum <"$HOME/.config/ponos/config.toml")

    say "An archive that is not the one published"
    cp /proof/good.tar.gz /tmp/damaged.tar.gz
    echo "0000  damaged.tar.gz" >/tmp/damaged.tar.gz.sha256
    ! ponos update --node /tmp/damaged.tar.gz || wrong "a damaged archive was accepted"
    on_python

    say "A version that fails on the copy of the board: nothing is stopped"
    pid=$(running '-m ponos daemon' | head -1; pgrep -f -- '-m ponos daemon')
    ! ponos update --node /proof/broken.tar.gz || wrong "a version that does not start was accepted"
    is "$(running '-m ponos daemon' | head -1; pgrep -f -- '-m ponos daemon')" "$pid" "the daemon was never touched"
    is "$(contents)" "$before" "the board is the same"

    say "A version whose daemon dies once in use: back on Python"
    ! ponos update --node /proof/failing.tar.gz || wrong "a daemon that dies was accepted"
    on_python
    is "$(contents)" "$before" "the board is the same"
    is "$(sha256sum <"$HOME/.config/ponos/config.toml")" "$config" "and so is the configuration"
    [ ! -e "$APP_ROOT/crossing.json" ] || wrong "a crossing that failed is written down"
    ls "$STATE"/backups/before-node-*/ponos.db >/dev/null && good "with a copy kept"
    is "$(ls -d "$APP_ROOT"/app-* | wc -l)" 1 "nothing left of the versions that failed"
}

crossing_scenario() {
    python_installed

    say "The crossing, to the newest release"
    serving
    # At once, while the daemon and the console look for the first time: each waits for its turn.
    ponos update | tee /tmp/said
    grep -q "2.0.0 is out and runs on Node" /tmp/said || wrong "ponos update does not say that it exists"
    ponos update --node
    on_node "$GOOD"
    is "$(ponos --version)" "ponos 2.0.0" "it says its version"
    is "$(contents)" "$before" "the board is the same"
    ponos vault list | grep -q PROOF_TOKEN || wrong "the vault does not open"
    good "the vault opens"
    [ -x "$APP_ROOT/$PYTHON_APP/.venv/bin/python" ] && good "the Python version is still there"

    say "Something done meanwhile, then back to Python"
    ponos edit "$(ponos_first)" --title "Changé sous Node"
    printf 'another' | ponos vault set WRITTEN_ON_NODE --all-projects
    after=$(contents)
    [ "$after" != "$before" ] || wrong "the edit changed nothing"
    ponos update --back
    on_python
    is "$(contents)" "$after" "what was done on Node is kept"
    secret | grep -q WRITTEN_ON_NODE || wrong "Python does not read the vault Node wrote"
    good "the vault too"

    say "And across again"
    ponos update --node /proof/good.tar.gz
    healthy
    [ -z "$(running 'python.*-m ponos')" ] || wrong "a Python Ponos still runs"
    is "$(contents)" "$after" "the board is the same"
}
ponos_first() { python3 -c 'import sqlite3, sys; print(sqlite3.connect(sys.argv[1]).execute("SELECT id FROM tickets ORDER BY id").fetchone()[0])' "$STATE/ponos.db"; }

# A release server, as the update and the crossing ask one: their clients speak http alone.
serving() {
    if command -v python3 >/dev/null; then python3 -m http.server 9099 --bind 127.0.0.1 --directory /proof/releases >/dev/null 2>&1 &
    else "$APP_ROOT/app/.node/bin/node" -e '
const { createServer } = require("node:http"), { createReadStream, existsSync } = require("node:fs")
createServer((asked, answer) => {
  const path = `/proof/releases${asked.url}`
  if (existsSync(path)) createReadStream(path).pipe(answer)
  else answer.writeHead(404).end()
}).listen(9099, "127.0.0.1")' &
    fi
    SERVER=$!
    trap 'kill $SERVER' EXIT
    export PONOS_RELEASES=http://127.0.0.1:9099
    sleep 1
}

update_scenario() {
    say "The Node version, then a newer release"
    sh </proof/repo/install.sh >/dev/null
    on_node "$GOOD"
    ponos config --convert || true
    serving
    git config --global --unset url."file:///proof/repo.git".insteadOf
    git config --global url."file:///proof/repo-newer.git".insteadOf https://github.com/hermez-agency/ponos.git
    ponos update --check
    ponos update
    on_node "$NEWER"
    is "$(ponos --version)" "ponos 2.0.1" "the update says its version"
    ponos update
    is "$(ls -d "$APP_ROOT"/app-* | wc -l)" 2 "the version before is kept, to go back to"

    say "A micro-version: not for the stable channel, and for the other one once its archive is out"
    git config --global --unset url."file:///proof/repo-newer.git".insteadOf
    git config --global url."file:///proof/repo-micro.git".insteadOf https://github.com/hermez-agency/ponos.git
    ponos update
    on_node "$NEWER"
    sed -i 's/^update_channel = .*/update_channel = "next"/' "$HOME/.config/ponos/config.toml"
    ponos update
    on_node "$MICRO"
    is "$(ponos --version)" "ponos 2.0.2-next.1" "it says the number of its tag"
    sed -i 's/^update_channel = .*/update_channel = "release"/' "$HOME/.config/ponos/config.toml"
    ponos update
    on_node "$MICRO"

    say "A release that does not start is never put in use"
    git config --global --unset url."file:///proof/repo-micro.git".insteadOf
    git config --global url."file:///proof/repo-broken.git".insteadOf https://github.com/hermez-agency/ponos.git
    ! ponos update || wrong "a version that does not start was accepted"
    on_node "$MICRO"
}

"${1}_scenario"
printf '\n%s: everything is as it should be.\n' "$1"
