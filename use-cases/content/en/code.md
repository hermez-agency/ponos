---
name: Code
title: Turn a ticket into a reviewed pull request with Claude Code
description: Write the ticket, move it to Ready: Claude Code works on its own branch in a disposable worktree, runs the tests, and the ticket comes back with a pull request for you to read. Nothing is merged until you validate it.
order: 1
ticket: Pricing page: add a FAQ under the table
type: Code
project: Landing page — acme/landing
mission: Under the pricing table, add a FAQ of six questions: trial, cancellation, invoices, VAT, seats, refunds. One accordion, closed by default. The answers are in `docs/billing.md`.
capture: The ticket's window in the Ponos console, In review: its result lists the three files changed and links pull request #42, CI green, cost $0.84.
caption: The ticket back in *In review*: what changed in plain words, the files, the pull request and its CI.
---
The ticket most people start with: a change to a repository, written the way you would write it to a colleague. Ponos hands it to a Claude Code session on a branch of its own, and brings it back as a pull request — never as a commit on your main branch.

## The ticket, as you write it

{{ticket}}

A title, a project with a repository, and a few lines saying what *done* means. The type is *Code*; leave it empty and Ponos picks it for a ticket like this one.

## What Ponos brings back

{{capture}}

The session works in a **disposable `git worktree`**, on the ticket's own branch: your working copy and your current branch are never touched. It commits; the runner pushes and opens the pull request afterwards, once there are commits at all. The ticket moves to *In review* with its result — what changed, in plain words, the files, the pull request and its CI — and what is left for you to check.

## What you validate

{{shot product/ticket-decide | A ticket in review in the Ponos console: its pull request, CI checks and the Validate button | The decision stays yours: the pull request, its CI, and *Validate* when you have read it.}}

You read the pull request, as you would a colleague's. Good? Move the ticket to *Validated*: Ponos merges it the way your repository does (`squash` by default) and the ticket goes to *Done*. Not quite? Say what to change in a comment, or send it back to *Ready* with a word in the mission.

Validating is a validation of the commit you read: if the pull request received another commit since, it is not merged, and the ticket comes back to *In review* naming both.

## The guardrails

- **Your repository is never touched**: one worktree and one branch per ticket, two tickets on one project move at once — [what protects your code](https://the-ponos.app/docs/safety/#what-protects-your-code).
- **No push to `main`, no force push**: the guards are a Claude Code hook the session cannot talk its way past.
- **A red CI blocks the merge**, and a pull request that fell behind is rebased first — [Validated, and what it sets off](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off).
- **Read once before the pull request**: a second session can review the diff before you see it — [read once](https://the-ponos.app/docs/tickets/#read-once-before-the-pull-request).

## FAQ

### Does Ponos merge on its own?
Only when you move the ticket to *Validated*, or when you set a project to be validated without waiting for you. By default, every pull request waits for your review.

### Which Claude Code does it run?
Yours: the CLI you are signed in to, on your subscription, or an API key. Each ticket can name its model.
