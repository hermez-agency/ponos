---
name: Product
title: Ponos, feature by feature: a kanban board that runs Claude Code
description: Every part of Ponos on the real console: the board, the ticket and its journal, the live sessions, the review and the merge, recurrences, conversations, and the tools it plugs into.
order: 0
lead: Write a ticket, Claude Code does it, you validate: here is everything Ponos does.
---
{{film flow | A ticket written in New ticket lands in Ready, is taken into In progress with its live line, comes back In review with its cost, is decided and validated, and moves to Validated. | The whole way of a ticket, on the board.}}

Ponos runs your tickets with Claude Code. You write a ticket and move it to *Ready*: it becomes a Claude Code session on a disposable `git worktree` of its own, and comes back as a pull request — or as a written result — for you to read. Nothing is merged until you validate it.

The board is the source of truth. It lives on your machine, in `ponos.db`, drawn by a web console you can open from a phone too; the daemon beside it fills its places as they free, picks up your answers, merges what you validated and creates the tickets that come back on their own. Telegram, Slack, GitHub and Claude itself plug into it.
