---
name: Review and merge
title: Review and merge Claude Code pull requests from a kanban board
description: A ticket comes back In review with its pull request, its CI and what to check. Decide in one click: validate and Ponos merges it, or send it back with an instruction. Nothing merges unread.
order: 4
group: steer
card: Read the pull request, then decide.
---
A code ticket never lands on your main branch by itself. It comes back in *In review*: branch pushed, pull request opened, yours to read. The card shows whether the checks pass — running, passed or failed — without a trip to GitHub, and carries one button: **Decide**.

{{shot product/board-review | The In review column with its Decide buttons, one card marked "CI failed", below blocked cards with Unblock. | *In review*: the pull requests waiting for your decision.}}

## Read once before you read it

Before anything is pushed, a second, short session reads the branch against the ticket, in plan mode — it cannot write. It looks for what a review finds in a minute: the done criterion not met, a test the ticket asked for and nobody wrote, a generated file or a translation left behind. Not style. With points, the ticket's session is picked up once to fix them, and the pull request opens with a **Review** section saying what was fixed and what was left.

## The Decide tab

Decide shows what the ticket delivered: the session's sentence, the pull request, its checks job by job, the files it touches with their lines added and removed, and the points the session said it could not check. Then the choices, numbered: **Validate**, **Send back with an instruction** — ready-made for red checks, missing tests, a rebase, or any of those points — or **Reject**. Enough to merge a green pull request from a phone. With several to go through, *Decide (N)* takes the column one ticket at a time.

{{shot product/ticket-decide | The Decide tab of "Rate limit the search endpoint": PR #219, 2 commits, its CI, the points to check, and the numbered choices Validate, Send back with an instruction, Add the missing tests, Send back on this point. | The decision, one click away.}}

{{film flow | A ticket written, taken, back In review with its cost, then Decide and Validate, and the card moves to Validated. | From the review to the merge.}}

## Validated: Ponos merges

Validating is a validation of the commit you read: if the pull request received another commit since, it is not merged, and the ticket comes back to review naming both. Otherwise Ponos merges it with `gh`, the way `merge_method` says — **`squash` by default**, `merge` or `rebase` if that is your repository's habit — and the ticket goes to *Done*. A red or still-running CI blocks the merge. A pull request that fell behind its base is replayed onto it first; one that conflicts gets a session that keeps both intentions, then a push with `--force-with-lease`, never `--force`. Merged by hand instead? The ticket moves to *Done* all the same.

## When a merge needs you

A red CI in review sends the ticket back to *Ready* with the failed jobs to fix, five times at most. A conflict that is a real decision — two behaviours that cannot both hold — stops in *Blocked* with the question and one-click answers. **Rebase, resolve and fix** does what it says, twice at most.

{{shot product/blocked | A blocked ticket "Merge conflict on the config schema": Conflict to decide, Ponos's question, and the answers Rebase, resolve and fix, Keep the base's version, Keep the ticket's version, Merge both options, Run it again as it is. | A conflict that needs a choice is asked, not guessed.}}

## Validated without waiting, plan first

For the work you no longer read, *Settings › Review* has one switch per type — Code, Writing, External action, Publication — and a project can have its own; a ticket can say **Never** or **Always** over both. And for a big ticket, *Plan first*: its first session only plans, in plan mode, and waits for your yes before writing a line.

Everything about the merge is in [Validated, and what it sets off](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) and [Review](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you). Reviews left on GitHub itself are read too: see [GitHub](/product/github/).
