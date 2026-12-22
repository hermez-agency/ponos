---
name: Slack
title: Slack for Claude Code tickets — questions in a channel, answers in the thread
description: Ponos posts a ticket's question, failure or pull request to a Slack channel, and the answer typed in its thread becomes a comment on the ticket. A Slack app, two scopes, one invitation.
order: 12
group: connect
card: The question in a channel, the answer in its thread.
logo: slack
---
Slack is where a team already is. Ponos posts there the moments that need a person — a session that stopped on a question, a pull request waiting, a run that failed — and **an answer typed in the question's thread lands on the ticket**.

## Answers in the thread

A question is posted to the channel and answered **in its thread**. That is how two tickets can wait at once without their answers being confused — and why a message typed in the channel itself answers nothing unless it names its ticket, by its link or the eight characters Ponos prints everywhere. A room has other conversations in it, and a colleague's "ok" is not an approval of anything.

The answer becomes a **comment on the ticket**, and a comment is what wakes a blocked ticket: the same rules, the same prompt as an answer typed in the console. *yes*, *ok*, *ship it*, 👍 and their opposites are read as a verdict and spelled out for the session; anything else travels verbatim.

{{shot product/ticket-discussion | The Discussion tab of a ticket in review: Ponos's report, "To review — PR #219 · 2 commits · 50 minutes", and the reply box. | A thread answer lands here, as a comment on the ticket.}}

The same moments ring the console's bell, so the channel and the board never tell two stories.

{{shot product/bell | The notification bell open over the board: a session waiting for an answer, a case study ready to read, failing checks, tickets done. | What the channel is told, the bell lists too.}}

## Setting it up

The runner polls Slack: no public URL, no events endpoint to host.

1. On api.slack.com/apps, *Create New App* › *From scratch*.
2. *OAuth & Permissions* › Bot Token Scopes: `chat:write`, and the history scope for where it lives — `channels:history` for a public channel, `groups:history` for a private one, `im:history` for a direct message.
3. *Install to Workspace*, then paste the `xoxb-` token in the console's Settings, which seals it in Ponos's vault (or set `PONOS_SLACK_TOKEN`).
4. `/invite @your-bot` in the channel — the step everyone forgets — and give the channel's ID as `channel`. Its name works too with the `channels:read` scope (`groups:read` for a private channel).
5. `allowed_users = ["U0123ABCD"]`: the member ids of the people whose answers count. Empty, anybody in the channel can answer, and `ponos doctor` says so.

{{shot product/settings-communication | Settings › Communication in the Ponos console: Telegram, Slack and the browser's push notifications. | Slack's token and channel live in Communication.}}

{{film settings | The integration settings one after another: GitHub, Communication, Models and costs, MCP. | Communication, among the other integrations.}}

That last step matters: an answer becomes a comment, a comment wakes the ticket, and a ticket runs a session with every right on the machine. Name the people you would let run a command there — see [who can write a ticket](https://the-ponos.app/docs/server/#who-can-write-a-ticket-can-run-commands-on-that-machine).

## A ticket typed in the channel

A message that opens with `ticket:` is a ticket, not an answer: `ticket: ponos the Stop button is not shown on mobile`. The first word is the project, the first line the title; `ticket!:` puts it straight in *Ready*. Slack's own `/ticket` slash command would need a public URL for Slack to call, which the runner does not have — hence `ticket:`. It works only once `allowed_users` names someone.

## What gets posted

`[notify] events` picks the moments — `blocked`, `failed`, `done` by default — and a weekly or daily **digest** sends the tickets delivered, the cost by project, the merge rate and what waits for a decision. Everything fails quietly: a token that expired or a bot removed from the channel never fails a ticket, and the console's health band says the channel is in error.

{{shot product/phone-ticket | A ticket in review on a phone: In review, Decide, PR #219, CI running, View the diff. | For a decision that needs the diff, the console on the phone.}}

The setup in full is in [Slack — where the team already is](https://the-ponos.app/docs/channels/#slack--where-the-team-already-is). One person on the move? [Telegram](/product/telegram/) is shorter to set up.
