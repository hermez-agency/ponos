---
name: The board
title: A kanban board for Claude Code: write a ticket, move it to Ready, it runs
description: The Ponos board is the source of truth: fixed statuses, cards that say what each ticket waits for, three views, filters, and a strip that counts the sessions, the places and what they cost.
order: 1
group: steer
card: Every ticket on one kanban, live.
---
The board is where you steer Ponos. It is `ponos.db` drawn as columns, in a console served from your own machine, and nothing on it is a second database: **drag a card into a column and the ticket moves**, and the runner reads the very same board.

{{shot product/board | The Board page: Ready, In progress and Blocked columns, ready cards with Run now, cards in progress saying "Ponos is working… Editing src/…", and the filters and views above them. | The board, live: what is ready, what is being written, what stopped.}}

## The columns, and the two gestures

The statuses are fixed — they are not settings, and `ponos doctor` checks the board has every one of them.

| Status | What it means |
| --- | --- |
| **Draft** | still being written; never picked up |
| **Waiting** | meant to run, but its date or the tickets it comes after are not there yet |
| **Ready** | precise enough for an agent: this is the gesture that starts work |
| **In progress** | claimed by the runner, a session on it |
| **In review** | branch pushed, pull request opened: yours to read |
| **Validated** | you said yes: Ponos merges, or publishes, then closes it |
| **Done** | merged, published, out |
| **Blocked** | a question, a missing access, something broken — the card says which |
| **Paused** | you stopped it on purpose; its worktree and branch are kept |
| **Cancelled** | given up, struck through, never run |

Two of them make the runner act: *Ready* asks for the work, *Validated* accepts it. Everything else reports.

## A card says three things

Its title; where it stands, with the one gesture it waits for as a filled button — *Make ready*, *Unblock*, *Decide*, *Pause* — and everything else behind *…*; then one quiet line: the sub-type, the project, the priority when it is not the middle score, the age and the cost. A card in progress says *Ponos is working…* and what it is on. A ready card carries **Run now**, which gives it a free place at once.

{{shot product/board-review | The board scrolled to Blocked, Paused and In review: blocked cards naming their cause (Credentials missing, Worktree in the way, Empty ticket) with Unblock, and review cards with Decide, one marked "CI failed". | A blocked card names its cause; a card in review offers *Decide*.}}

## Writing a ticket

*New ticket* (or the **N** key) opens the form: a title, the brief in Markdown, the project, the type — left on *Auto*, the runner deduces it —, the priority, the model, and *Scheduled for* (*in 1 h*, *tonight*, *tomorrow morning*…, or a date). *Plan first* asks for a plan and your yes before any code. **Ctrl+Enter** creates it from any field.

{{shot product/new-ticket | The New ticket dialog filled in: "Add a dark mode to the pricing page", its brief in Markdown, project Acme Website, the type choices, priority, Scheduled for shortcuts, Plan first and model. | *Launch the ticket* sends it to the queue; *Save as draft* keeps it for later.}}

{{film flow | A ticket written in New ticket lands in Ready, is taken into In progress with its live line, comes back In review with its cost, is decided and validated, and moves to Validated. | The whole way, from *New ticket* to *Validated*.}}

## Three views, one search

**Columns**, **List** and **Agenda** show the same tickets: the list as rows whose fields you pick, the agenda on the day and hour each ticket is scheduled for, with the runs your recurrences will make drawn beside them. The search bar finds every word typed — title, pull request number, short id — and the filters combine with it: *Project*, *Status* and *Priority* in sight, *Type*, *Sub-type*, *Model*, *Period* and *Other* behind *Filters*. It all lives in the address, so a filtered board is a link you can send.

## The strip and the statistics

Over the columns, one strip carries the runner's figures: the sessions writing, the places taken (click them to see which ticket holds each one, and why the others wait), the tickets handled and what they cost, **Pause** for Ponos as a whole, and the *Journal*. Above it, the period's statistics: **Open**, **Closed**, **Created** and **Spent**, the activity day by day, the tickets created by type and sub-type, and by project. *Export (CSV)* downloads one row per session, to re-bill a project.

{{shot product/dashboard | The top of the Board page: the strip with sessions, places 0/2, Pause, tickets handled, dollars spent and Journal, then the Open, Closed, Created and Spent cards, the activity chart and the tickets created by type and by project. | The period at a glance: seven days by default, or 24 hours, thirty days, or your own dates.}}

Every status is detailed in [the statuses](https://the-ponos.app/docs/tickets/#the-statuses), and the whole page in [the web console](https://the-ponos.app/docs/console/#the-web-console). What happens once a card is opened is on [the ticket](/product/tickets/).
