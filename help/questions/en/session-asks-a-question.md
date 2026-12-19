---
name: When a session asks
title: What happens when a Claude Code session asks a question?
description: The ticket stops in Blocked with the question, nothing guessed. You are told, you answer in the console, on Telegram or Slack, and the ticket runs again with your answer.
order: 8
---
The ticket stops: it goes to *Blocked* with the question, and nothing is decided in your place.

A session that would have to guess is told to stop and ask instead. Its report says what is done, why it stops, and the question, in one of three kinds: **yes or no**, a **choice** of two to four numbered options, or a **free** question saying what to give.

You are told where you look: the bell in the console, your phone if its notifications are on, Telegram or Slack if you connected them. **Unblock**, on the card, opens the ticket's *Discussion* on the question with one-click answers — *Yes* and *No*, one button per option, *Run it again as it is* — and a field for anything else.

Your answer becomes a comment on the ticket, and that comment puts it back in the queue: the next session reads the question and your answer, and carries on. From Telegram or Slack, *oui*, *ok* or 👍 is a whole answer, and a number picks an option.

{{shot product/blocked | A blocked ticket, Merge conflict on the config schema: Conflict to decide, Ponos's question in the discussion, and one-click answers such as Rebase, resolve and fix, Keep the base's version, Run it again as it is. | A question, and the answers a click away.}}

See [The discussion on a ticket](https://the-ponos.app/docs/tickets/#the-discussion-on-a-ticket), and to answer from afar, [from your phone](/help/reach-ponos-from-your-phone/).
