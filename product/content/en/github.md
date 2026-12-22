---
name: GitHub
title: GitHub and Claude Code — pull requests, CI checks and merges from your tickets
description: Connect GitHub once with an app the console creates for you, or a fine-grained token. Each code ticket comes back as a pull request, its CI is read on the card, and it is merged when you validate.
order: 10
group: connect
card: Pull requests, CI checks and merges.
logo: github
---
Ponos does not replace GitHub: it works through it. It is optional: writing, external actions and publications need none of it. A code ticket ends as a pull request on your repository, its checks are read on the ticket, and the merge happens the moment you move the ticket to *Validated* — never before.

## Connect it in one click

**Settings › GitHub › Connect GitHub** creates a GitHub App of your own. The console posts the app already described to GitHub — private, with the repository permissions a code ticket needs (contents, pull requests and workflows to write; metadata, checks, statuses, actions and issues to read), no organisation permission and no webhook. You accept on GitHub, pick the repositories, and you are back on the settings page, which says *GitHub connected* and lists what the app reaches. Give an organisation's name beside the button to create it there.

{{shot product/settings-github | Settings › GitHub in the Ponos console: the Connect GitHub button and, below it, the fine-grained token option. | *Connect GitHub* creates the app; a fine-grained token is the shorter road.}}

From then on, the clone, the push and the pull request go out with an installation token that lasts an hour and is renewed on its own; commits and pull requests are signed `{app}[bot]`. The app's key and its tokens are sealed in Ponos's vault and never shown.

**Prefer a token?** *Create a fine-grained token on GitHub* opens GitHub's form with the permissions filled in — Contents and Pull requests on read and write, Metadata on read. Paste it back and the console checks it before keeping it: who it belongs to, which repositories it reaches, and what it lacks. Without either, Ponos works through `gh` as it is signed in on the machine, and a `[github]` table maps each owner to one of several `gh` accounts.

## A pull request per ticket

Each ticket works on its own branch, in a disposable worktree. The session commits; the runner pushes and opens the pull request once there are commits. The ticket comes back *In review*, and its **Decide** tab holds what you need to judge it from anywhere: the pull request, its checks as GitHub reports them now — each job by name, green, red or running —, the files touched with their lines added and removed, and the points the session could not check.

{{shot product/ticket-decide | The Decide tab of a ticket in review: PR #219, 2 commits, its CI, the points to check, and numbered choices — Validate, Send back with an instruction, Add the missing tests. | Everything needed to merge a green pull request without opening GitHub.}}

On the phone, the same ticket keeps the same decision.

{{shot product/phone-ticket | A ticket in review on a phone: In review, Decide, PR #219 open waiting for review, CI running, and View the diff. | The pull request and its CI, from a phone.}}

## CI read for you, and merges that wait for it

While a ticket is in review, the daemon asks `gh` for its checks — every 30 seconds while one runs, every five minutes once settled — and the card says *running*, *passed* or *failed*. A red CI or a conflict sends the ticket back to *Ready* with instructions to rebase, read the failed logs and fix the real cause, up to five times by default. Validating merges with `gh`, `squash` unless your repository prefers otherwise, and only the commit you read: a pull request that received another commit since goes back to review.

A merge GitHub refuses, or a conflict that needs a choice, stops the ticket in *Blocked* with one-click answers.

{{shot product/blocked | A blocked ticket, "Merge conflict on the config schema": the conflict to decide, Ponos's question, and answers such as Rebase, resolve and fix or Keep the base's version. | A conflict is a question, answered in one click.}}

{{film flow | A ticket written, picked up, back in review with its cost, then validated and moved to Validated. | The whole road, from the ticket to the merge.}}

## A failed run becomes a ticket

In **Settings › Triggers**, a GitHub preset turns a `workflow_run` that failed on the default branch into a ticket — a draft by default, *Ready* if you trust the source. See [incoming triggers](https://the-ponos.app/docs/tickets/#a-ticket-that-comes-from-a-tool-incoming-triggers) and [Connect GitHub in one click](https://the-ponos.app/docs/configuration/#connect-github-in-one-click); what happens in review is on [the review page](/product/review/).
