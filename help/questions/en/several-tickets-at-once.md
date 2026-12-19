---
name: Several tickets at once
title: Can Ponos run several tickets at once?
description: Yes: the daemon holds a number of places — two by default — and fills each one as it frees, by priority. Each ticket works in its own worktree, so two tickets on one repository do not collide.
order: 7
---
Yes: the daemon holds a number of places — two sessions at once by default — and starts the next ready ticket, highest priority first, the moment one frees.

Set the number in **Settings › Execution** (*Tickets in parallel*), or `max_concurrent` in the configuration; `max_concurrent_per_project` caps how many run on one project. Each place is a full Claude Code session, so more places spend your credit faster.

Two tickets on the same repository do not get in each other's way: each one works in a disposable `git worktree`, on its own branch, and your own working copy is never touched. A pull request that fell behind its base is rebased before it is merged.

The strip over the board shows the places taken and, clicked, which ticket holds each one and why every other waits — every place taken, its project at its limit, a ticket it comes after, a date, the credit. **Run now**, on a ready card, takes a free place at once.

{{shot product/settings-execution | Settings, Execution: how often the board is checked, how many tickets run in parallel, the time limit per ticket, and the review switches. | *Tickets in parallel*, in *Settings › Execution*.}}

More in [Ten tickets on one repository](https://the-ponos.app/docs/tickets/#ten-tickets-on-one-repository).
