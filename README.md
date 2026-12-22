<p align="center">
  <a href="https://the-ponos.app/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/mascot/scene-dark.svg">
      <img src="docs/mascot/scene.svg" width="640" alt="Ponos, the robot's head, between a ticket and the pull request it hands back: its diff, and three checks turning green">
    </picture>
  </a>
</p>

<h1 align="center">Ponos</h1>

<p align="center">
  <strong>Write the ticket. It comes back done.</strong><br>
  <em>Écris le ticket. Il revient fait.</em><br>
  <sub><a href="https://hermez.dev">A Hermez product</a></sub>
</p>

<p align="center">
  <a href="https://the-ponos.app/#loop">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/console-loop-dark.gif">
      <img src="docs/media/console-loop-light.gif" width="720" alt="The console doing the loop: a ticket written in New ticket, taken to In progress while Ponos works, back in review with its cost, then validated and delivered.">
    </picture>
  </a>
  <br><sub>Write the ticket · Ponos works · you say yes · it is delivered.</sub>
</p>

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh | sh
```

<p align="center">
  <b><a href="https://the-ponos.app/#handmade"><span data-pr="ponos">777</span> of the <span data-pr="total">839</span> pull requests in this repository were opened by Ponos</a></b>, from tickets on its own board.
</p>

<p align="center">
  <a href="https://github.com/hermez-agency/ponos/actions/workflows/ci.yml"><img src="https://github.com/hermez-agency/ponos/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/hermez-agency/ponos" alt="Licence: MIT"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/v/release/hermez-agency/ponos?include_prereleases&sort=semver&label=version" alt="Version"></a>
  <a href="guide/installation.md#installation"><img src="https://img.shields.io/badge/python-3.11%2B-3776ab?logo=python&logoColor=white" alt="Python 3.11+"></a>
  <a href="pyproject.toml"><img src="https://img.shields.io/badge/dependencies-4-2ea44f" alt="Four dependencies"></a>
</p>

<p align="center">
  <a href="https://the-ponos.app/"><b>📖 The documentation, online</b></a> ·
  <a href="https://the-ponos.app/#loop"><b>▶ The loop, filmed</b></a> ·
  <a href="#install-it"><b>Install</b></a> ·
  <a href="guide/server.md#docker"><b>Docker</b></a> ·
  <a href="CHANGELOG.md"><b>CHANGELOG</b></a>
</p>

<p align="center">
  <a href="guide/server.md#install-with-dokploy"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/media/dokploy/deploy-on-dokploy-dark.svg"><img src="docs/media/dokploy/deploy-on-dokploy-light.svg" width="140" height="28" alt="Deploy on Dokploy"></picture></a>
</p>

**A harness around [Claude Code](https://claude.com/claude-code) that runs your tasks on
your machine — code, writing, actions, posts.**

Write the ticket on **Ponos**'s own board — the console. He
brings back a pull request, a text, an action carried out or a post ready to go. You answer
in a word, even from your phone, and nothing ships until you say yes. GitHub, Telegram,
Slack and OpenRouter plug in when you want them; none of them is required.

The name is a robot's, after the Greek god of toil: he does the tedious part of a ticket in
your place, and you keep the decisions. The repository, the `ponos` command, the Python
package and every path on your machine carry his name too. An installation from before the
rename goes through v0.2.0 first — the [CHANGELOG](CHANGELOG.md) says what 1.0.0 asks of an
older one.

## The loop, in four gestures

Two of them are yours, and each takes a few seconds. The two in between are Ponos's.

1. **You write the ticket** — what you would tell a colleague, on your board — then you
   move it to *Ready*.
2. **Ponos does it** while you do something else: a pull request on its own branch, a text
   written into the ticket, an action carried out.
3. **You read, and answer in a word.** A question or a result reaches you — in the
   console, or on your phone. *oui* is a whole answer.
4. **He delivers.** Move it to *Validated*: the pull request is merged, the post is
   published — and only then is it *Done*.

## Three things it does that a to-do list does not

- **It asks first — a doubt stops it.** A ticket nobody typed is classified before it
  runs, and a hesitation sends it back to you with the question. An action stops at its
  first doubt — a wrong account, a value the ticket does not give — rather than act on a
  guess. See [The type of a ticket](guide/board.md#the-type-of-a-ticket).
- **You keep the hand — nothing goes out without you.** No pull request is merged and
  nothing is published until you move the ticket to *Validated*. And it all runs on your
  machine, each ticket in a disposable worktree — your own checkout is never touched. See
  [What protects your code](guide/safety.md#what-protects-your-code).
- **It comes to you — “oui” is enough.** When a ticket needs a decision, the question
  reaches you on **Telegram or Slack**, and your reply lands on the ticket. See
  [Being told, and answering with one word](guide/channels.md#being-told-and-answering-with-one-word).

**Not only code — five kinds of task.** The ticket's type decides the road: pick it, or let
a small model read the ticket and choose.

| Type | A ticket | What comes back |
| --- | --- | --- |
| **Code** | *Console: limit the Done column* | A pull request, on its own branch and a disposable worktree; the tests run. Merged when you validate. |
| **Writing** | *Draft the October newsletter* | A text, written into the ticket, ready to copy. No repository needed. |
| **External action** | *Add the DNS records for the new domain* | Done in the browser or a service's settings, with every change logged. It stops at its first doubt. |
| **Publication** | *Post the 1.2 release on LinkedIn* | Prepared and shown to you first. Published once you say yes. |
| **Diagnostic** | *The emails do not go out* | The cause, with its proof — files and lines, logs, commands —, found read-only; then the fix tickets, written and linked for you. |

Tickets also [come back on their own](guide/tickets.md#what-comes-back-on-its-own) on a schedule, and the
console's chat is a Claude Code session in your workspace — several conversations side by side, each in its panel and
answering at once, a new one opening on suggestions, and what an answer created, changed or deleted shown as a card under it.
When no API, CLI or browser will do, a session can also drive the desktop's applications with Cua Driver — off by default:
[computer use](guide/configuration.md#computer-use-the-desktops-applications-with-cua-driver).

## A board of its own

Ponos needs nobody else's board. The [console](guide/console.md#the-web-console), on `127.0.0.1`, is where
you write a ticket, drag it to *Ready* and watch its session live. Under it, the tickets are
in `ponos.db`, on your machine — the [board](guide/board.md#where-the-tickets-live) needs nothing else.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/console/board-dark.webp">
    <img src="docs/console/board-light.webp" width="49%" alt="The console's board: columns Ready, In progress and Blocked, a card per ticket with its next action, and Ponos saying what he is editing on the tickets in progress.">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/console/ticket-dark.webp">
    <img src="docs/console/ticket-light.webp" width="49%" alt="A ticket in the console: its status, the buttons to run it again, validate it or close it, its project, priority, cost and duration, and its brief.">
  </picture>
</p>

Everything runs on your machine; the board, GitHub and your channel are the only things it
reaches — see [Architecture](CONTRIBUTING.md#architecture).

<p align="center">
  <a href="CONTRIBUTING.md#architecture"><img src="docs/architecture.webp" width="720" alt="The pieces of Ponos and how they fit together: the daemon, the runner, the Claude Code session, the git worktrees, the console and the local state and the board on your machine; Claude, GitHub and Telegram or Slack outside it."></a>
</p>

## Plugs in where you already work. If you want.

Ponos needs Claude Code and nothing else. Each of these is one more token in the settings,
and none of them is a requirement.

| | Optional | |
| --- | --- | --- |
| **GitHub** | **Pull requests.** | A code ticket comes back as one, through a GitHub App, an access token or `gh`, and is merged on your yes. Writing, actions and posts need none of it. [Several GitHub accounts](guide/configuration.md#several-github-accounts) |
| **Telegram · Slack** | **Your phone.** | A question or a result reaches you there, and your answer — *oui* will do — lands on the ticket. [Telegram and Slack](guide/channels.md#being-told-and-answering-with-one-word) |
| **OpenRouter** | **Every other model.** | One key: a GPT writes the copy, a model transcribes a voice note — or the sessions themselves run on the model you name. [Every other model](guide/configuration.md#every-other-model) |

## Install it

One command. It checks what your machine has — Python, git, Claude Code and its sign-in, room
on the disk —, names whatever is missing with the command that installs it, starts Ponos and
**opens its console in your browser**. Beyond Claude Code, nothing to sign up for.

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh | sh
```

It installs the newest release (`vX.Y.Z`), and keeps it on the newest one as they come out —
`TR_REF=main` installs the tip of `main` and follows every commit instead
([Installation](guide/installation.md#installation)).

Everything after that happens in the console, on `http://127.0.0.1:8787` — never on the
Internet: a [first connection](guide/console.md#the-first-connection) in steps, each one checked against the
real thing before the next. The language; the password that opens the console; who answers
the sessions; GitHub in one click; a first project; and a demonstration ticket, played there
and then, which is the proof that every step holds. The board needs no step: the tickets are
in `ponos.db`.
The console also has a [desktop app](guide/console.md#the-desktop-app-a-window-and-an-icon-by-the-clock)
of its own: a window apart from the browser, and Ponos's head by the clock, which says
when he is working, when he is blocked and waits for you, and when his daemon is down.

It needs Linux, macOS or Windows through WSL ([three steps](guide/installation.md#on-windows-through-wsl); without systemd, the daemon then runs in the background until WSL restarts), `python3` ≥ 3.11 — what it imports, httpx and pydantic for the
runner, cryptography for the pushes to your phone and FastAPI and uvicorn for the console, goes into an environment of its own, made by the installer —,
`git` and [Claude Code](https://claude.com/claude-code), which the installer offers to
install when it is missing. `gh` is optional: the console connects GitHub itself. What the
installer arms, how Ponos updates itself and every variable it reads are in
[Installation](guide/installation.md#installation); where it stops, and what to do, in
[Troubleshooting](guide/troubleshooting.md#while-installing).

Or in a container, on your machine or behind a domain: `docker compose -f compose.local.yaml up -d` (alone, one port) or `docker compose up -d` (with Tailscale), then the
console's first connection — see [Docker](guide/server.md#docker). On Dokploy, a template does it in one
click: [Install with Dokploy](guide/server.md#install-with-dokploy).
On a server of your own, reached by your tailnet only, with Docker for the projects and the
browsers leaving by your home connection: [DEPLOY.md](DEPLOY.md).

---

## How a ticket travels

```
the board                 Ponos                               what you get
─────────                 ─────────────                       ────────────

Ready         ──────▶     a place frees: claims it, writes the session link
                          │
In progress   ◀───────────┤
                          │
                          ├─ has a repository ──▶  worktree, branch, commits
                          │                        push + gh pr create      ──▶  a pull request
                          │
                          └─ has none ──────────▶  scratch dir, ANSWER.md
                                                   written into the ticket    ──▶  the page itself
In review     ◀───────────  a pull request is waiting for you
Validated     ──────▶     merges that pull request — or publishes what the
                          ticket holds: the post, the mail, the announcement
Done          ◀───────────  once it is in
```

A ticket made *Ready* starts the moment one of the daemon's places is free — `max_concurrent`
of them, `max_concurrent_per_project` per repository —, by priority; « Run now » on its card
takes a free place at once. One whose moment has not come — a date still ahead, tickets it
comes after (« Après ») not finished — waits in **Waiting**, its card saying for what, and
goes to *Ready* by itself once they are. To chain tickets, give the next one a dependency
rather than leaving it a draft with an `On` prompt that makes it ready: see
[A ticket that comes after another](guide/tickets.md#a-ticket-that-comes-after-another). The daemon, `ponos daemon`,
runs for good (`ponos.service`), and a restart or an update never cuts a session short: the
daemon that comes back takes it back. See [Installing](guide/installation.md).

Which of the two you get is decided by the ticket's **Type** when it has one — `Code`,
`Rédaction`, `Action externe`, `Publication`, `Diagnostic` — and otherwise by the project: a project that
names a repository produces code, a project that names none — or a ticket with no project
at all — produces a document. A ticket that reaches *Ready* with no type is classified
first, and a doubt stops it before anything runs. See [The type of a ticket](guide/board.md#the-type-of-a-ticket).
Only a code ticket comes back as a pull request: the session of any other type changes no
repository, its report goes into the ticket's result, and Ponos refuses it a push or a pull
request — unless its mission carries the line `deliver: pull_request`. See
[A ticket that is not code pushes nothing](guide/safety.md#what-protects-your-code).
The board's columns, statuses and options have fixed names: [The tickets database](guide/board.md#the-tickets-database).

A ticket that needs a key — an npm token, a Dokploy login — never carries it. **Context →
Vault** keeps it encrypted (AES-256-GCM, entry by entry, under a key kept apart from the
data), for the projects you tick; their sessions get it as an environment variable, by
name, and every value the vault holds is replaced by `••••` everywhere Ponos writes. It protects a copy of
`vault.db` and the logs, not somebody with the Unix account that runs Ponos:
[Ponos's own vault](guide/configuration.md#ponoss-own-vault-context--vault).

An external ticket acts in **Ponos's own browser** — Chromium driven by Playwright, one
profile per project — and signs in with a login of the vault by its name: the browser
fills the form itself, on the entry's own site only, and the model never sees the
password. A second factor stops the ticket; you finish it from the console:
[Ponos's browser](guide/configuration.md#ponoss-browser-external-tickets-that-sign-in-on-their-own).

---

## The documentation

The guide, one page per subject — [its contents](guide/README.md):

| Page | What it covers |
| --- | --- |
| [Installation](guide/installation.md) | what the installer arms, updating, the install variables, uninstalling |
| [Configuration](guide/configuration.md) | `config.toml`, who answers the sessions, OpenRouter, GitHub, the vault |
| [The board](guide/board.md) | where the tickets live, what a ticket carries, the type, sub-type and model of a ticket |
| [A ticket's life](guide/tickets.md) | the comments, the statuses, ten tickets on one repository, *Validated*, the tickets that come back |
| [Telegram and Slack](guide/channels.md) | being told, and answering with one word |
| [The web console](guide/console.md) | the console, its first connection, signing in, connecting Ponos to Claude |
| [Every command](guide/usage.md) | the `ponos` command, its exit codes, and what `clean` removes |
| [What protects your code](guide/safety.md) | the worktrees, the permissions, what a session cannot touch |
| [When the credits run out](guide/credits.md) | waiting for the window, what a session may do alone, spending limits |
| [On a server](guide/server.md) | a server, Docker, Dokploy |
| [Troubleshooting](guide/troubleshooting.md) | while installing, and once it runs: symptoms, journals, `ponos.db` |

Working on Ponos itself — the architecture, the console's code, the tests, the mascot,
releases — is in [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Author

A Hermez product — [hermez.dev](https://hermez.dev).

---

## Licence

MIT.
