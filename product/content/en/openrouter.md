---
name: OpenRouter and models
title: Claude Code on your subscription, an Anthropic API key or OpenRouter — who answers your tickets
description: Every Ponos session is Claude Code, paid for one of three ways: your signed-in subscription, an Anthropic API key, or OpenRouter. Pick the provider and default model, set one per ticket, and watch what it costs.
order: 13
group: connect
card: Subscription, Anthropic key or OpenRouter.
logo: openrouter
---
Every session Ponos starts is Claude Code, and Claude Code has to be paid for by somebody. On a laptop the answer is usually already there — `claude` was signed in once, on your subscription. On a server, or for other models, it is a choice, made in **Settings › Models and costs**.

## Three providers

| Provider | What it is | What goes with it |
|---|---|---|
| Claude Code CLI | Claude Code signed in as you, `claude auth login` once on that machine | Your subscription. The only one that keeps Claude in Chrome, and whose credits come in windows Ponos waits for. |
| Anthropic API key | `ANTHROPIC_API_KEY`, in Ponos's vault or the environment | Billed by the token. No browser, nothing to wait for. |
| OpenRouter | `OPENROUTER_API_KEY` | The sessions run there, and a model is an OpenRouter slug. No browser, nothing to wait for. |

{{shot product/settings-models | Settings › Models and costs in the Ponos console: the provider — Claude Code CLI on your subscription, an Anthropic API key, or OpenRouter — and the default model. | The provider and the default model, in one card.}}

A key typed there is sealed in Ponos's vault, never written to `config.toml`, and never comes back to the browser: the field says *set · ends …abcd*, **Test the connection** asks Anthropic whether it works, and **Forget** removes it. An Anthropic key is handed to a session only when it is the provider — given to a CLI session it would quietly replace your subscription.

## OpenRouter, two ways

An OpenRouter key is one account in front of every model provider. Set it, and it is simply *there*, in the environment of every session, as `OPENROUTER_API_KEY`: a ticket can have another model write the copy or transcribe an audio file and pay for it, without the runner knowing what any of those are. The key also powers the console's microphone: dictated messages are transcribed by `openai/whisper-1` by default.

Choose **OpenRouter** as the provider and the sessions themselves run there: Claude Code speaks to OpenRouter instead of Anthropic, and a model becomes a slug such as `openai/gpt-5` or `anthropic/claude-sonnet-4.5`. Two things go with it: Claude in Chrome does not load, and the bill is OpenRouter's, so there is no subscription window left to wait for.

{{film settings | The integration settings one after another: GitHub, Communication, Models and costs, MCP. | Models and costs, between Communication and MCP.}}

## A model per ticket, a cost per ticket

The default model is `runner.model`; a ticket, an agent or a conversation can name its own. The ticket's side panel shows what it ran on and what it cost, next to the time worked.

{{shot product/ticket-mission | A ticket in review, "Rate limit the search endpoint": its mission on the left, and on the side its status, type Code / Security, cost $3.96, model opus and time worked. | The model and the cost, on the ticket itself.}}

Before it starts, a ticket in *Ready* shows an estimate — the median cost and duration of similar tickets, and what one in five went past — once at least five of them reported a cost. The top of the board adds it all up.

{{shot product/dashboard | The top of the Board page: sessions, places 0/2, Pause, tickets handled and dollars spent, then the statistics Open, Closed, Created, Spent with the activity chart. | What was spent, beside what was done.}}

## Limits that hold

On the subscription, Ponos keeps a reserve of each window — 5 % by default — so your own terminal is never left with nothing, and a spent window puts tickets back in *Ready*, waiting for credit, instead of failing them. With an API key or OpenRouter, `[budget]` draws lines in dollars: `daily_usd` stops anything new past the day's total, `per_ticket_usd` stops a session at its limit and blocks the ticket with the reason.

Details in [Who answers the sessions](https://the-ponos.app/docs/configuration/#who-answers-the-sessions), [Every other model](https://the-ponos.app/docs/configuration/#every-other-model) and [Spending limits](https://the-ponos.app/docs/credits/#spending-limits).
