---
name: Sessions
title: Claude Code sessions, live: each ticket works in its own git worktree
description: Each ready ticket becomes a real Claude Code session on a disposable git worktree. Follow its steps live, pause or stop it, choose how many run at once, and see what each one costs.
order: 3
group: steer
card: Follow each session step by step.
---
A ticket moved to *Ready* becomes a **session**: Claude Code at work on that ticket, and nothing else. It is not a private format — it is a real Claude Code session, the same transcript your own produce, and `claude --resume <id>` reopens it in a terminal, even after the worktree is gone.

## Its own worktree, its own branch

Every ticket gets a disposable `git worktree` on a branch of its own. Your working copy, your uncommitted files and your current branch stay exactly as you left them, and two tickets on one project move at once. The session commits; the runner pushes and opens the pull request afterwards, once there are commits at all. While it runs, the worktree is a normal repository: `git -C ~/.local/state/ponos/worktrees/<name> diff` shows what it has changed so far.

## Live, on the card

A card in progress says *Ponos is working…* and what it is on, in one line: what the agent last said, or else the last tool it ran. When the agent wrote a plan, a bar under it says how far it got.

{{shot product/board | The board with cards in progress saying "Ponos is working… Editing src/…" with Pause, beside ready cards with Run now. | One line per session, without opening anything.}}

## Every step, in the Activity tab

Open the ticket and its *Activity* tab has the session in its broad lines: what the agent says, one line each, and the tool calls that followed folded under it — how many steps, how long, how many failed, in red. The line being written says what it is on; *Unfold everything* opens them all. From a terminal, `ponos logs -f` streams the same.

{{shot product/ticket-live | The Activity tab of "Migrate the blog to MDX" in progress: the session "writing now · 10 steps", its steps unfolded — Read, Search, Edit, Bash npm test — the last one being written, and Pause. | The session as it works, step by step.}}

{{film live | Steps appear one after the other in the Activity tab: Read, Grep, Edit, Write, Bash npm test, then gh pr create. | From the first read to the pull request.}}

## Pause, abandon, or pause everything

**Pause** ends the session, commits what the worktree holds as a save, and files the ticket under *Paused*; **Resume** puts it back in *Ready*, and the next session opens on the work already there. **Abandon**, behind the *…*, asks first, removes the worktree and files the ticket under *Cancelled*. `ponos stop <ticket>` does the same from a terminal. To stop Ponos as a whole, **Pause** beside the places either stops launching — the sessions in flight finish — or stops everything now.

## How many at once

`runner.max_concurrent` is a number of **places**, two by default. A place that frees is filled on the spot, from the board as it is then; a project with a repository holds two at most, so its pull requests do not trip over each other. *Run now* gives a ready ticket a free place at once, or offers to run it past the limit, once.

## Your desktop's applications, too

When no API, CLI or browser will do, a session can drive the applications of your computer with [Cua Driver](https://github.com/trycua/cua) — the accessibility tree first, in the background, with a cursor of its own. It is **off by default**, limited to the applications you list, with every action logged; a password manager or a terminal is always refused. The settings are in [computer use](https://the-ponos.app/docs/configuration/#computer-use-the-desktops-applications-with-cua-driver).

## Keys, never in the ticket

The `[vault]` table reads tokens where they already live — the environment, the keyring, `pass`, Bitwarden — and hands each project **only its own**, masked wherever they are printed. See [keys a ticket may use](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault).

## The bell when it asks

A session that will not guess stops on a question. The bell in the header counts the tickets waiting for you and rings for a question, a pull request ready to read, failing checks, a failed session — nothing routine. The same moments can reach [your phone](/product/phone/).

{{shot product/bell | The notification bell opened over the board: a session waiting for an answer, a case study ready to read, a pull request whose checks fail, tickets done. | The bell counts tickets waiting for you, not notifications.}}

## What it costs

Each session adds to the ticket's *Cost*. Before it starts, a ready ticket shows an estimate — « ≈ $0.80 · 5 min, up to $2.40 » — read off the tickets like it that already ran. On an API key or OpenRouter, `budget.per_ticket_usd` and `budget.daily_usd` set ceilings; on a subscription whose window runs out, the ticket goes back to *Ready*, ticked *Waiting for credit*, and picks up where it stopped.

The guardrails are in [what protects your code](https://the-ponos.app/docs/safety/#what-protects-your-code), the limits in [spending limits](https://the-ponos.app/docs/credits/#spending-limits).
