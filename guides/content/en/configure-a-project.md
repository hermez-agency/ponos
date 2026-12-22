---
name: Configuring a project
title: Set up a Ponos project: its repository, its brief and its own settings
description: Create a project in the Ponos console, give it a repository or none, write the brief every ticket is told, then set what it decides for itself — review, plan first, keys — and the context shared by all.
order: 3
---
A project is what tells a ticket where to work and how. Its repository decides what kind of work its tickets are; its brief and its settings decide the rest. Ten minutes per project, done once.

## 1. Create it

Open **Projects** in the menu, then **New project**. The window asks for:

1. **the name**, and one line saying what the project does;
2. **its kind** — *Code* or *Writing*;
3. **for code, its repository** — on GitHub (`owner/repo` or any github.com address) or as a folder of this machine, whose `origin` fills the GitHub field. While you type, the console says whether the repository is already cloned here or will be at the first ticket;
4. its public address, if it has one;
5. **the brief** (step 3 below).

*Create a first ticket*, ticked, opens *New ticket* with the project already chosen.

{{shot product/projects | The Projects page: a list of projects, each with its kind, Code or Writing, and how many tickets point at it. | The Projects page: each project, its kind and its tickets.}}

## 2. Know what its kind changes

- **A project with a repository is a code project.** Its tickets get a disposable `git worktree`, their own branch, commits and a pull request. A repository you have never cloned is cloned into your workspace folder by the first ticket that needs it.
- **A project without one is document work.** Its tickets get a scratch directory, and the answer is written into the ticket's page. No branch, no pull request.

A ticket can still name its own type: a *Writing* ticket on a code project may read the repository, never change it.

## 3. Write its brief

The project's **Context** tab holds its brief: the audience, the voice, the conventions, the things never to do. Every ticket of the project is told it before it is told the ticket. *Edit* writes it in place. The name, the repository and the folder are in its **Settings** tab.

{{shot product/project | The Acme Website project page: its tabs Tickets, Ideas, Schedules, Context and Settings, its report in one line, what is in progress and blocked, and its own small board. | A project's page opens on its tickets; its brief is in *Context*, its own rules in *Settings*.}}

## 4. Set what it decides for itself

The project's **Settings** tab holds what this project is, and what it decides apart from the others. Among its cards:

- **The project** — its image, its name, what it does, its type, its site, and its id with a copy button;
- **Where its code is** — its GitHub repository, and its *Local folder* on this machine, for a clone that is not found on its own. It is kept in this machine's `ponos.db`, so each machine can set its own;
- **Its own review setting** — off, the project follows the global *Settings › Review*; on, it gets four switches of its own (Code, Writing, External action, Publication): merge unread on a project of yours, read every pull request on a client's;
- **Plan first** — from a priority, or for some sub-types (every *Refactor*, say), its tickets plan before they code and wait for your yes;
- **Vault keys** — which keys of Ponos's vault its sessions receive, by name;
- **Ticket id prefix** — the letters of its tickets' short ids.

A single ticket can still override the review: its *Review* field says *As the project*, *Never* or *Always*.

## 5. Write the context every project shares

**Context** in the menu is what every session is told first, on every project, before the project's brief and before the ticket — the widest frame first, so the most specific is read last and wins:

```
the global context   who you are, what you work with, how you like things written
      ↓
the project's brief  the conventions of this project
      ↓
the ticket           the task
```

Keep it to one screen: it is billed on every ticket. What belongs to one project goes in that project's brief. The same page has **Memory** (what Ponos keeps from one session to the next), **Library** (reference files), **Skills** (the Claude Code skills the sessions get) and, for an admin, **Vault**.

{{shot product/context | The Context page: an editor holding the text every ticket is told, for all projects, and its menu Context, Memory, Library, Skills and Vault. | *Context*: what every ticket is told, whatever its project.}}

## 6. Check it

`ponos projects` lists each project and the repository it leads to on this machine — a tick, or a `!` when a declaration is out of date. `ponos doctor` names any project whose repository cannot be found.

The details are in [The projects database](https://the-ponos.app/docs/board/#the-projects-database) and [The Context page](https://the-ponos.app/docs/console/#the-context-page).
