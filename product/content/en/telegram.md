---
name: Telegram
title: Telegram for Claude Code tickets — be told, and answer with one word
description: Ponos writes to you on Telegram when a ticket asks a question, fails or is done, and what you reply lands on the ticket as a comment. Set up in two minutes, no public URL, no webhook.
order: 11
group: connect
card: Be told, and reply with one word.
logo: telegram
---
The two moments that need you — a session asked a question, a pull request is waiting — are exactly the ones you are least likely to be at your desk for. With Telegram, Ponos tells you where you already are, and **what you answer there lands on the ticket**.

## What a message carries, and what your answer does

A message names the ticket and its project, says what happened in a sentence, gives the question and its options when there is one, and the ticket's link. You answer `2`, or *yes*, or a sentence. The runner turns it into a **comment on the ticket**, opened with *Answered from Telegram by …*, and a comment is already what wakes a blocked ticket: a *oui* typed on a phone travels exactly the path a *oui* typed in the console does.

*yes*, *ok*, *go*, 👍 — and *no*, *stop*, *cancel*, 👎 — are read as a verdict and spelled out for the session, which never saw the notification; anything else travels verbatim. Answers are read at the top of each run. Which question an answer belongs to is settled narrowest first: a Telegram reply to the runner's message, then a ticket named in the text, then the last question asked.

{{shot product/ticket-discussion | The Discussion tab of a ticket in review: Ponos's report, "To review — PR #219 · 2 commits · 50 minutes", and the reply box below. | Where your Telegram answer lands: the ticket's discussion, as a comment.}}

The same moments ring the console's bell, so nothing said on Telegram is missing from the board.

{{shot product/bell | The notification bell open over the board: a session waiting for an answer, a case study ready to read, failing checks on a pull request, tickets done. | The bell lists what Telegram tells you.}}

## Setting it up

No public URL, no webhook, no domain: the runner *polls* Telegram, which is why this channel works on a laptop behind a home router.

1. Talk to @BotFather, `/newbot`, and type the token in the console's Settings, which seals it in Ponos's vault (or set `PONOS_TELEGRAM_TOKEN`).
2. Open the chat with your new bot and say anything to it.
3. Run `ponos notify --pair`: it reads that message and writes the chat id into your configuration.
4. `ponos notify` sends you a first message.

{{shot product/settings-communication | Settings › Communication in the Ponos console: Telegram, Slack and the browser's push notifications. | Telegram is set up here, beside Slack and push.}}

{{film settings | The integration settings one after another: GitHub, Communication, Models and costs, MCP. | Communication sits among the other integrations.}}

Only the paired chat is ever read; messages from any other chat are dropped. In a **group**, name who may answer with `allowed_users = [123456789]` under `[notify.telegram]` — everybody else is read past, and `ponos doctor` warns about a channel that answers to anybody.

## Choosing what wakes you

`[notify] events = ["blocked", "failed", "done"]` lists the moments worth a message: `blocked` expects an answer, `done` is a pull request waiting, `failed` is a log to read. `replies = false` keeps the messages and stops the listening. A **digest** — daily or weekly — sends the tickets delivered, the cost, the merge rate and what waits for a decision, computed from `ponos.db` without a session.

## Writing a ticket from Telegram

A message that opens with `/ticket` is a ticket, not an answer: `/ticket ponos the Stop button is not shown on mobile`. The first word is the project; `/ticket!` puts it straight in *Ready*. A voice message captioned `/ticket <project>` is transcribed when an OpenRouter key is set. This works only when `allowed_users` names someone.

{{shot product/phone-ticket | A ticket in review on a phone: In review, Decide, PR #219, CI running, View the diff. | When the answer needs more than a word, the console on the phone.}}

The whole channel is in [Telegram — the two-minute channel](https://the-ponos.app/docs/channels/#telegram--the-two-minute-channel); a team in a shared room may prefer [Slack](/product/slack/).
