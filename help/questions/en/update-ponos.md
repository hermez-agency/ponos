---
name: Updating Ponos
title: How do I update Ponos?
description: It updates itself: the daemon checks for a new release once an hour and installs it without cutting a session short. The console's Update button and ponos update do it at once.
order: 12
---
You do not have to: the daemon asks once an hour whether a newer release exists, and if so installs it beside the version in use, then restarts itself on it. The sessions in flight finish on the code they started with and are taken back by the new daemon.

To update now:

- **from the console** — the day a check finds a newer version, an amber *Update* button appears beside the version number, top right. It lists what changed, asks, and *Update now* shows each step until the page reloads on the new version;
- **from a terminal:**

```sh
ponos update --check   # what is available, changing nothing
ponos update           # apply it now
```

Running the install command again updates too, and keeps your configuration.

What it follows is the newest release — the highest `vX.Y.Z` tag — not every commit; `runner.update_channel = "main"` follows `main` instead. `runner.auto_update = false` turns the automatic half off. A failed update leaves the old version in place, and each version keeps its own environment, so nothing runs on half of two.

In a container, the runner never updates itself: pull the new image (`docker compose pull && docker compose up -d`), or change the pinned tag on Dokploy.

The details: [Installation](https://the-ponos.app/docs/installation/#installation).
