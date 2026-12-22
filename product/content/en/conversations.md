---
name: Conversations
title: Talk to your workspace: conversations that write tickets, recurrences and projects
description: A conversation is a Claude Code session in your workspace, with your repositories and ponos at hand. Ask it to write a ticket, a recurrence or a project, or type >status to see the board.
order: 6
group: steer
card: Ask, and your workspace writes the ticket.
---
Some things are quicker said than filled in. The bubble in the bottom corner — or **Ctrl+J**, from any page — opens a **conversation** with your workspace: one long Claude Code session started in `workspace_root`, your repositories under its feet and `ponos` on its PATH. *"Create a ticket for the SQLite migration on Trader IA and make it ready"* is a thing it does, not a thing it explains how to do.

{{film chat | "Write a ticket for a dark mode on the pricing page" is typed, the answer is written, and the card of the ticket it created appears under it. | A sentence in, a ticket on the board.}}

## The card of what it touched

Under each answer, one card for every ticket, recurrence, project or goal the conversation created, changed or deleted during that turn: the project's icon, the reference, the title, the status, and *created*, *modified* or *deleted*. A click opens it. Nothing is read off the words of the answer — the console sees the writes themselves.

## Several side by side

The **Conversations** page lists them, newest first, with a title written for you after a couple of exchanges. Next to the list, open several in panels — pick a grid (1×1, 1×2, 2×2…) or *Add a panel*, drag a row onto one — and each answers on its own: send a message in one, switch to another, come back. At most three answer at once; past that a message waits for a free place in its own conversation. Each one picks its model — `opus`, `sonnet`, `haiku`, `fable`, or any OpenRouter model once its key is set.

{{shot product/conversations | The Conversations page with two panels: a new conversation offering Create a project, Create a task, Create a recurring task, >status, >list and >doctor, and one where a ticket for a dark mode was written, with its steps, the answer and the card of the ticket it created (Ready, Acme Website, created). | Two conversations, side by side, each with its own turn.}}

## Six ways in, and `>` commands

An empty conversation offers *Create a project*, *Create a task* and *Create a recurring task* — a sentence written into the bar for you to finish — and three commands run at once: `>status`, `>list`, `>doctor`. A line that starts with `>` is a `ponos` subcommand, run without a shell, its output streamed into the page: `doctor`, `history`, `list`, `logs`, `notify`, `projects`, `schedules`, `status`, `sync`. What starts sessions, updates the code or deletes worktrees stays in a terminal.

While it answers, one line says what it is on, in words rather than tool names, and its steps pile up as cards you can open. **Stop** ends the turn and everything it started; the next message resumes the same session. A message can carry photos, videos and documents, and the microphone dictates.

## Ideas and goals

Two pages feed the same work. **Ideas**: one short session writes ten at once, for the workspace or for a project, each with a relevance score out of 100; *Keep*, *Throw away* (for good), or *Turn into a ticket*, which writes it as a draft. **Goals**: what the tickets are for, each card saying « n of m tickets done » and *Late* past its date. The active goals are given to the session that writes the ideas.

{{shot product/ideas | The Ideas page: scored idea cards, such as 91 for "A public status page for every product", with Throw away, Keep, Turn into a ticket and Create the project, and "Ponos, find me ideas". | Ideas, scored, one click from a draft.}}

{{shot product/goals | The Goals page: goals with their tickets and their progress, one of them late. | What the tickets are for, and how far along.}}

More in [the web console](https://the-ponos.app/docs/console/#the-web-console), [ideas](https://the-ponos.app/docs/console/#ideas) and [goals](https://the-ponos.app/docs/console/#goals). The same workspace can be reached from Claude itself through [the MCP connector](/product/mcp/).
