---
name: Vibe Kanban
title: Ponos vs Vibe Kanban
description: Vibe Kanban puts ten coding agents behind one kanban, each task in a worktree, with a diff review built in. Ponos drives Claude Code on four kinds of task, keeps its board on your machine, and answers you on Telegram or Slack.
verified: 2026-12-16
order: 2
---
Vibe Kanban made the kanban of coding agents popular: a task, a git worktree, an agent, a diff to review, a pull request. Ponos shares that road for code. Where they differ: **how many agents**, **what a task can be**, and — since its company closed in April 2026 — **where Vibe Kanban's board lives**.

## At a glance

| | Ponos | Vibe Kanban | Sources |
| --- | --- | --- | --- |
| What it is | A harness around Claude Code: a ticket in *Ready* becomes a session, and comes back for you to read | A kanban to plan and review the work of coding agents | [Vibe Kanban](https://vibekanban.com/docs) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/README.md#the-loop-in-four-gestures) |
| Agents | Claude Code; any other model through an OpenRouter key | Claude Code, Codex, Gemini CLI, GitHub Copilot, Amp, Cursor, OpenCode, Droid, CCR, Qwen Code | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban#readme) · [Ponos](https://the-ponos.app/docs/configuration/#who-answers-the-sessions) |
| One task, one worktree | Yes, a disposable worktree on its own branch | Yes, created with the workspace | [Vibe Kanban](https://vibekanban.com/docs/getting-started) · [Ponos](https://the-ponos.app/docs/safety/#what-protects-your-code) |
| Going in | You move the ticket to *Validated*, then Ponos merges the pull request | You open a pull request or merge the branch locally, from the interface | [Vibe Kanban](https://vibekanban.com/docs/workspaces/git-operations) · [Ponos](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) |
| Kinds of task | Code, writing, external action, publication | Coding tasks | [Vibe Kanban](https://vibekanban.com/docs) · [Ponos](https://the-ponos.app/docs/board/#the-type-of-a-ticket) |
| The board | The console and `ponos.db`, on your machine | Since 0.1.47, issues and the kanban need a Vibe Kanban Cloud server you host; workspaces, agents and review run locally without one | [Vibe Kanban](https://vibekanban.com/docs/self-hosting/overview) · [Ponos](https://the-ponos.app/docs/board/#where-the-tickets-live) |
| From your phone | The console over Tailscale; Telegram and Slack, where your answer lands on the ticket | Remote access through a self-hosted server and relay; browser push notifications | [Vibe Kanban](https://vibekanban.com/docs/remote-access) · [Ponos](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) |
| Systems | Linux, macOS, WSL; a Docker image and a Dokploy template | Linux, macOS, Windows (x64 and arm64) | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban/tree/main/npx-cli) · [Ponos](https://the-ponos.app/docs/installation/#installation) |
| Licence | MIT | Apache-2.0 | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban/blob/main/LICENSE) · [Ponos](https://github.com/hermez-agency/ponos/blob/main/LICENSE) |
| Maintained by | Hermez | Its community, since bloop — the company behind it — shut down on April 10, 2026; latest release 0.1.48 on December 5, 2026 | [Vibe Kanban](https://www.vibekanban.com/blog/shutdown) · [releases](https://github.com/BloopAI/vibe-kanban/releases) |
| Install | One command, `curl … \| sh` | `npx vibe-kanban` | [Vibe Kanban](https://github.com/BloopAI/vibe-kanban#readme) · [Ponos](https://the-ponos.app/docs/installation/#installation) |

## Nothing goes in without your yes

{{shot product/board-review | The Ponos board: tickets waiting in In review, Decide and Unblock on their cards | In Ponos, what a session did waits in *In review* until you say yes.}}

Vibe Kanban keeps your main branch safe — an agent cannot push or merge without you — and leaves the next gesture to you, in its interface. Ponos makes that gesture part of the board: a ticket comes back in *In review*, you read it there or on GitHub, and moving it to *Validated* is what merges the pull request or publishes the post. The board then catches up on its own.

## Four kinds of task, not only code

Vibe Kanban is a kanban for coding tasks. A Ponos ticket can also be **writing** — a text written into the ticket —, an **external action** carried out in a browser or a service's settings, every change logged, or a **publication** prepared and sent only once you validate it. One board for the whole backlog, not only its code.

## A board of your own, and your phone

{{shot product/phone-board | The Ponos console on a phone, the board's columns one under the other | The same console on your phone, through Tailscale.}}

Ponos's board is its console and `ponos.db`, on your machine, with nothing to host beside it. When a ticket asks a question or comes back, Telegram or Slack tells you, and what you answer there lands on the ticket — *oui* is a whole answer.

## When Vibe Kanban is the best choice

- **You switch between coding agents** — Codex, Gemini CLI, Amp, Cursor and others. Ponos drives Claude Code only.
- **You work on Windows**, natively. Ponos needs WSL there.
- **You review diffs in the tool**, with inline comments sent back to the agent, and preview your app in its built-in browser.
- **A workspace spans several repositories**, or your code is on Azure Repos.
- **You want to try it with no install**: `npx vibe-kanban`.

## Sources

Read on December 16, 2026:

- Vibe Kanban — [README](https://github.com/BloopAI/vibe-kanban#readme), [documentation](https://vibekanban.com/docs), [self-hosting](https://vibekanban.com/docs/self-hosting/overview), [remote access](https://vibekanban.com/docs/remote-access), [git operations](https://vibekanban.com/docs/workspaces/git-operations), [the shutdown announcement](https://www.vibekanban.com/blog/shutdown), [releases](https://github.com/BloopAI/vibe-kanban/releases), [licence](https://github.com/BloopAI/vibe-kanban/blob/main/LICENSE).
- Ponos — [README](https://github.com/hermez-agency/ponos#readme), [the types of ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket), [Validated](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off), [Telegram and Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word), [licence](https://github.com/hermez-agency/ponos/blob/main/LICENSE).

## FAQ

### Is Vibe Kanban still maintained?

Its company, bloop, shut down on April 10, 2026, and announced that the project lives on, open source and community maintained. Releases resumed in November 2026; the latest, 0.1.48, came out on December 5, 2026.

### Does Vibe Kanban still have a kanban without a server?

Since 0.1.47, issues, the kanban and remote access need a Vibe Kanban Cloud server you host yourself. Workspaces, coding agents, code review and git operations still work on your machine with no account.

### Can Ponos run Codex or Gemini CLI?

No. Ponos runs Claude Code sessions; an OpenRouter key lets another model answer them, but the agent is still Claude Code.

### Do both open pull requests?

Yes. Both give each task its own worktree and branch and open a GitHub pull request; Ponos merges it when you move the ticket to *Validated*.
