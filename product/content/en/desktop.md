---
name: Desktop app
title: The Ponos desktop app — your Claude Code tickets in a window, and a head in the system tray
description: A small Tauri app that opens the Ponos console in a window of its own and puts the robot's head by the clock, its face saying how Ponos is doing: working, blocked, all well, or out of reach.
order: 15
group: anywhere
card: A window, and a face in the system tray.
logo: ponos
---
The console is a web page, and a web page lives among your browser's tabs. The desktop app gives it a **window of its own** — apart from your tabs and your browser profiles —, a launcher entry, and Ponos's head in the **system tray**, by the clock, saying how things stand even with the window closed.

It is a shell around the console, not a second one: the window shows the page `ponos service run` serves, so everything below is the console you already know, in its own window. The pictures on this page are that console; the window frame and the tray are your desktop's own.

{{shot product/board | The Board page of the console: Ready, In progress and Blocked columns, cards with Run now, a card in progress with "Ponos is working… Editing src/…" and Pause. | What the window opens on: the console's board.}}

## A face by the clock

The icon asks the console how things stand every five seconds, and shows one of four faces — the most pressing wins:

| Icon | State | What it means |
|---|---|---|
| eyes closed | out of reach | the daemon is not running, or the console does not answer — the menu says which |
| crossed eyes, a pout | blocked | at least one ticket is *Blocked*; their number is written beside the icon, and a notification goes out for each new one |
| eyes narrowed to bars | working | tickets are in progress |
| round eyes | all is well | nothing in progress, nothing blocked |

A ticket in review waits for you too, but on purpose: it does not turn the icon. The menu's first line says the state in a sentence — *I am blocked: 2 tickets are waiting for you* —, then how the daemon stands, each blocked ticket (a click opens it in the window), **Restart the daemon**, **Start with the session** and **Quit**.

{{shot product/bell | The console's notification bell open over the board: a session waiting for an answer, a case study ready, failing checks, tickets done. | Inside the window, the bell lists what the tray's face sums up.}}

## Always there, never twice

Closing the window hides it; the icon stays, and only **Quit** ends the app. Launching it again brings the window back rather than a second one. The first launch adds it to the session's autostart, window hidden — the menu's checkbox turns that off.

The app finds the console as Ponos does: `PONOS_URL` and `PONOS_TOKEN` when set, else the `[web]` table of `config.toml`, else `http://127.0.0.1:8787` and the token the console keeps. It reads them again before every question, so a console started after the app is found without restarting it. The window's sign-in is its own cookie, apart from your browsers'.

{{shot product/dashboard | The top of the Board page: sessions, places, Pause, tickets handled, dollars spent, and the statistics. | The dashboard, a click away from the tray.}}

{{film flow | A ticket written in New ticket, picked up, back in review with its cost, then validated. | The console's whole road, as the window shows it.}}

## Installing it

The app lives in `desktop/tauri/` in the repository and is built there: `npm run build` leaves a `.deb` and an AppImage under `desktop/tauri/src-tauri/target/release/bundle/`. Install the `.deb` with `sudo apt install ./…/Ponos_0.1.0_amd64.deb`, or run the AppImage as it is; a `Dockerfile` beside it builds both without Rust on your machine. It is built on Tauri, on the system's own webview (WebKitGTK on Linux), so it weighs a few megabytes rather than a browser's hundred. Linux is what it is built and tried on; on GNOME the tray needs the *AppIndicator* extension, which Ubuntu ships turned on.

{{shot product/conversations | The Conversations page: a new conversation with its suggestions, and one that created a ticket card. | Conversations, like every page of the console, open in the window.}}

The details are in [The desktop app](https://the-ponos.app/docs/console/#the-desktop-app-a-window-and-an-icon-by-the-clock); the board it opens on is on [the Board page](/product/board/).
