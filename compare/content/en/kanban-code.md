---
name: Kanban Code
title: Ponos vs Kanban Code
description: Kanban Code is a native macOS app that lays every Claude Code session you run on a kanban, with its terminal and its pull request. Ponos runs the tickets for you, on four kinds of task, and waits for your yes before anything goes in.
verified: 2026-12-16
order: 3
---
Kanban Code and Ponos both put Claude Code on a kanban. Kanban Code is a **cockpit for the sessions you drive**: it finds every session you started, gives each card its terminal, follows its pull request. Ponos is a **runner**: you write the ticket, move it to *Ready*, and it comes back without you having to be there.

## At a glance

| | Ponos | Kanban Code | Sources |
| --- | --- | --- | --- |
| What it is | A harness around Claude Code: a ticket in *Ready* becomes a session, and comes back for you to read | A kanban board for managing Claude Code sessions, as a native app | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code; any other model through an OpenRouter key | Claude Code | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Sessions | Started by Ponos when a ticket reaches *Ready*, one at a time or several in parallel | Yours: it discovers every Claude Code session from `~/.claude/projects/`, each in tmux | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Pull requests | Opened by Ponos; merged when you move the ticket to *Validated* | Found through `gh` once the branch is pushed, followed on the card with its checks and review | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Kinds of task | Code, writing, external action, publication | Coding sessions | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Systems | Linux, macOS, WSL; a Docker image and a Dokploy template | macOS 26 (Tahoe); Windows built from source | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| From your phone | The console over Tailscale; Telegram and Slack, where your answer lands on the ticket | Its iPhone app, by push; Pushover as an option | [Kanban Code](https://github.com/langwatch/kanban-code#readme) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Licence | MIT | Apache-2.0 | [Kanban Code](https://github.com/langwatch/kanban-code/blob/main/LICENSE) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Install | One command, `curl … \| sh` | The `.app` from its releases, dragged to Applications | [Kanban Code](https://github.com/langwatch/kanban-code/releases) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Nothing goes in without your yes

{{shot product/board-review | The Ponos board: tickets waiting in In review, Decide and Unblock on their cards | In Ponos, what a session did waits in *In review* until you say yes.}}

Kanban Code follows a pull request until it is merged on GitHub — the merge is yours, done there. Ponos keeps that decision on the board: a ticket comes back in *In review*, and moving it to *Validated* is what merges the pull request, or publishes the post. Nothing goes in otherwise, unless you switch the review off yourself for one type of ticket.

## Four kinds of task, not only code

Kanban Code is about coding sessions. A Ponos ticket has a type: **code** comes back as a pull request, **writing** as a text in the ticket, an **external action** is carried out with every change logged, a **publication** is prepared and sent once you validate it.

## Tickets that run while you are away

{{shot product/schedules | The schedules page of the Ponos console: recurring tickets with their next run | Recurring tickets come back on their own and run while you are away.}}

Kanban Code is at its best with you at the keyboard, running several sessions. Ponos is built for the other case: its daemon starts the next ready ticket as soon as a place frees, on Linux or macOS, on a server if you like; when a ticket needs you, Telegram or Slack says so, and your answer goes back to the ticket.

## When Kanban Code is the best choice

- **You drive your sessions yourself** and want them all on one board — including the ones started from a terminal.
- **You want a terminal on each card**, and to fork or checkpoint a session.
- **You are on macOS 26** and want a native app.
- **You want the permission prompts on your iPhone**, by push.

## Sources

Read on December 16, 2026:

- Kanban Code — [repository and README](https://github.com/langwatch/kanban-code), [releases](https://github.com/langwatch/kanban-code/releases) (latest 0.1.32, August 10, 2026), [licence](https://github.com/langwatch/kanban-code/blob/main/LICENSE).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [the types of ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validated](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [installation](https://the-ponos.app/docs/installation/#installation), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Does Kanban Code run tickets on its own?

It manages Claude Code sessions — the ones it starts from a card and the ones you started elsewhere — and shows where each one is. Ponos starts the session itself when a ticket reaches *Ready*, and brings it back for review.

### Does Kanban Code run on Linux?

Its README offers a macOS app (macOS 26) and a Windows app built from source; it does not offer a Linux desktop app. Ponos runs on Linux, macOS and WSL.

### Are both free?

Yes. Kanban Code is free software under the Apache 2.0 licence; Ponos is MIT. Both run on your Claude subscription, which you pay Anthropic for.
