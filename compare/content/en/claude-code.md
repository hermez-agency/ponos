---
name: Claude Code on its own
title: Ponos vs Claude Code on its own (and its Remote Control)
description: Ponos is not a rival to Claude Code: every Ponos session is Claude Code. What it adds is a board, a queue that runs while you are away, four kinds of task, and a review step before anything goes in. Here is when Claude Code alone — Remote Control, cloud sessions, Projects — is enough.
verified: 2026-12-16
order: 5
---
Every ticket Ponos runs is a **Claude Code** session. So the question is not which one is better, but what you need around it. Claude Code has grown a lot of that itself — **Remote Control** to follow a local session from your phone, **cloud sessions**, **Projects** that hand out threads, scheduled tasks. Ponos adds a board of your own that runs your backlog ticket by ticket, on your machine, and waits for your yes.

## At a glance

| | Ponos | Claude Code on its own | Sources |
| --- | --- | --- | --- |
| What you work from | A board: you write a ticket, move it to *Ready*, it comes back for you to read | A conversation — in the terminal, the desktop app, claude.ai/code or the mobile app | [Claude Code](https://code.claude.com/docs/en/mobile) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| From your phone | The console over Tailscale; Telegram and Slack, where your answer lands on the ticket | Remote Control: claude.ai/code or the Claude app follow a session that runs on your machine, one per process outside server mode | [Claude Code](https://code.claude.com/docs/en/remote-control) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/channels.md#being-told-and-answering-with-one-word) |
| Several tasks at once | A queue: the daemon starts the next ready ticket as soon as a place frees | Projects (public beta) start a thread per task from one conversation; background sessions and subagents | [Claude Code](https://code.claude.com/docs/en/claude-projects) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md#installation) |
| Isolation | A disposable worktree per ticket, always | `--worktree` on demand; `--spawn worktree` in Remote Control's server mode | [Claude Code](https://code.claude.com/docs/en/worktrees) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/safety.md#what-protects-your-code) |
| Where it runs | Your machine, or your server | Your machine, or Anthropic's cloud for cloud sessions | [Claude Code](https://code.claude.com/docs/en/claude-code-on-the-web) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/server.md#install-with-dokploy) |
| Going in | Moving the ticket to *Validated* merges the pull request or publishes the post | You merge the pull request; GitHub Actions answers `@claude` in a pull request or an issue | [Claude Code](https://code.claude.com/docs/en/github-actions) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md#validated-and-what-it-sets-off) |
| Kinds of task | Code, writing, external action, publication — each with its road | Anything you ask in the conversation | [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/board.md#the-type-of-a-ticket) |
| Recurring work | Schedules that write a ticket and move it to *Ready* | Scheduled tasks (research preview), in the cloud or the desktop app | [Claude Code](https://code.claude.com/docs/en/routines) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md#what-comes-back-on-its-own) |
| Systems | Linux, macOS, WSL | macOS, Windows natively or in WSL, Linux | [Claude Code](https://code.claude.com/docs/en/setup) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md#installation) |
| Price | MIT and free; it runs on your Claude subscription or an API key | A Pro, Max, Ultra, Team, Enterprise or Console account; Remote Control needs a subscription, not an API key | [Claude Code](https://code.claude.com/docs/en/setup) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/guide/configuration.md#who-answers-the-sessions) |

## Nothing goes in without your yes

Claude Code asks permission for what it does in a session, and you decide what you merge. Ponos adds a step for work done while you were away: every ticket comes back to *In review* — a pull request, a draft post, a written page — and only moving it to *Validated* merges it or sends it. The decision is one gesture, on the board or from your phone, and the board catches up on its own.

## Four kinds of task, a road for each

In a conversation, a task is whatever you ask. A Ponos ticket has a type that fixes how it is carried out: **code** in its worktree, ending in a pull request; **writing** in a scratch directory, with no repository to change; an **external action** that logs every change and stops at its first doubt; a **publication** prepared first and sent only once you validate it.

## A backlog that moves while you are away

Remote Control and Projects keep you in touch with sessions you started. Ponos starts them for you: the daemon takes the next ready ticket as soon as a place frees, waits when the credits run out and resumes the same session when they come back, and writes to you on Telegram or Slack when a ticket needs you — your answer lands on the ticket.

## When Claude Code on its own is the best choice

- **You work one task at a time, at the keyboard**: a session, its permissions, your review — nothing more is needed.
- **You want to follow a local session from your phone**: Remote Control does exactly that, with nothing to install beside Claude Code.
- **You want sessions that run in the cloud**, with your laptop closed: cloud sessions run on Anthropic's infrastructure.
- **You work on Windows**, natively.
- **Your team works from GitHub**: mention `@claude` in a pull request or an issue, with GitHub Actions.

## Sources

Read on December 16, 2026:

- Claude Code — [Remote Control](https://code.claude.com/docs/en/remote-control), [cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web), [Projects](https://code.claude.com/docs/en/claude-projects), [mobile](https://code.claude.com/docs/en/mobile), [worktrees](https://code.claude.com/docs/en/worktrees), [scheduled tasks](https://code.claude.com/docs/en/routines), [channels](https://code.claude.com/docs/en/channels), [GitHub Actions](https://code.claude.com/docs/en/github-actions), [setup](https://code.claude.com/docs/en/setup).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [the types of ticket](https://github.com/hermez-agency/ponos/blob/main/guide/board.md#the-type-of-a-ticket), [Validated](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md#validated-and-what-it-sets-off), [when the credits run out](https://github.com/hermez-agency/ponos/blob/main/guide/credits.md#when-the-credits-run-out), [Telegram and Slack](https://github.com/hermez-agency/ponos/blob/main/guide/channels.md#being-told-and-answering-with-one-word).

## FAQ

### Does Ponos replace Claude Code?

No. Every Ponos ticket is a Claude Code session, on your subscription or an API key. Ponos is the board, the queue and the review step around it.

### Isn't Remote Control enough to work from my phone?

For following a session you started, yes: Remote Control connects claude.ai/code or the Claude app to a session running on your machine, which has to stay on. Ponos answers a different need — writing tickets that run on their own, and answering them in a word on Telegram or Slack.

### Doesn't Claude Code already talk on Telegram?

Its channels, in research preview, bridge a running session to Telegram, Discord or iMessage; events only arrive while the session is open. Ponos's Telegram and Slack belong to the board: a ticket's question or result reaches you, and your answer goes back to that ticket, whichever session runs.

### What does Ponos cost on top of Claude Code?

Nothing: it is MIT. You pay for Claude Code as usual — a subscription, an Anthropic key, or OpenRouter.
