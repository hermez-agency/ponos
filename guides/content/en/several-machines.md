---
name: Several machines
title: Ponos on several machines: a laptop, a server, and moving between them
description: Run Ponos on a server and reach it from your laptop, move a whole installation with ponos migrate and back, copy part of it with export and import, and keep one runner per board.
order: 6
---
Ponos runs where you install it: one daemon, one console, one `ponos.db`. Using more than one machine is a matter of deciding which one runs the tickets, reaching it from the others, and moving the installation when that changes.

## 1. Keep one runner per board

**Run one runner, not two.** Claiming a ticket is a read then a write, so two runners watching the same board would now and then start the same ticket twice. If you keep a copy on your laptop next to a server, keep it stopped:

```sh
ponos service off      # the daemon, the console and the Tailscale doors stopped
ponos service status   # says stopped — one instance at a time
```

## 2. Choose where it runs

A laptop sleeps; a server does not. Nothing in Ponos assumes a desktop, but a few things change on a server:

- **Claude Code needs its own sign-in there** — once, or `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`, or an `ANTHROPIC_API_KEY`, billed per token;
- **pull requests need GitHub without a keyring** — a GitHub App connected from the console, or a scoped `GH_TOKEN`;
- **desktop notifications have no screen** — Telegram, Slack or the console's push notifications become how you hear about anything;
- **paths differ** — a project's *Repository path*, in its Settings tab, is kept in each machine's `ponos.db`, so each machine sets its own.

The Dokploy template or `compose.yaml` puts the whole of it in a container.

## 3. Size the machine's places

**Settings › Execution** says how this machine runs tickets: how often it checks the board, how many tickets run in parallel (two by default), how long one may take, and the review settings. A server with room can take more places than a laptop shared with your browser.

{{shot product/settings-execution | Settings, Execution: how tickets are picked up on this machine, with the number of tickets in parallel, the time limit per ticket and the review switches. | *Settings › Execution*: this machine's places and limits.}}

## 4. See which machine took a ticket

A ticket records the machine that claimed it — **Taken by**, among its facts. It matters in two cases: a ticket in progress under another machine's name is left alone when a machine tidies tickets abandoned by a reboot, and a comment on a ticket another machine ran is that machine's to pick up.

{{shot product/ticket-live | A ticket in progress, Migrate the blog to MDX, its Activity tab showing the session's steps as they are written, and its side panel with Taken by ponos@devbox. | *Taken by*: the machine whose session is writing these steps.}}

## 5. Reach it from your other machines

The console listens on loopback. From your laptop, tunnel rather than widen:

```sh
ssh -L 8787:127.0.0.1:8787 <the machine running it>
```

then `http://127.0.0.1:8787`. Or put both machines on a Tailscale network and serve the console there — see [From your phone](/guides/from-your-phone/). For the session links, `session_host` under `[runner]` names the ssh destination, and a click opens the session over ssh.

## 6. Move the whole installation

To move the installation that runs your tickets — laptop to server, and back — use `ponos migrate`. It carries everything: `ponos.db`, the vault and its key, the files, `config.toml`.

On the machine you leave:

```sh
ponos migrate check          # what stands in the way: sessions, the daemon, unpushed work
ponos pause                  # nothing new starts; wait for the sessions to end
ponos service off
ponos migrate export -o ~/   # ponos-migration-<date>.tar.gz — it holds every secret
```

On the machine you arrive on, its daemon and console stopped:

```sh
ponos migrate import <archive> --dry-run   # what would arrive, writing nothing
ponos migrate import <archive> --yes       # this Ponos replaced, left paused
ponos resume                               # once you have looked
```

What was there is kept in `before-migration-<date>/`. The machine keeps its own keys — `workspace_root`, the console's address, `[machine]`, `[browsers.*]` — and the clones are not carried: each project is cloned again from GitHub by its first ticket. Worktrees holding work nobody pushed do not travel either; `check` lists them. Delete the archive once imported.

## 7. Or copy only part of it

`ponos export` and `ponos import` — or **Settings › Export & import** — carry what you choose, without any secret: settings, projects, context, memories, goals, recurrences, ideas, skills, tickets. The import merges by default and replaces nothing; nothing starts on its own — a ready ticket arrives as a draft, every recurrence arrives switched off.

## 8. Check the machine you now use

The top of the Board page shows this machine's runner: the sessions writing, the places taken, the pause, what was spent. Its *Summary* in Settings, or `ponos doctor`, says what is missing.

{{shot product/dashboard | The top of the Board page: the strip with the sessions, the places 0 of 2, Pause, tickets handled and dollars spent, then the statistics: open, closed, created, spent, an activity chart and tickets by type and project. | The strip over the board: this machine's places and what it spent.}}

The full procedure, with its checklist, is in [Moving a whole installation](https://the-ponos.app/docs/installation/#moving-a-whole-installation); the server's specifics in [On a server](https://the-ponos.app/docs/server/#on-a-server).
