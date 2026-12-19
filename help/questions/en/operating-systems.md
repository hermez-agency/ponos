---
name: Operating systems
title: Which operating systems does Ponos run on?
description: Linux and macOS, and Windows through WSL. It needs python3 3.11 or newer, git and Claude Code; a Docker image also runs it wherever Docker runs, on a laptop or a server.
order: 14
---
Linux and macOS, and Windows through WSL. Ponos is installed by one command, and it needs `python3` 3.11 or newer, `git` and Claude Code — which the installer offers to install. `gh` is optional.

What the installer arms depends on the system:

- **Linux with a systemd user session** — the daemon and the console as user services, always on, back with the machine;
- **macOS** — two launchd agents, the daemon kept alive and the console;
- **neither** — WSL, a container, an SSH session without a user bus: the console and the daemon start in the background and last until the machine restarts; `ponos service run` and `ponos daemon` start them again.

On Windows there is no native version: install WSL, open Ubuntu, and run the same command there — see [Ponos on Windows](/help/windows/).

Ponos also comes as a Docker image, with Claude Code, git, `gh`, Node and a browser inside: `docker compose -f compose.local.yaml up -d` on your own machine, or the Dokploy template on a server.

The details: [Installation](https://the-ponos.app/docs/installation/#installation).
