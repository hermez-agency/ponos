# Ponos on the desktop

The console in a window of its own, and Ponos's head in the system tray, by the clock,
saying how he is doing with the window closed: working, **blocked** and waiting for you, or
his daemon out of reach. A [Tauri 2](https://tauri.app) shell around the console — not a
second one: the window loads its page, and the icon asks it one question every five seconds,
`GET /api/desktop`. The Python console (`src/ponos/web/desktop.py`) and the TypeScript one
(`apps/console/src/server/machine/state.ts`) answer it alike, at the same address and with the
same token: the app does not know which of the two it talks to.

What each face of the icon means, the menu, and how the app finds the console are in the
guide: [The desktop app](../../guide/console.md#the-desktop-app-a-window-and-an-icon-by-the-clock).

## Install

Build it (below), then install the package it leaves:

```sh
sudo apt install ./src-tauri/target/release/bundle/deb/Ponos_0.1.0_amd64.deb
ponos-desktop &          # or Ponos, in the applications
```

or run the AppImage as it is, from `src-tauri/target/release/bundle/appimage/`. The first
launch adds it to the session's autostart (`~/.config/autostart/Ponos.desktop`), started
hidden: only the icon. Ponos itself — the daemon and the console — is installed as usual;
the app needs nothing of it but the console's address and token, which it reads where Ponos
writes them.

### Update

`ponos update` moves Ponos and its console, never this app: build it again, **Quit** the one
that runs — from the icon's menu, closing the window only hides it — and put the new one in
its place, the way the first was installed:

```sh
sudo apt install --reinstall ./src-tauri/target/release/bundle/deb/Ponos_0.1.0_amd64.deb
# or, for an AppImage kept as ~/.local/bin/ponos-desktop:
install -m 755 src-tauri/target/release/bundle/appimage/Ponos_0.1.0_amd64.AppImage \
  ~/.local/bin/ponos-desktop
```

Linux is what it is built and tried on. Nothing in it is Linux's alone — Tauri builds the
same code for Windows and macOS — but neither is packaged nor tried yet.

## Build

On a machine with Rust and the system's libraries:

```sh
sudo apt install build-essential libwebkit2gtk-4.1-dev libayatana-appindicator3-dev \
  librsvg2-dev libssl-dev libxdo-dev   # Tauri's prerequisites on Debian and Ubuntu
npm ci
npm run build            # tauri build: the .deb and the AppImage
npm run dev              # the app, rebuilt on every change
cd src-tauri && cargo test   # the words and the reading of the console's answer
```

Without them — no Rust, no `-dev` packages, no `sudo` — the `Dockerfile` beside this file
holds them all, on Ubuntu 24.04, so that the bundles run on it and on every later one:

```sh
docker build -t ponos-desktop-build .
docker run --rm --user "$(id -u):$(id -g)" -e CARGO_BUILD_JOBS=2 -v "$PWD:/src" ponos-desktop-build
```

Node is only the build's: `@tauri-apps/cli` is a Node package. The app itself is a Rust
binary and the system's webview.

## The files

- `src-tauri/src/main.rs` — the window, the icon, its menu and the notifications;
- `src-tauri/src/console.rs` — where the console is, and its token;
- `src-tauri/src/paste.rs`, `paste.js` — the image of a Ctrl+V, which WebKitGTK keeps from the page: the
  one command the window's page may call, and only at the console's address, and the script that
  plays the paste again with the image (tested by `apps/console/src/components/console/desktop-paste.test.tsx`);
- `src-tauri/src/status.rs` — what `/api/desktop` answers, or why it answers nothing;
- `src-tauri/src/words.rs` — what the icon and the menu say, in French or English as the
  session's locale is;
- `page/index.html` — what the window shows until the console answers;
- `src-tauri/icons/` — the app's icon and, in `tray/`, the head in the face of each state at
  24 px and 48 (`@2x`). Drawn by `node scripts/mascot.mjs` from the mascot, like every other
  icon of Ponos — never by hand.
