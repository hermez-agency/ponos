#!/bin/sh
# Install Ponos.
#
#   curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh | sh
#
# The installer of the Ponos that runs on Node: it takes the place of the one at the root of
# the repository when that Ponos does (notes/reecriture-typescript/passage.md). It asks the
# machine for neither Python nor Node: a version comes as an archive, and brings its Node.
#
# Environment variables:
#   TR_REPO       source repository        (default: hermez-agency/ponos)
#   TR_REF        branch or tag            (default: the newest X.Y.Z release,
#                                          followed release after release; a tag pins
#                                          the version; a branch, `main` say, is
#                                          built here and followed commit after commit)
#   TR_SRC        local folder, or archive (install from a clone, or from what
#                                          scripts/pack.mjs made: no auto-update)
#   TR_INTERVAL   seconds between two looks of the safety net (default: 1800, i.e. 30 min)
#   TR_NO_SERVICE=1   do not install the systemd units (daemon nor console)
#   TR_NO_WEB=1       install the console's unit, but leave it stopped
#   TR_NO_OPEN=1      do not open the console in the browser at the end
#   PONOS_RELEASES    where the archives are, for a mirror (default: GitHub's releases)
set -eu

TR_REPO="${TR_REPO:-hermez-agency/ponos}"
TR_REF="${TR_REF:-}"
TR_INTERVAL="${TR_INTERVAL:-1800}"

APP_ROOT="$HOME/.local/share/ponos"
# A link to the version in use, app-<commit> beside it — see apps/daemon/src/installed/.
APP_DIR="$APP_ROOT/app"
BIN_DIR="$HOME/.local/bin"
BIN="$BIN_DIR/ponos"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/ponos"
CONFIG="$CONFIG_DIR/config.toml"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PONOS_RELEASES="${PONOS_RELEASES:-https://github.com/$TR_REPO/releases/download}"

BOLD=""; DIM=""; GREEN=""; YELLOW=""; RED=""; RESET=""
if [ -t 1 ]; then
    BOLD=$(printf '\033[1m'); DIM=$(printf '\033[2m'); GREEN=$(printf '\033[32m')
    YELLOW=$(printf '\033[33m'); RED=$(printf '\033[31m'); RESET=$(printf '\033[0m')
fi

say()  { printf '%s==>%s %s\n' "$BOLD" "$RESET" "$1"; }
ok()   { printf '    %s✓%s %s\n' "$GREEN" "$RESET" "$1"; }
warn() { printf '    %s!%s %s\n' "$YELLOW" "$RESET" "$1"; }
die()  { printf '%serror:%s %s\n' "$BOLD" "$RESET" "$1" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

# --- 1. prerequisites --------------------------------------------------------
# Everything missing is said at once, each with the command that installs it on
# this machine: somebody stopped at the first missing tool, who runs the script
# again only to be stopped at the second, has been told half of it twice. At
# the end, one line installs all of them at once.
say "Checking what this machine needs"
OS=$(uname -s)
MISSING=0
TOOLS=""
lack() {  # what is missing, the command that fixes it, and the tool it is
    printf '    %s✗%s %s\n' "$RED" "$RESET" "$1"
    [ -n "${2:-}" ] && printf '        %s\n' "$2"
    [ -n "${3:-}" ] && TOOLS="$TOOLS $3"
    MISSING=$((MISSING + 1))
}
package() {  # the tool, as the package manager names it
    case "$1:$2" in
        apt-get:flock|dnf:flock|pacman:flock) echo util-linux ;;
        apt-get:ps) echo procps ;;
        dnf:ps|pacman:ps) echo procps-ng ;;
        pacman:gh) echo github-cli ;;
        *) echo "$2" ;;
    esac
}
install_hint() {  # the command that installs the tools $@ here
    if [ "$1" = claude ]; then echo "curl -fsSL https://claude.ai/install.sh | bash"; return; fi
    if [ "$OS" = Darwin ]; then
        if have brew; then echo "brew install $(packages brew "$@")"
        else echo "install Homebrew (https://brew.sh), then: brew install $(packages brew "$@")"; fi
        return
    fi
    if have apt-get; then echo "sudo apt-get install -y $(packages apt-get "$@")"
    elif have dnf; then echo "sudo dnf install -y $(packages dnf "$@")"
    elif have pacman; then echo "sudo pacman -S --noconfirm $(packages pacman "$@")"
    elif have brew; then echo "brew install $(packages brew "$@")"
    else echo "install $* with your package manager"; fi
}
packages() {  # the manager $1, the tools after it: their packages on one line
    manager=$1; shift
    for tool in "$@"; do package "$manager" "$tool"; done | tr '\n' ' ' | sed 's/ $//'
}

if have git; then ok "$(git --version)"; else lack "git is missing" "$(install_hint git)" git; fi
# What downloads and unpacks a version, and what Ponos holds its locks and looks at processes with.
for tool in curl tar flock ps; do
    have "$tool" || lack "$tool is missing" "$(install_hint "$tool")" "$tool"
done

# Room for the code is little; room for a ticket is a worktree and its build.
FREE_MB=$(df -Pk "$HOME" 2>/dev/null | awk 'NR == 2 { print int($4 / 1024) }')
if [ -n "$FREE_MB" ] && [ "$FREE_MB" -lt 500 ]; then
    lack "only ${FREE_MB} MB free in $HOME — the installation alone needs 500 MB" "free some space, then run this again"
elif [ -n "$FREE_MB" ] && [ "$FREE_MB" -lt 5120 ]; then
    warn "${FREE_MB} MB free — enough to install, but a ticket only starts above 5120 MB"
elif [ -n "$FREE_MB" ]; then
    ok "${FREE_MB} MB free"
fi

if [ "$MISSING" -gt 0 ]; then
    printf '\n%s%d thing(s) to install first%s — then run this again:\n\n' "$BOLD" "$MISSING" "$RESET"
    printf '    curl -LsSf https://raw.githubusercontent.com/%s/%s/install.sh | sh\n\n' "$TR_REPO" "${TR_REF:-main}"
    # shellcheck disable=SC2086  # the tools are words, split on purpose
    [ -n "$TOOLS" ] && printf 'All the tools at once:\n\n    %s\n\n' "$(install_hint $TOOLS)"
    exit 1
fi

# Claude Code is what does the work. Missing, it is offered rather than refused:
# its installer is one script, needs no root, and the question is asked only
# when somebody is there to answer it.
if ! have claude && (exec 3</dev/tty) 2>/dev/null; then
    printf '    %s!%s Claude Code is not installed — it is what runs the tickets.\n' "$YELLOW" "$RESET"
    printf '      Install it now (%s)? [Y/n] ' "$(install_hint claude)"
    read -r answer </dev/tty || answer="n"
    case "$answer" in
        ""|y|Y|yes|o|O|oui)
            curl -fsSL https://claude.ai/install.sh | bash || warn "the Claude Code installer failed"
            PATH="$HOME/.local/bin:$PATH"
            ;;
    esac
fi
if have claude; then
    ok "claude $(claude --version 2>/dev/null | head -1)"
    # Signed in with an account, or not — what `provider.cli_login` asks too.
    if claude auth status 2>/dev/null | grep -q '"loggedIn": *true'; then
        ok "Claude Code is signed in"
    else
        warn "Claude Code is not signed in: claude auth login — or give the console an API key"
    fi
else
    warn "Claude Code is missing — no ticket can run without it: $(install_hint claude)"
fi

if have gh; then
    if gh auth status >/dev/null 2>&1; then
        ok "gh authenticated"
    else
        warn "gh found but not authenticated — the console connects GitHub in one click instead"
    fi
else
    warn "gh missing — fine: the console connects GitHub in one click (for pull requests)"
fi

# --- 2. the version ----------------------------------------------------------
# Each version in a directory of its own, and `app` moved onto it in one rename:
# a process started meanwhile runs on the old version or on the new one,
# never on a mixture of the two. The version replaced is kept, for what still
# runs on it and for going back.
if [ -d "$APP_DIR/src/ponos" ]; then
    die "the Ponos installed here runs on Python: ponos update --node moves it to this one, with its tickets, and knows how to go back"
fi
mkdir -p "$APP_ROOT" "$BIN_DIR"
STAGE="$APP_ROOT/app.partial"
rm -rf "$STAGE"
CHECKOUT="$APP_ROOT/source-building"
trap 'rm -rf "$STAGE" "$CHECKOUT"' EXIT
trap 'exit 1' INT TERM
unpack() {  # the archive, as $STAGE
    mkdir -p "$STAGE"
    tar -xzf "$1" -C "$STAGE" --strip-components=1 || die "$1 could not be unpacked"
    [ -f "$STAGE/release.json" ] || die "$1 is not a version of Ponos"
}
build() {  # the checkout $1, as $STAGE
    [ -f "$1/packaging/build.sh" ] || die "$1 does not contain packaging/build.sh"
    say "Building it — a few minutes"
    sh "$1/packaging/build.sh" "$STAGE" || die "it could not be built — nothing changed"
}
# What the auto-update follows: "release", "main", or nothing (a tag, a copy).
FOLLOW=""
REF="$TR_REF"
RELEASE=""
if [ -n "${TR_SRC:-}" ]; then
    say "Installing from $TR_SRC"
    if [ -f "$TR_SRC" ]; then unpack "$TR_SRC"; else build "$TR_SRC"; fi
    WHAT="a copy: it will not update itself"
    PINNED="installed from a copy"
else
    TAGS=$(GIT_TERMINAL_PROMPT=0 git ls-remote --tags --refs "https://github.com/$TR_REPO.git" 2>/dev/null \
        | sed -n 's|.*refs/tags/\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)$|\1|p' | sort -t. -k1,1n -k2,2n -k3,3n)
    if [ -z "$REF" ]; then
        RELEASE=$(printf '%s' "$TAGS" | tail -1)
        REF="${RELEASE:-main}"
        [ -n "$RELEASE" ] || warn "no release tagged on $TR_REPO yet — installing main, which follows every commit"
    fi
    PINNED=""
    if printf '%s\n' "$TAGS" | grep -Fxq "$REF"; then
        say "Downloading Ponos $REF"
        ARCHIVE="$PONOS_RELEASES/$REF/ponos-$REF.tar.gz"
        FETCHED="$APP_ROOT/.fetched"
        rm -rf "$FETCHED"; mkdir -p "$FETCHED"
        trap 'rm -rf "$STAGE" "$CHECKOUT" "$FETCHED"' EXIT
        for end in "" .sha256; do
            curl -fsSL --retry 3 -o "$FETCHED/ponos-$REF.tar.gz$end" "$ARCHIVE$end" || die "$ARCHIVE$end could not be downloaded"
        done
        if have sha256sum; then SUM=$(sha256sum "$FETCHED/ponos-$REF.tar.gz"); else SUM=$(shasum -a 256 "$FETCHED/ponos-$REF.tar.gz"); fi
        [ "${SUM%% *}" = "$(cut -d' ' -f1 "$FETCHED/ponos-$REF.tar.gz.sha256")" ] || die "$ARCHIVE: the SHA-256 is not the one published with it"
        unpack "$FETCHED/ponos-$REF.tar.gz"
        rm -rf "$FETCHED"
        if [ -n "$RELEASE" ]; then FOLLOW=release; else PINNED="pinned to $REF"; fi
    else
        say "Cloning $TR_REPO ($REF)"
        rm -rf "$CHECKOUT"
        CLONED=$(GIT_TERMINAL_PROMPT=0 git clone --quiet --depth 1 --branch "$REF" \
            "https://github.com/$TR_REPO.git" "$CHECKOUT" 2>&1) \
            || die "clone failed (private repository, or no such branch?): $CLONED"
        # A branch is followed; an older tag, which has no archive, is not.
        if git -C "$CHECKOUT" symbolic-ref --quiet HEAD >/dev/null; then FOLLOW=main; else PINNED="pinned to $REF"; fi
        build "$CHECKOUT"
        rm -rf "$CHECKOUT"
    fi
    WHAT="$REF"
fi
BRANCH=main
[ "$FOLLOW" = main ] && BRANCH="$REF"
printf '{"repository": "https://github.com/%s.git", "branch": "%s", "pinned": "%s"}\n' "$TR_REPO" "$BRANCH" "$PINNED" > "$STAGE/follow.json"

sh "$STAGE/setup.sh" || die "its Node could not be installed — nothing changed"
NODE="$STAGE/.node/bin/node"
ok "Node $("$NODE" -p process.versions.node), its own, in $APP_ROOT/node"
LABEL=$("$NODE" -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).commit.slice(0, 12)' "$STAGE/release.json")
# The same commit installed again gets a name of its own: the directory in use
# is never written over.
[ -e "$APP_ROOT/app-$LABEL" ] && LABEL="$LABEL-$(date +%s)"
# On a copy of the board there is, when there is one: a version that cannot open it is not put in use.
TRIED=$("$NODE" "$STAGE/dist/trial.js" 2>&1) || die "this version does not work here: $TRIED — nothing changed"
mv "$STAGE" "$APP_ROOT/app-$LABEL"
NODE="$APP_ROOT/app-$LABEL/.node/bin/node"
PREVIOUS=""
[ -L "$APP_DIR" ] && PREVIOUS="$(readlink "$APP_DIR")"
rm -f "$APP_ROOT/.app.link"
ln -s "app-$LABEL" "$APP_ROOT/.app.link"
# `mv` onto a link to a directory would move into it; a rename replaces it.
"$NODE" -e 'require("fs").renameSync(process.argv[1], process.argv[2])' "$APP_ROOT/.app.link" "$APP_DIR"
CAME_FROM=$(sed -n 's/.*"python": "\([^"]*\)".*/\1/p' "$APP_ROOT/crossing.json" 2>/dev/null || true)
for old in "$APP_ROOT"/app-*; do
    name="${old##*/}"
    case "$name" in "app-$LABEL" | "${PREVIOUS##*/}" | "$CAME_FROM") ;; *) rm -rf "$old" ;; esac
done
ok "Ponos in $APP_ROOT/app-$LABEL ($WHAT)"

# --- 3. executable ----------------------------------------------------------
sed -e "s|@APP_DIR@|$APP_DIR|g" "$APP_DIR/bin/ponos.in" > "$BIN"
chmod +x "$BIN"
ok "command installed: $BIN"

mkdir -p "$CONFIG_DIR"

# --- 4. configuration -------------------------------------------------------
if [ -f "$CONFIG" ]; then
    ok "existing configuration kept: $CONFIG"
else
    cp "$APP_DIR/config.example.toml" "$CONFIG"
    chmod 600 "$CONFIG"
    ok "configuration created: $CONFIG"
    # Nothing more is asked here: who answers the sessions, GitHub and the
    # first project are the console's first connection, opened at the end —
    # a form with a check behind each field says more than a terminal prompt.
fi

# Installed from a branch, the configuration follows it: runner.update_channel
# = "main" fetches the branch the clone is on, whatever its name. Set again on
# an existing configuration — reinstalling with TR_REF=main says so.
line() {  # table, key, value: that line in the configuration, in place of the one it has unless told to keep it
    "$NODE" - "$CONFIG" "$@" <<'JS'
const { readFileSync, writeFileSync } = require("node:fs")
const [path, table, key, value, keep] = process.argv.slice(2)
let text = readFileSync(path, "utf8")
const head = new RegExp(`^\\[${table}\\][^\\n]*\\n`, "m").exec(text)
if (!head) text = `${text.trimEnd()}\n\n[${table}]\n${key} = ${value}\n`
else {
  const start = head.index + head[0].length
  const next = text.slice(start).search(/^\[/m)
  const end = next < 0 ? text.length : start + next
  const own = text.slice(start, end)
  const said = new RegExp(`^${key}\\s*=.*$`, "m")
  if (said.test(own) && keep) process.exit(0)
  const written = said.test(own) ? own.replace(said, () => `${key} = ${value}`) : `${key} = ${value}\n${own}`
  text = text.slice(0, start) + written + text.slice(end)
}
writeFileSync(path, text)
JS
}
if [ "$FOLLOW" = main ]; then
    line runner update_channel '"main"'
    ok "updates follow $REF, commit after commit (runner.update_channel = \"main\")"
fi

# The folder the repositories are found or cloned in: a fresh machine has none,
# and `ponos doctor` would count its absence as an error. Read from the
# configuration, so a workspace_root somebody chose is the one created.
said() {  # an expression of the configuration read, by Ponos's own loader, or of its defaults
    (cd "$APP_DIR/" && "$NODE" --input-type=module - "$CONFIG" "$1" 2>/dev/null <<'JS'
const { load, installation, RUNNER, WEB } = await import("@ponos/core/agent")
const [path, asked] = process.argv.slice(2)
let config = { runner: RUNNER, web: WEB }
try {
  config = load({ path, machine: installation(), secrets: {} })
} catch {
  // It does not read: `ponos doctor` says why, and the console does not start on it.
}
const { runner, web } = config
console.log({ workspace: runner.workspace_root, console: `http://${web.host}:${web.port}`, interval: runner.interval_seconds }[asked])
JS
    )
}
WORKSPACE=$(said workspace)
if [ -n "$WORKSPACE" ] && mkdir -p "$WORKSPACE" 2>/dev/null; then
    ok "workspace folder: $WORKSPACE"
fi

# The address the console answers on — read from the configuration rather than
# assumed, so a machine that moved the port is told where its own console is.
CONSOLE=$(said console)

# --- 5. clickable session links ---------------------------------------------
# Registers ponos:// with the desktop, so the Session cell of a ticket
# opens a terminal already inside that Claude Code session.
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
if [ -d "$APP_DIR/desktop" ]; then
    say "Registering ponos:// links"
    mkdir -p "$DESKTOP_DIR"
    sed -e "s|@BIN@|$BIN|g" \
        "$APP_DIR/desktop/ponos-url-handler.desktop.in" \
        > "$DESKTOP_DIR/ponos-url-handler.desktop"
    have update-desktop-database && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1
    if have xdg-mime; then
        xdg-mime default ponos-url-handler.desktop x-scheme-handler/ponos \
            >/dev/null 2>&1 && ok "ponos:// links open a terminal on the session" \
            || warn "could not register ponos:// with the desktop"
    fi
fi

# The logo, cut out on a transparent background, in the sizes a desktop asks
# for: the notifications and the dock both look it up by the name `ponos`.
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"
if [ -d "$APP_DIR/icons" ]; then
    for size in 48 64 128 256; do
        mkdir -p "$ICON_DIR/${size}x${size}/apps"
        cp "$APP_DIR/icons/ponos-$size.png" "$ICON_DIR/${size}x${size}/apps/ponos.png"
    done
    have gtk-update-icon-cache && gtk-update-icon-cache -q -t "$ICON_DIR" >/dev/null 2>&1
fi

# --- 6. daemon and console --------------------------------------------------
# What keeps them running depends on the machine: systemd's user session where
# there is one *that answers* — WSL, a container or an SSH session often have
# the command and no bus behind it, and asking it then fails the whole script —,
# launchd on a Mac, and otherwise the console started in the background, so
# that the one command still ends in the console.
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/ponos"
SERVICES=none
if [ "${TR_NO_SERVICE:-0}" != "1" ]; then
    if have systemctl && systemctl --user show-environment >/dev/null 2>&1; then
        SERVICES=systemd
    elif [ "$OS" = Darwin ] && have launchctl; then
        SERVICES=launchd
    else
        SERVICES=background
    fi
fi

# Does anything answer on the console's address?
console_up() { curl -fsS -m 2 -o /dev/null "$CONSOLE/api/setup" 2>/dev/null; }

if [ "$SERVICES" != none ]; then
    # The interval lives in the configuration, so that changing it later is one
    # number and "ponos service on" rather than a reinstall. TR_INTERVAL
    # only seeds it, on a configuration that does not set it yet.
    line runner interval_seconds "$TR_INTERVAL" keep
    INTERVAL=$(said interval)
fi

if [ "$SERVICES" = systemd ]; then
    say "Installing the daemon (the board looked at again every ${INTERVAL}s at the latest)"
    mkdir -p "$UNIT_DIR"
    # The login PATH is copied into the unit: a systemd service has neither
    # ~/.local/bin nor node in its own, so it would find neither claude nor npm.
    sed -e "s|@BIN@|$BIN|g" -e "s|@PATH@|$PATH|g" \
        "$APP_DIR/systemd/ponos.service.in" > "$UNIT_DIR/ponos.service"
    sed -e "s|@BIN@|$BIN|g" -e "s|@PATH@|$PATH|g" \
        "$APP_DIR/systemd/ponos-web.service.in" > "$UNIT_DIR/ponos-web.service"
    # Written and left off: publishing the MCP endpoint is `ponos tailscale enable`.
    sed -e "s|@BIN@|$BIN|g" -e "s|@PATH@|$PATH|g" \
        "$APP_DIR/systemd/ponos-tailscale.service.in" > "$UNIT_DIR/ponos-tailscale.service"
    systemctl --user daemon-reload
    # `restart` rather than `start`: an installation over an older one puts its
    # daemon on the code just installed — its sessions carry on, and are taken
    # back by the one that comes up (KillMode=process, see the unit).
    systemctl --user enable ponos.service >/dev/null 2>&1 \
        && systemctl --user restart ponos.service >/dev/null 2>&1 \
        && ok "ponos.service enabled" \
        || warn "enable it by hand: systemctl --user enable --now ponos.service"
    # The console starts with the rest. What it opens is loopback — behind that
    # port sits a runner that starts Claude Code sessions with bypassPermissions,
    # so it is reachable from this machine and from nowhere else, and widening
    # `web.host` remains the decision it always was. A board you have to remember
    # to start by hand is a board you end up not looking at; TR_NO_WEB=1 keeps
    # the unit installed and stopped.
    if [ "${TR_NO_WEB:-0}" != "1" ]; then
        if systemctl --user enable ponos-web.service >/dev/null 2>&1 && systemctl --user restart ponos-web.service >/dev/null 2>&1; then
            CONSOLE_UP=1
            ok "ponos-web.service enabled — $CONSOLE"
        else
            warn "start it by hand: systemctl --user enable --now ponos-web"
        fi
    fi
    # Without lingering, the daemon stops when the session closes.
    if have loginctl && [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]; then
        warn "to keep it running with no session open: sudo loginctl enable-linger $USER"
    fi
elif [ "$SERVICES" = launchd ]; then
    # The Mac's systemd: one agent keeps the console up, the other the daemon.
    # Both log beside the runner's state.
    say "Installing the launchd agents (the daemon and the console)"
    AGENTS="$HOME/Library/LaunchAgents"
    mkdir -p "$AGENTS" "$STATE_DIR"
    agent() {  # label, the words after ponos, the keys that say when it runs
        cat > "$AGENTS/$1.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$1</string>
  <key>ProgramArguments</key><array><string>$BIN</string>$(for word in $2; do printf "<string>%s</string>" "$word"; done)</array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$PATH</string></dict>
  <key>StandardOutPath</key><string>$STATE_DIR/$1.log</string>
  <key>StandardErrorPath</key><string>$STATE_DIR/$1.log</string>
  $3
</dict>
</plist>
PLIST
        launchctl unload "$AGENTS/$1.plist" >/dev/null 2>&1 || true
        launchctl load -w "$AGENTS/$1.plist"
    }
    agent app.ponos.run daemon "<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>" \
        && ok "app.ponos.run loaded" || warn "could not load $AGENTS/app.ponos.run.plist"
    if [ "${TR_NO_WEB:-0}" != "1" ]; then
        agent app.ponos.web "service run" "<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>" \
            && CONSOLE_UP=1 && ok "app.ponos.web loaded — $CONSOLE" \
            || warn "could not load $AGENTS/app.ponos.web.plist — start it by hand: ponos service run"
    fi
elif [ "$SERVICES" = background ]; then
    say "Starting the console and the daemon"
    # No systemd here: the daemon is started in the background. Its PID is kept
    # beside the console's, for uninstall.sh and for `ponos doctor`, which tells
    # a daemon that runs from one that does not.
    mkdir -p "$STATE_DIR/web"
    LOOP_PID=$(cat "$STATE_DIR/web/run.pid" 2>/dev/null || true)
    case "$LOOP_PID" in
        ''|*[!0-9]*) LOOP_PID= ;;
    esac
    if [ -n "$LOOP_PID" ] && ps -p "$LOOP_PID" -o args= 2>/dev/null | grep -q "daemon"; then
        ok "a daemon already runs (pid $LOOP_PID)"
    else
        (
            umask 077
            nohup "$BIN" daemon >>"$STATE_DIR/web/run.log" 2>&1 </dev/null &
            echo $! > "$STATE_DIR/web/run.pid"
        )
        ok "daemon started in the background (until this machine restarts: then “ponos daemon”)"
    fi
    if [ "${TR_NO_WEB:-0}" != "1" ]; then
        if console_up; then
            CONSOLE_UP=1
            ok "a console already answers on $CONSOLE"
        else
            mkdir -p "$STATE_DIR/web"
            # Both files for this account only: the log holds what the console
            # said, and `ponos doctor` flags anything else under the state.
            (
                umask 077
                nohup "$BIN" service run >>"$STATE_DIR/web/serve.log" 2>&1 </dev/null &
                # Kept for uninstall.sh: nothing else knows this process is ours.
                echo $! > "$STATE_DIR/web/serve.pid"
            )
            CONSOLE_UP=1
            ok "started in the background — $CONSOLE (until this machine restarts: then “ponos service run”)"
        fi
    fi
else
    warn "no unit installed — start the daemon with “ponos daemon”, the console with “ponos service run”"
fi

# Started is not answering: the address is printed — and opened — once it does.
if [ "${CONSOLE_UP:-0}" = "1" ]; then
    CONSOLE_UP=0
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
        if console_up; then CONSOLE_UP=1; break; fi
        sleep 0.5
    done
    [ "$CONSOLE_UP" = 1 ] || warn "the console does not answer on $CONSOLE yet — ponos doctor says why"
fi

# --- 7. summary -------------------------------------------------------------
# The console is where the rest happens, so what is worth printing first is the
# address that opens it — and then opening it. Which address depends on what it
# is waiting for: a console nobody has claimed opens on its first connection,
# and a token would only skip the page that asks for the password. Otherwise
# the token is printed with it, since the one drawn on first start is otherwise
# readable only from a state file nobody would think to look in.
OPEN="$CONSOLE"
if [ "${CONSOLE_UP:-0}" = "1" ] && curl -fsS -m 2 "$CONSOLE/api/setup" 2>/dev/null | grep -q '"claimed": *true'; then
    TOKEN=$("$BIN" service run --print-token 2>/dev/null || true)
    [ -n "$TOKEN" ] && OPEN="$CONSOLE/?token=$TOKEN"
fi

printf '\n%sPonos is installed.%s\n\n' "$BOLD" "$RESET"
if [ "${CONSOLE_UP:-0}" = "1" ]; then
    printf '  Everything else happens in the console — GitHub, a first project\n'
    printf '  and a first ticket, step by step:\n\n    %s%s%s\n\n' "$BOLD" "$OPEN" "$RESET"
    if [ "${TR_NO_OPEN:-0}" != "1" ]; then
        if [ "$OS" = Darwin ] && have open; then
            open "$OPEN" >/dev/null 2>&1 || true
        elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && have xdg-open; then
            xdg-open "$OPEN" >/dev/null 2>&1 &
        fi
    fi
else
    printf '  Start the console, then open %s — it walks you through the rest:\n\n    %sponos service run%s\n\n' "$CONSOLE" "$BOLD" "$RESET"
fi
printf '  %sstuck?%s         ponos doctor   %s(the same diagnosis as the console, to paste when asking for help)%s\n' "$DIM" "$RESET" "$DIM" "$RESET"
printf '  %sconfiguration%s  %s\n' "$DIM" "$RESET" "$CONFIG"
case "$FOLLOW" in
    release) printf '  %sversion%s        %s, updated on its own at each release — ponos update\n\n' "$DIM" "$RESET" "$RELEASE" ;;
    main)    printf '  %sversion%s        %s, updated on its own at each commit — ponos update\n\n' "$DIM" "$RESET" "$REF" ;;
    *)       if [ -n "${TR_SRC:-}" ]; then
                 printf '  %sversion%s        %s\n\n' "$DIM" "$RESET" "$WHAT"
             else
                 printf '  %sversion%s        pinned to %s — not updated on its own\n\n' "$DIM" "$RESET" "$REF"
             fi ;;
esac
case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) RC="$HOME/.bashrc"; [ "$OS" = Darwin ] && RC="$HOME/.zshrc"
       printf '  %s!%s add %s to your PATH: echo '"'"'export PATH="$HOME/.local/bin:$PATH"'"'"' >> %s\n\n' "$YELLOW" "$RESET" "$BIN_DIR" "$RC" ;;
esac
