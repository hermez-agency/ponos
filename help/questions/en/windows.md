---
name: Ponos on Windows
title: Does Ponos run on Windows?
description: Yes, through WSL, the Linux that Windows 10 and 11 carry — there is no native Windows version. Install WSL, open Ubuntu, and run the same install command there.
order: 3
---
Yes, through WSL, the Linux that Windows 10 and 11 carry: there is no native Windows version of Ponos.

1. In PowerShell, as administrator, run `wsl --install`, then restart Windows when it asks.
2. Open *Ubuntu* from the Start menu, and choose a user name and a password the first time.
3. In that terminal, run the install command, the same as on Linux:

```sh
curl -LsSf https://the-ponos.app/install | sh
```

WSL has no systemd user session, so the installer starts the console and `ponos daemon` in the background, and they last until WSL restarts. After a restart, `ponos service run` and `ponos daemon`, in Ubuntu, start them again.

The console listens on `http://127.0.0.1:8787` inside WSL. Open that address, as the installer prints it, in your Windows browser: WSL 2 lets it reach the console.

The steps are in [On Windows, through WSL](https://the-ponos.app/docs/installation/#on-windows-through-wsl). The other systems: [which operating systems](/help/operating-systems/).
