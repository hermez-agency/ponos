#!/bin/sh
# What the container does when it starts — the image's install.sh, run each time.
#
# A configuration when the volume has none yet: the example, with the three
# lines a container answers differently — the projects under /workspace, the
# console listening to the network Docker gives it (the installation code
# guards it until somebody claims it, see `server/setup`), and the board looked at
# again every minute by the daemon's safety net, which costs one request. And a fourth:
# the provider, when the only way to Claude given is an Anthropic key: the
# sessions are billed to it rather than waiting for a sign-in nobody will type.
#
# Then git signed in through gh when a token was given, so a push goes out as
# the account the pull requests are opened as; its global configuration
# (`user.name`, `user.email`) kept on the data volume, under XDG_CONFIG_HOME,
# rather than in a home directory the next image replaces.
#
# Given a command, the container runs that instead: `docker compose run ponos
# ponos doctor`, or the CI's test suite. Otherwise the browser profiles are made
# ready and supervisord starts everything else (supervisord.conf): the screen,
# the desktop, noVNC, the daemon and the console.
set -eu

config="${PONOS_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/ponos/config.toml}"
if [ ! -f "$config" ]; then
    mkdir -p "$(dirname "$config")"
    (
        umask 077
        provider=
        [ -n "${ANTHROPIC_API_KEY:-}" ] && [ -z "${CLAUDE_CODE_OAUTH_TOKEN:-}" ] && provider=api_key
        sed -e 's|^workspace_root = .*|workspace_root = "/workspace"|' \
            -e 's|^host = "127.0.0.1"|host = "0.0.0.0"|' \
            -e 's|^interval_seconds = 1800|interval_seconds = 60|' \
            -e "s|^provider = \"\"|provider = \"$provider\"|" \
            /app/config.example.toml > "$config"
    )
    echo "ponos: configuration created in $config"
fi

gitconfig="${XDG_CONFIG_HOME:-$HOME/.config}/git/config"
if [ ! -f "$HOME/.gitconfig" ] && [ ! -f "$gitconfig" ]; then
    mkdir -p "$(dirname "$gitconfig")"
    : > "$gitconfig"
fi

if [ -n "${GH_TOKEN:-}${GITHUB_TOKEN:-}" ]; then
    gh auth setup-git >/dev/null 2>&1 || echo "ponos: gh auth setup-git failed — pushes may be refused"
fi

if [ "$#" -gt 0 ]; then
    exec "$@"
fi

# The browser profiles, a folder each, and a launcher each on the desktop and
# in its menu. A Chromium killed with its container leaves its lock in the
# profile, named after the hostname: Chromium then takes the profile for another
# computer's, opens a dialog nobody sees and waits — the session hangs without
# an error. Nothing runs Chromium yet at this point, so every lock left is stale.
profiles="${PONOS_PROFILES:-/data/profiles}"
launchers="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$profiles" "$launchers" "$HOME/Desktop"
for name in ${PONOS_BROWSER_PROFILES:-}; do
    case $name in
        *[!A-Za-z0-9_-]*) echo "ponos: $name is not a profile name, skipped"; continue ;;
    esac
    mkdir -p "$profiles/$name"
    cat > "$launchers/ponos-browser-$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Chromium — $name
Exec=ponos-browser $name
Icon=chromium
Terminal=false
EOF
    cp "$launchers/ponos-browser-$name.desktop" "$HOME/Desktop/"
    chmod 755 "$HOME/Desktop/ponos-browser-$name.desktop"
done
rm -f "$profiles"/*/SingletonLock "$profiles"/*/SingletonCookie "$profiles"/*/SingletonSocket

exec supervisord -c /app/docker/supervisord.conf
