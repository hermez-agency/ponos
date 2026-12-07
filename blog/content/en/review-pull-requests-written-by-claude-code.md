---
title: "How to review the pull requests a coding agent writes: a checklist that fits in ten minutes"
description: Reviewing pull requests written by Claude Code is not reviewing a colleague's. A practical routine on a demo board — read the brief first, use the agent's own self-review, send changes back from GitHub, and merge exactly the commit you read.
date: 2026-12-07
tags: [Ponos, Claude Code, pull request, code review, coding agent, use case]
lang: en
translation: relire-les-pull-requests-d-un-agent-de-code
category: Use cases
---

The first week you let a coding agent work through your backlog, the bottleneck
moves. Writing the code is no longer the slow part; **reading it is**. Ten tickets
done overnight means ten pull requests on Monday morning, each written by
something that never had a chance to ask you a question. If you review them like
a colleague's, you will either drown or start clicking *Merge* without reading.

This post is the routine we use to review the pull requests Claude Code writes
through Ponos, on a demo board with made-up data. It takes about ten minutes per
pull request, and most of it is arranged so that the boring checks are already
done when you arrive.

## Why an agent's pull request needs a different review

A colleague who is unsure about something asks. A session running alone cannot:
it picks an interpretation and goes on. So the usual failure is not sloppy code,
it is **a confident answer to a slightly different question** — a test that was
asked for and never written, a generated file that was not regenerated, a
*done* criterion met in words only.

That tells you where to look. You are not hunting for typos; you are checking the
diff against the ticket.

## Step 1: read the brief, not the diff

Open the ticket before the pull request. In Ponos the ticket's page opens on the
**Result**: what changed and why in plain words, then the pull request, the state
of its CI and the files touched. Under it, the session's report is split the same
way every time: *what was done*, *to validate* (the choices someone should
confirm), *checked* and *not checked*.

![A ticket in review in Ponos's console: its brief, its pull request, its cost and its checks.](console/ticket-light.webp "A ticket in review on the demo board: the result first, the brief below it.")

Read *To validate* and *Not checked* first. They are the agent telling you where
it was unsure, and they are the shortest path to the one decision that is
really yours. Then re-read the **Done when** list of the brief: those are the
sentences you will check the diff against.

## Step 2: let a second reading go first

Before anything is pushed, Ponos starts a second, short session that reads the
branch in plan mode, where it cannot write. It is given the ticket (its *Done
when* first), the project's `AGENTS.md` or `CLAUDE.md`, and the diff, and it
looks for what a reading against the ticket finds in a minute: a criterion not
met, something asked and not done, missing tests, a generated file or a
translation left behind. Style is not its business.

If it raises points, the ticket's own session is picked up once to fix what it
agrees with and to say, point by point, what it fixed and what it left. The
pull request opens whatever happened, with a **Review** section in its
description that lists all of it.

For you, that section is a map. *Nothing blocking* means the cheap mistakes were
looked for. A point marked as left is a place where the agent and a reviewer
disagreed, which is exactly where your attention is worth the most. The pass
costs a little and is added to the ticket's cost, and a project can switch it off
in its settings.

## Step 3: check the diff against the *Done when*

Now read the diff, with the list in hand. A few questions are enough:

- **Is every sentence of *Done when* visible in the diff?** A test that was red
  before and green now is something you can see; "handles the empty case" is
  not, until you find the line.
- **Did it stay inside the scope?** Files outside the module the brief named are
  the first thing to look at, and the only place where an agent's good intentions
  turn into noise in your history.
- **Do public names still exist?** Renamed exports are the quiet breakage that a
  green CI does not always catch.
- **Is anything generated, translated or documented elsewhere?** The second
  reading looks, but you know your repository.

Two things are *not* on the list, on purpose. Whether the code compiles and the
tests pass is the CI's job, and Ponos shows its state on the card: a red check
wins over a running one. And what the agent was allowed to do at all was decided
earlier — before each tool call, a hook checks the call against the project's
guards, so a push to the main branch, a force push or a branch deletion is
refused unless you allowed it.

## Step 4: say what is wrong where it is wrong

You have three ways to send work back, and none of them means starting over.

- **Request a change** on the ticket. It writes your instruction on the ticket and
  puts it back in *Ready*; the next session reads the result as it stands and
  hands back a new version, the previous one kept.
- **Review on GitHub.** If you would rather read in GitHub, do it there. Ponos
  reads the reviews and line comments of its pull requests about once a minute. A
  review that **requests changes**, or a comment that opens on `@ponos`, puts the
  ticket back in *Ready*. The session resumes on the same branch, pushes, and
  answers each comment in its thread: what changed, or why nothing did.
- **Do nothing about a red CI.** A ticket in review whose checks end red, or whose
  pull request no longer merges, goes back to *Ready* by itself, with a comment
  telling the next session to rebase, read the failing logs and fix the cause —
  without disabling a test or lowering a threshold. It happens at most five times
  by default, shown on the card as *CI retry n/5*, then the ticket is blocked and
  waits for you.

A ticket that stopped short of its merge — a conflict, a base that moved —
offers one more button, **Rebase, resolve and fix**, which asks for exactly that
in one click.

## Step 5: merge the commit you read

When the pull request is right, merge it yourself, or move the ticket to
**Validated** and let the runner do it. The second option has one property worth
knowing: validating is a validation of **the commit you read**. Ponos notes the
head of the pull request when the ticket enters review, and again after every
push it makes itself. If another commit has landed by the time you validate, the
ticket is *not merged*: it goes back to *In review* with a comment naming both
commits, and the new one is the one to read. A red or still-running CI blocks the
merge too.

![The demo board: drafts, ready tickets and running tickets, each card showing its priority, its model and its project.](console/board-light.webp "The board: a ticket you have not read stays in review, whatever the agent does after.")

Nothing is ever merged behind your back. The decision is yours; only its
consequence is automatic.

## The routine, in one list

1. Read *To validate* and *Not checked* in the result.
2. Read the **Review** section of the pull request: what was raised, what was left.
3. Check the diff against *Done when*, then the scope, then public names.
4. Send anything wrong back where you found it — console or GitHub.
5. Validate, and let the runner merge the commit you read.

The better the brief, the shorter this gets. A precise *Done when* is the thing
the agent aims at, the second reading checks and you verify.

## Try it on your own backlog

The [installation guide](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md)
takes a few minutes on Linux or macOS. Write one small ticket with a *Done when*
list, move it to *Ready*, and review what comes back with the routine above. The
[ticket guide](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md)
describes every status and gesture used here.

*A Hermez product.*
