---
name: The ticket
title: A ticket's page: the mission, the result, the discussion and the journal of every session
description: Every Ponos ticket has the same page: the mission you wrote, the result it brings back, a discussion to answer it in, and the activity of each session. You can even correct it while it runs.
order: 2
group: steer
card: Mission, result, discussion and journal.
---
A card opens on the ticket itself, in a window over the board or on a page of its own. It is the same page for every ticket — in the console, in the MCP, in `ponos.db` — and it keeps apart what you asked, what came back, and how it got there.

## A public id you can say out loud

Each ticket has a short id: its project's prefix and a number, `PON-142`, `BA-37`. It is shown after the title everywhere the console draws one, a click copies it, and it is accepted wherever a ticket is named: `ponos show pon-142`, the API, the MCP. The prefix is drawn from the project's name and kept; a ticket that changes project keeps its id.

## Four tabs

- **Mission** is yours. Ponos never rewrites it, and it is the only part of the page a session is told, with the answers in the comments.
- **Result** is what the ticket delivers, ready to use: the post as it will be published, the audit's report, or, for code, what changed in plain words, the files, the pull request and its CI. Every result is a version, never overwritten: **Copy**, **Download**, **Edit**, or **Request a change**, which sends the ticket back with your instruction.
- **Discussion** is the ticket's thread: the runner's reports, your answers, and a message bar to say the next thing.
- **Activity** is the live session, then the journal Ponos writes at the end of each one, with who did what.

{{shot product/ticket-mission | The Mission tab of "Rate limit the search endpoint": its context, What to do, Done when and the Automation block, and a side panel with In review, Decide, the project, type, priority, cost $3.96, model and review setting. | The mission, and beside it where the ticket stands and what it cost.}}

Beside the tabs, a rail stays in sight: the status in the board's colour, one sentence on what it waits for and its gesture (*Decide*, *Unblock*), then the facts — project, type, priority, cost, model, time worked — with the priority, the model, the date and the review changed in place.

{{shot product/ticket-result | The Result tab of a done ticket, "Add a FAQ to the pricing page": what the ticket brought back. | *Result* comes first once the work is over.}}

## The journal of every session

The Activity tab keeps every run the ticket had: how it ended, what it cost, its pull request. A select picks an earlier run; a step of one can even be the start of a new session — *Start again from here* rewinds the conversation, not the files.

{{shot product/ticket-journal | The Activity tab of a done ticket: its past session of 13 steps at $3.92, its merged pull request #441 and View the diff. | Each run is kept, readable step by step.}}

{{film live | The Activity tab while a session works: steps appear one after the other — Read, Grep, Edit, Write, Bash npm test, gh pr create. | The same tab while the session is still writing.}}

## Talking to it in the comments

A ticket that stopped on a question waits in *Blocked*: **answering is the whole gesture**. Your reply puts it back in the queue, and the next session reads it instead of asking again. To ask *why* rather than *redo*, name it — `@claude`, `@ponos` or `@runner` — and it answers in the thread without moving the ticket. That reply runs in plan mode: it talks, it cannot write.

{{shot product/ticket-discussion | The Discussion tab: Ponos's report "To review — PR #219 · 2 commits · 50 minutes" with what to check, and the reply box "Answer Ponos or give it an instruction…". | The report, and the box to answer it.}}

## Correcting it while it runs

A message sent to a ticket whose session is running is not left for later: it is given to the agent. By default it is a correction, handed over after the tool call under way, without stopping the session — « no, not that file ». Tick *Give it once it has finished what it is doing* and it waits for the end of the work instead. Both appear in the journal as a *Message* step, where they landed.

The details are in [a ticket's page](https://the-ponos.app/docs/tickets/#a-tickets-page-the-mission-the-result-and-the-journal), [talking to it in the comments](https://the-ponos.app/docs/tickets/#talking-to-it-in-the-comments) and [correcting a ticket while it runs](https://the-ponos.app/docs/tickets/#correcting-a-ticket-while-it-runs). How the session itself works is on [sessions](/product/sessions/).
