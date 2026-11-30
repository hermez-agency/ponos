---
title: "A Waiting column, tickets you can edit from Claude, and a 95% limit that reads your real usage: what's new in Ponos"
description: What was merged on Ponos's main since last week — a Waiting status for tickets that are scheduled or come after others, edit and delete tickets from the MCP, a credit limit that reads the subscription itself, quieter board cards and archived projects.
date: 2026-11-30
tags: [Ponos, Claude Code, MCP, backlog, scheduling, credits]
lang: en
translation: une-colonne-en-attente-modifier-ses-tickets-depuis-le-mcp-une-limite-qui-lit-la-vraie-conso
category: Product updates
---

Last week's update was about control over a session that is running. This one is
about everything around it: the tickets that are not ready *yet*, the tickets you
want to change after writing them, the credit you do not want to burn, and a board
that asks less of your eyes. Everything below is merged on `main`.

If you are new here: **Ponos** turns a ticket moved to *Ready* into a Claude Code
session on a disposable `git worktree`, and brings it back as a pull request or a
written page. The board is the source of truth. Here is what changed, grouped by
what it changes for you.

## A Waiting column, so that Blocked means "a human is needed"

Until now, a ticket with a date still ahead, or one that had to come after another,
sat in *Ready* held back by the runner, saying nothing on the board. And *Blocked*
should mean that a person has something to do: a question, a missing access, a red CI
nobody can repair. A ticket whose moment has simply not come needs nobody.

Ponos now has a **Waiting** column for exactly that, between *Draft* and *Ready*. A
ticket lands there when it is made ready while:

- its **Scheduled** date is still ahead, or
- it **comes after** other tickets (an `Après` relation) that are neither *Done* nor
  *Validated*.

The card says what it waits for — « Waits for PON-36 (in progress) », each ticket a
link, or « Starts on … » for a date. The runner never takes a waiting ticket. The
daemon looks at the column every ten seconds and moves a ticket to *Ready* by itself
once its date has passed and everything it waits for is finished. Nothing to tick
again, no comment to write.

That makes chains cheap. A migration in eight steps, or four tickets that all need
one pull request merged first, no longer run side by side with each of them paying a
session to discover that what it needs is not there. You name what a ticket comes
after on its page (*Waits for*), in the API, in the MCP (`after` on `create_task` and
`update_task`) or in the CLI:

```sh
ponos edit PON-40 --after PON-36,PON-35
```

A loop is refused and spelled out — `circular dependency: PON-1 → PON-2 → PON-1`. And
if a ticket you wait for is **cancelled**, yours goes to *Blocked*, because that one
*is* a decision: remove the dependency, or give up this ticket too.

## Edit, move, comment and delete a ticket from Claude

Ponos's MCP connector already created projects, goals and recurrences. It could not
touch a ticket once it existed. It now can, through the same paths as the console:

- **`update_task`** changes the title, the brief, the `On` prompt, priority, model,
  validation, project, type, sub-type or date. A field you leave out does not change;
  an empty one clears it. Everything is checked before anything is written, and a
  ticket that is running keeps its title, brief, type, sub-type and project.
- **`move_task`** moves a ticket to *draft*, *paused*, *blocked*, *review*, *failed* or
  *cancelled*, with a `from` guard against a race. Never to *ready*, *validated* or
  *done*: those stay `launch_task` and `apply_solution`.
- **`comment_task`** writes a comment, as a reply from the console does.
- **`delete_task`** works in two steps like `launch_task`: without `confirm`, nothing
  is written, and a ticket that is running is refused.

The command line follows: `ponos on <ticket> "prompt"` writes a ticket's `On` prompt,
and `ponos edit <ticket> --title … --priority …` changes the rest. An `On` prompt
written after the fact starts from the status the ticket has at that moment, so the
next change fires it.

In practice: you are in a Claude conversation, look at your backlog, say "move the
two oldest drafts to *paused* and push the migration ticket to Monday morning", and
that is done — under the console's rules, not around them.

## A 95% limit that reads the subscription itself

Ponos keeps a share of your Claude subscription for the terminal you open yourself:
by default it starts nothing past 95%. That limit had a flaw we found by looking at
our own machine. It read the cache that Claude Code fills for `/usage`, and only an
interactive session refreshes that cache. Ours was weeks old; both windows had long
been "reset", and `ponos status` said 0% while the subscription stood at 16% and more.

It is fixed in the direction that matters:

- Ponos now asks the subscription's usage endpoint itself, with the sign-in the CLI
  already keeps (read, never written), at most every three minutes.
- **A reading older than 15 minutes, or one that fails, means "unknown" — never 0%.**
  `ponos status`, `ponos doctor` and the console say « usage unknown — last reading
  on 19/11 15:44 », you get one notification, and the runner carries on. The limit
  applies from the first fresh reading.
- Settings › Credits shows the 5-hour session and the week, with their percentage,
  reset time and the hour of the reading, and the threshold is set there too —
  « Stop at 95% », from 50 to 100.

Past the line, nothing new starts; what is running finishes; a pull request you
validated this morning is still merged.

## A board that asks less of your eyes

Board cards said everything at the same level: title, priority pill, sub-type, model,
goal, alert, buttons, footer. A 900-pixel column showed three. They now read in three
levels: the **title**; the **state and the one action expected** — « Ponos is
working… », the cause of a block, a single filled button; then a **quiet line** with
sub-type, project, priority, age and cost. Other gestures sit behind *…*. Priority is
written on that quiet line (« Priority 80 ») and only when it is not the default 50:
a card that says nothing is a card waiting its turn. You see five cards per column at
1440 × 900.

Two smaller things, for people with many projects. **Archive** a project from its “…”
menu: it leaves the list and the pickers, gets no ideas, lets its recurrences go by
(each skipped occurrence is noted), and the *Archived* filter shows the archived ones
alone when you want them back. And the vault's new-entry form now corrects a name
instead of refusing it (`umami login` becomes `UMAMI_LOGIN`) and tells you what is
wrong while you type.

## When you get it

All of this is listed under *Unreleased* in the changelog and reaches your
installation with the next release. The guide describes each part:
[tickets that come after another](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md#a-ticket-that-comes-after-another),
[the credit limit](https://github.com/hermez-agency/ponos/blob/main/guide/credits.md#stopping-before-the-wall),
[archiving a project](https://github.com/hermez-agency/ponos/blob/main/guide/board.md#archiving-a-project)
and [the command line](https://github.com/hermez-agency/ponos/blob/main/guide/usage.md).

## Try it

The [installation guide](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md)
takes a few minutes on Linux or macOS. Write two tickets, make the second one come
after the first, and move both to *Ready*: watch the second one wait, then start on
its own.

*A Hermez product.*
