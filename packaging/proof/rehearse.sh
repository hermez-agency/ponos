#!/bin/bash
# The two halves of packaging/proof/rehearsal.sh, in its container, as an ordinary user.
#
#   rehearse.sh install     # with the network: the Python version, and the tools of the build
#   rehearse.sh rehearse    # without it: the copy, the crossing, the checks, the way back
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH" TR_NO_OPEN=1
# What the build fetched while it could is what it takes now.
export npm_config_prefer_offline=true npm_config_update_notifier=false npm_config_audit=false npm_config_fund=false
APP_ROOT="$HOME/.local/share/ponos"
STATE="$HOME/.local/state/ponos"
CONFIG="$HOME/.config/ponos"
CONSOLE=http://127.0.0.1:8787

wrong() { printf '\n✗ %s\n' "$1" >&2; journalctl --user -n 60 --no-pager >&2 || true; exit 1; }
good()  { printf '  ✓ %s\n' "$1"; }
running() { ps -eo args= | grep -E -- "$1" | grep -v grep || true; }
within() { local tries=$1; shift; for _ in $(seq "$tries"); do "$@" && return 0; sleep 0.5; done; return 1; }
console() { curl -fsS -m 2 "$CONSOLE/healthz" >/dev/null 2>&1; }
daemon() { [ -n "$(running "$1")" ]; }
python_runs() {
    within 120 console || wrong "the Python console does not answer"
    within 60 daemon '-m ponos daemon' || wrong "no Python daemon runs"
    [ -z "$(running 'main.js daemon|console/server.js')" ] || wrong "something of the Node version still runs"
    good "the daemon and the console run on Python, and nothing on Node"
}
node_runs() {
    within 120 console || wrong "the Node console does not answer"
    within 60 daemon 'main.js daemon' || wrong "no Node daemon runs"
    [ -z "$(running 'python.*-m ponos')" ] || wrong "a Python Ponos still runs"
    [ "$(running 'main.js daemon' | wc -l)" = 1 ] || wrong "more than one daemon"
    good "the daemon and the console run on Node, and nothing on Python"
}
timed() { local start=$SECONDS; "$@"; good "in $((SECONDS - start)) s"; }
newest() { ls -d "$STATE/backups/$1"-* | tail -n 1; }

install() {
    printf '\n==> The Python version, following main\n'
    git -C /proof/repo.git show v1.1.0:install.sh | TR_REF=main sh >"$HOME/install.log" 2>&1 || { tail -n 20 "$HOME/install.log" >&2; exit 1; }
    python_runs
    # Built once and thrown away: the Node, the pnpm and the packages stay in their caches.
    git clone --quiet --branch next /proof/repo.git "$HOME/warm"
    sh "$HOME/warm/packaging/build.sh" "$APP_ROOT/warm" >"$HOME/build.log" 2>&1 || { tail -n 20 "$HOME/build.log" >&2; exit 1; }
    rm -rf "$HOME/warm" "$APP_ROOT/warm"
    systemctl --user stop ponos ponos-web
}

rehearse() {
    printf '\n==> The copy in place of the empty board, on Python\n'
    rm -rf "$STATE"/ponos.db* "$STATE"/vault.db* "$CONFIG"
    mkdir -p "$CONFIG"
    cp "$HOME"/copy/state/* "$STATE/" && cp "$HOME"/copy/config/* "$CONFIG/" && rm -rf "$HOME/copy"
    chmod 600 "$STATE"/*.db "$CONFIG"/*
    ponos pause
    systemctl --user start ponos ponos-web
    python_runs
    python3 /proof/compare.py pages "$HOME/pages/python" "$CONSOLE" "$STATE"

    printf '\n==> ponos update --node\n'
    timed ponos update --node
    node_runs
    [ "$(ponos vault list | wc -l)" -gt 0 ] || wrong "the vault does not open"
    good "the vault opens"
    [ -f "$STATE/pause.json" ] && ponos status | grep -qi "paus" || wrong "the pause was lost on the way"
    good "Ponos is still paused"
    sleep 15 # one pass of the daemon and more: what it does to a board it finds
    python3 /proof/compare.py boards "$(newest before-node)/ponos.db" "$STATE/ponos.db"
    python3 /proof/compare.py pages "$HOME/pages/node" "$CONSOLE" "$STATE"
    python3 /proof/compare.py answers "$HOME/pages/python" "$HOME/pages/node"

    printf '\n==> Something written on Node, then ponos update --back\n'
    local ticket
    ticket=$(python3 /proof/compare.py ticket "$STATE/ponos.db")
    ponos edit "$ticket" --title "Changé sous Node" >/dev/null
    printf 'rehearsed' | ponos vault set REHEARSED_ON_NODE --all-projects >/dev/null
    timed ponos update --back
    python_runs
    sleep 15
    python3 /proof/compare.py boards "$(newest before-python)/ponos.db" "$STATE/ponos.db"
    ponos show "$ticket" | grep -q "Changé sous Node" || wrong "what was written on Node is lost"
    ponos vault list | grep -q REHEARSED_ON_NODE || wrong "the vault entry written on Node is lost"
    good "what was written on Node is there: a ticket and a vault entry"
    python3 /proof/compare.py pages "$HOME/pages/back" "$CONSOLE" "$STATE"
    python3 /proof/compare.py answers "$HOME/pages/python" "$HOME/pages/back"
    printf '\nThe crossing and the way back both hold on this board.\n'
}

"$1"
