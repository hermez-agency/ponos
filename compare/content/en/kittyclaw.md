---
name: KittyClaw
title: Ponos vs KittyClaw
description: KittyClaw is a local kanban where agents from several providers move tickets through pipelines you configure, column by column. Ponos runs Claude Code on four kinds of task with a road set for each, and asks you before anything goes in or out.
verified: 2026-12-16
order: 4
---
KittyClaw and Ponos are the two closest on this list: both are a local board where agents work tickets, both handle more than code, both keep a human checkpoint. KittyClaw lets you **build the pipeline** — a processor per column, routing, schedules — across several agents. Ponos gives each **type of task a road of its own**, on Claude Code, and the checkpoint is always the same gesture.

## At a glance

| | Ponos | KittyClaw | Sources |
| --- | --- | --- | --- |
| What it is | A harness around Claude Code: a ticket in *Ready* becomes a session, and comes back for you to read | A local control plane for work performed by AI agents, on a kanban | [KittyClaw](https://kittyclaw.dev/) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code; any other model through an OpenRouter key | Claude Code, OpenAI Codex, Grok Build, Mistral Vibe, local Ollama models | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| Workflow | Fixed columns; the type of a ticket decides its road | Columns you configure, each with its processor, routing and scheduled tasks | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Kinds of task | Code, writing, external action, publication | Code, and repeatable workflows — proposals, action plans, posts | [KittyClaw](https://kittyclaw.dev/use-cases) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| Going in | A pull request on GitHub, merged when you move the ticket to *Validated* | Ticket branches merged locally through a merge queue; human checkpoints where you place them | [KittyClaw](https://github.com/Ekioo/KittyClaw/blob/main/docs/worktree-workflow.md) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| From your phone | The console over Tailscale; Telegram and Slack, where your answer lands on the ticket | Loopback only by default; remote access through a KittyClaw account with 2FA | [KittyClaw](https://github.com/Ekioo/KittyClaw/blob/main/docs/network-access.md) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Systems | Linux, macOS, WSL; a Docker image and a Dokploy template | Windows installer; macOS package, experimental; Linux from source (.NET 10) | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Licence | MIT | AGPL-3.0-or-later, with extra terms on the name and attribution (MIT up to v0.11) | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Install | One command, `curl … \| sh` | An installer on Windows, `./run.sh` from source elsewhere | [KittyClaw](https://github.com/Ekioo/KittyClaw#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Nothing goes in without your yes

{{shot product/board-review | The Ponos board: tickets waiting in In review, Decide and Unblock on their cards | In Ponos, what a session did waits in *In review* until you say yes.}}

KittyClaw lets you place human checkpoints where you choose in a pipeline. In Ponos the checkpoint is not something to design: every ticket that changes something comes back to *In review*, and only moving it to *Validated* merges the pull request or publishes the post. You can waive it for a type of ticket you trust — the switch is off for all four by default.

## Four kinds of task, each with its road

Both handle more than code. In Ponos the type of a ticket decides how it is carried out, so that each one goes wrong safely: **code** in a worktree that ends in a pull request, **writing** in a scratch directory with no repository to change, an **external action** that logs every change and stops at its first doubt, a **publication** in two steps — prepared, then sent once you validate it.

## A board of your own, MIT, one command

{{shot product/board | The Ponos board in the console, with its columns from Backlog to Done | The board is yours, on your machine: a column per step, from *Backlog* to *Done*.}}

Both keep their board on your machine, in SQLite. Ponos installs with one line on Linux or macOS and runs as a service; its console answers from your phone over Tailscale, and Telegram or Slack bring your answers back to the ticket. All of it is MIT.

## When KittyClaw is the best choice

- **You want to design the pipeline yourself** — a processor per column, routing between columns, schedules on a column.
- **You use several agents**: Codex, Grok Build, Mistral Vibe or a local Ollama model alongside Claude Code.
- **You are on Windows**, with an installer.
- **Your agents should drive the board themselves**, through its REST API or its MCP server.

## Sources

Read on December 16, 2026:

- KittyClaw — [site](https://kittyclaw.dev/), [use cases](https://kittyclaw.dev/use-cases), [self-hosted kanban](https://kittyclaw.dev/self-hosted-ai-agent-kanban), [repository and README](https://github.com/Ekioo/KittyClaw), [worktree workflow](https://github.com/Ekioo/KittyClaw/blob/main/docs/worktree-workflow.md), [network access](https://github.com/Ekioo/KittyClaw/blob/main/docs/network-access.md), [releases](https://github.com/Ekioo/KittyClaw/releases) (latest 0.35.1, December 13, 2026).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [the types of ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validated](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [Telegram and Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Do both handle tasks that are not code?

Yes. KittyClaw describes repeatable workflows — a client brief turned into a proposal, meeting notes into an action plan, an editorial calendar into posts. Ponos has writing, external action and publication tickets beside code.

### Does KittyClaw open pull requests on GitHub?

Its worktree documentation describes ticket branches merged locally through a merge queue into an integration branch. Ponos opens a GitHub pull request for each code ticket and merges it when you validate.

### Is KittyClaw free?

Its site says the app is free to self-host, and its code is under the AGPL-3.0-or-later. Ponos is MIT.
