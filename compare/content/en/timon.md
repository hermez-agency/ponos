---
name: Timon
title: Ponos vs Timon
description: Both run coding agents on your own machine from a kanban board. Timon drives many agents and lands reviewed work itself; Ponos drives Claude Code on four kinds of task and waits for your yes.
verified: 2026-12-16
order: 1
---
Timon and Ponos start from the same idea: the agents work on your machine, from a board, each task in its own git worktree. They part ways on two things — **who decides that work goes in**, and **which agents do it**. Timon has a team of agents that codes, reviews with another model and merges; Ponos stops before the merge and asks you.

## At a glance

| | Ponos | Timon | Sources |
| --- | --- | --- | --- |
| What it is | A harness around Claude Code: a ticket in *Ready* becomes a session, and comes back for you to read | An “agentic workstation”: a desktop app that runs coding agents in parallel | [Timon](https://timon-ai.com/) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code; any other model through an OpenRouter key | Claude Code, Codex, Grok, GitHub Copilot, opencode, Hermes, and any ACP agent | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| A subscription runs dry | The ticket waits for the credits to come back | The work moves to the next provider, same thread | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/credits/#when-the-credits-run-out) |
| Going in | You move the ticket to *Validated*, then Ponos merges; skipping the review is a switch per type, off by default | A reviewer agent reads the diff with another model, a merger agent lands the branch | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you) |
| Kinds of task | Code, writing, external action, publication | Coding tasks, plus routines, webhooks and visual workflows | [Timon](https://timon-ai.com/) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Systems | Linux, macOS, WSL; a Docker image and a Dokploy template for a server | Windows 10+, macOS 13.5+ on Apple silicon, Linux x64 | [Timon](https://github.com/ai-timon/timon#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| From your phone | The console over Tailscale; Telegram and Slack, where your answer lands on the ticket | The web interface served by your machine, push notifications, Telegram | [Timon](https://timon-ai.com/) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Licence and price | MIT, free | AGPL-3.0 (plugins exempt); a Free plan for one user on one machine, Pro and Cloud priced at launch | [Timon licence](https://github.com/ai-timon/timon/blob/main/LICENSING.md) · [Timon pricing](https://timon-ai.com/pricing) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Install | One command, `curl … \| sh` | An installer (`.exe`, `.deb`, AppImage) or a one-line script | [Timon](https://timon-ai.com/installation) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Nothing goes in without your yes

{{shot product/board-review | The Ponos board: tickets waiting in In review, Decide and Unblock on their cards | In Ponos, what a session did waits in *In review* until you say yes.}}

Timon's pipeline ends in a merger agent: the work that its reviewer accepted lands on its own, and the agents ask you before they push, publish or delete. Ponos takes the other side. A code ticket comes back as a pull request in *In review*, a post as a draft; nothing is merged or published until you move the ticket to *Validated*. If a project has earned your trust, you can switch the review off for one type of ticket — it is off for all four by default.

## Four kinds of task, not only code

Timon is built around coding agents. A Ponos ticket has a type that decides its road: **code** comes back as a pull request, **writing** as a text in the ticket, an **external action** — a DNS record, a service's settings — is carried out with every change logged and stops at its first doubt, and a **publication** is prepared, then published once you validate it.

## A board of your own, MIT, one command

{{shot product/board | The Ponos board in the console, with its columns from Backlog to Done | The board is yours, on your machine: a column per step, from *Backlog* to *Done*.}}

Both keep your data on your machine. Ponos's board is its console and `ponos.db`, with no account and no paid tier: everything is MIT. It installs with one line, and the console's first connection takes you from there to a demonstration ticket played on the spot.

## When Timon is the best choice

- **You work on Windows**, natively: Timon has a Windows installer; Ponos needs WSL there.
- **You use several agents** — Codex, Grok, Copilot, opencode — and want them on one board. Ponos drives Claude Code only.
- **You want the work to go on when a subscription runs dry**: Timon hands the conversation to the next provider; Ponos waits.
- **You want a review by a second model** before anything is merged, without reading it yourself.
- **You want a desktop app**, with several conversations side by side and a built-in browser.

## Sources

Read on December 16, 2026:

- Timon — [home page](https://timon-ai.com/), [installation](https://timon-ai.com/installation), [pricing](https://timon-ai.com/pricing), [comparisons](https://timon-ai.com/compare), [repository](https://github.com/ai-timon/timon) and its [licensing](https://github.com/ai-timon/timon/blob/main/LICENSING.md).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [the types of ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validated](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [installation](https://the-ponos.app/docs/installation/#installation), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Can Ponos use Codex or Grok like Timon?

No. Ponos runs Claude Code sessions. Through an OpenRouter key those sessions can be answered by another model, but the agent is still Claude Code. If you want Codex, Grok or Copilot themselves, Timon does that.

### Does Timon merge without asking?

Timon's pipeline has a reviewer agent and a merger agent that lands the reviewed branch; its README says the agents ask before they push, publish or delete anything. In Ponos, the merge itself waits for you to move the ticket to *Validated*.

### Do both run on my machine?

Yes. Timon's daemon holds its state on your machine and sends only the requests to the model providers you chose. Ponos keeps its board in `ponos.db` on your machine; the sessions talk to Anthropic, or to OpenRouter if you set it up.

### Which is free?

Ponos is MIT and has no paid tier. Timon has a Free plan for one user on one machine, under the AGPL; its Pro and Cloud plans add multi-user accounts and a hosted server, priced at launch.
