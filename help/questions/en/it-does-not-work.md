---
name: It does not work
title: Ponos does not work — where do I start?
description: Start from where it stopped: the installer names what is missing, ponos service run says why the console will not open, and ponos doctor checks everything else.
order: 1
---
Start from where it stopped — each of the three usual places says what it needs.

- **The installer stopped.** It printed what is missing and the command that installs it, for the package manager this machine has (`apt-get`, `dnf`, `pacman` or `brew`). Run that, then the install line again.
- **The console does not open.** Go to `http://127.0.0.1:8787` yourself. If nothing answers, `ponos service run` starts the console in your terminal and says why it cannot.
- **The demonstration ticket fails.** The console shows what the run said. *Run the full diagnosis*, on the first connection's summary or at the top of Settings — or `ponos doctor` in a terminal — checks everything, line by line, with the command that mends what it can.

The text of `ponos doctor` is the one to paste when you ask for help: it says what the machine has, how Claude and GitHub are connected, and what fails.

When a ticket itself goes wrong, its card and its *Discussion* tab say why it stopped, and `ponos logs <ticket>` shows its last session. The usual messages and their fixes are in [Troubleshooting](https://the-ponos.app/docs/troubleshooting/#when-it-does-not-work); the installer's own in [While installing](https://the-ponos.app/docs/troubleshooting/#while-installing).
