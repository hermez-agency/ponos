---
name: Uninstalling Ponos
title: How do I uninstall Ponos?
description: One command takes back everything the installer put down, on Linux and macOS. Your configuration and history stay unless you add TR_PURGE=1; pushed branches are never touched.
order: 13
---
One command takes back everything the installer put down, on Linux and on a Mac:

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/uninstall.sh | sh
```

It removes, in order: the Tailscale doors, the systemd units (or the launchd agents on macOS), the console and the daemon started in the background where there was neither, the `ponos://` handler, the icons, the launcher and the installed versions.

Your configuration, your logs and your history — `ponos.db` included — are **kept**, so a later install finds them. To remove them too:

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/uninstall.sh | TR_PURGE=1 sh
```

Branches already pushed to GitHub are never touched, whichever you choose. To keep a copy before you go, `ponos export` writes the board to one archive, without any secret.

The details: [Uninstall](https://the-ponos.app/docs/installation/#uninstall).
