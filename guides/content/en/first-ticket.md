---
name: Your first ticket
title: Your first Ponos ticket, from the install command to a merged pull request
description: Install Ponos with one command, go through the console's first connection, connect a project, then write a ticket, move it to Ready, follow its session and validate what comes back.
order: 1
---
This guide takes you from nothing to a first ticket validated: about ten minutes, most of them spent reading what Ponos brings back. You need Linux, macOS or Windows through WSL, `python3` 3.11 or newer, `git` and Claude Code — the installer offers to install Claude Code when it is missing.

## 1. Install it

In a terminal:

```sh
curl -LsSf https://the-ponos.app/install | sh
```

The installer checks the machine first and names everything missing at once, each with the command that installs it. Run that, then the install line again. Once it passes, it installs the `ponos` command, starts the daemon that runs the tickets and the console, and opens the console in your browser.

{{film terminal-install | A terminal runs the install command: the machine checked, the repository cloned, the environment built, the command installed, then ponos --version prints the version. | The install line and its real output, then `ponos --version`.}}

## 2. Open the console

The console lives on `http://127.0.0.1:8787`, on your machine only. If the browser did not open, go to that address yourself; if nothing answers, `ponos service run` starts the console and says why it could not.

## 3. Go through the first connection

A fresh console opens on its first connection, in steps, each checked for real before the next:

1. **Language** — the console's, and the one the reports are written in.
2. **Access** — the email and password the console asks for from now on.
3. **Claude provider** — who answers the sessions: the Claude Code CLI signed in as you, an Anthropic API key, or OpenRouter.
4. **GitHub** — the GitHub App in one click, or `gh` if it is already signed in. Code tickets need it for their pull requests.
5. **First project** — see step 4 below.
6. **Channels** — Telegram or Slack, optional.
7. **First ticket** — a short demonstration ticket, played at once, which proves everything holds.
8. **Summary** — one line per thing that has to work, each `ok`, `missing` or `error`.

Every step but the account can be left for later: `/setup` is where they wait.

## 4. Connect a project

On the *First project* step, the repositories found in your workspace folder are each one click from being a project. You can also give a GitHub repository — it is cloned at the first ticket that needs it — or create a project with no code at all. Later, *New project* on the Projects page does the same.

A project with a repository gets code tickets: a worktree, a branch, a pull request. A project without one gets documents, written into the ticket.

## 5. Write a ticket

Click **New ticket** on the Board page. Give it a title, a project, and a brief written the way you would write it to a colleague: what must change, where, and how you will know it is done. Leave the type and the model empty: Ponos picks them and says why in a comment.

## 6. Move it to Ready

**Launch the ticket** puts it in *Ready* (*Save as draft* keeps it aside). A ready ticket starts as soon as one of the daemon's places is free — two by default. **Run now** on its card takes a free place at once.

## 7. Follow it

The card moves to *In progress* and says what the session is doing: *Ponos is working…* and the file it is editing. Open the ticket: its *Activity* tab shows the session's steps as they are written. You do not have to watch — the bell, and your phone if you set it up, tell you when the ticket needs you.

## 8. Read what comes back

A code ticket comes back *In review* with its pull request, its CI and what it cost. Its *Result* tab says what changed in plain words; its *Discussion* tab holds Ponos's report and what is left for you to check. If the session hesitated, the ticket is *Blocked* with a question instead: answer it in the discussion, and the ticket runs again.

## 9. Validate

Click **Decide**, then **Validate**. Ponos merges the pull request the way your repository does — `squash` by default — and the ticket goes to *Done*. Not quite right? Send it back with an instruction instead, and a new session takes it from there.

{{film flow | A ticket is written in New ticket, its card appears in Ready, moves to In progress with its live line, comes back In review with its cost, then Decide and Validate move it to Validated. | The whole way, on the board: written, run, reviewed, validated.}}

The first connection, step by step, is in [the documentation](https://the-ponos.app/docs/console/#the-first-connection); when something does not start, [Troubleshooting](https://the-ponos.app/docs/troubleshooting/#while-installing). Next: [writing a good ticket](/guides/write-a-good-ticket/).
