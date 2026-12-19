---
name: External action
title: Automate DNS changes with Claude Code — with a before and after log
description: Add DNS records, change a service's setting, update a deployment: Claude Code does it in the browser or the service's console, logs every change with its value before and after and how it was checked, and stops at its first doubt.
order: 3
ticket: Add the DNS records for mail.acme.example
type: External action
project: Infrastructure — no repository
mission: Our mail provider asks for three records on acme.example: the MX, the SPF and the DKIM key given in their dashboard. In the registrar's DNS zone, nothing else changes. Check that they answer.
capture: The ticket's window in the Ponos console, Done: its result is a table of three DNS records — MX, SPF and DKIM — with their value before, after, and the dig check that confirmed each.
caption: The ticket in *Done*: one line per record, before and after, and the check that proves it.
---
Some work happens outside any repository: a DNS zone at the registrar, a setting in a dashboard, a redeployment. It is tedious, and it is the kind of change you want written down. An external action does it, and writes it down.

## The ticket, as you write it

{{ticket}}

Say what to change, where, and what must not move. Values the ticket does not give — a key only the provider's dashboard shows — the session goes and reads; a value it would have to guess, it asks for.

## What Ponos brings back

{{capture}}

An external action runs with **the browser allowed** — Ponos's own, signed in to the services you connected, or Claude in Chrome — and no repository to change. Its result is the **log of every action**: where, what changed, the value before and after, what was checked. What was left for a person to do is said too, even when it is nothing.

## What you validate

{{shot product/ticket-journal | The Journal tab of a ticket in the Ponos console, every step of the session dated | Each step of the session is written in the ticket's journal, dated, to read before you validate.}}

The change is made when the ticket comes back: what you review is the log. Compare it with what you asked; the *before* column is what you would put back if something were wrong. A ticket that touches the outside world never runs on a guess — see below.

When you would rather read the change before it is made, split it in two: a writing ticket that prepares the exact records, then the external action once you have read them.

## The guardrails

- **It stops at its first doubt**: a wrong account, a value the ticket does not give, a record that already exists differently — the ticket goes to *Blocked* with the question rather than acting — [the type of a ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket).
- **Keys never in the ticket**: the vault hands each project only its own tokens, masked wherever they are printed — [the vault](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault).
- **Its own browser, its own sign-ins**: one profile per service, one session at a time on it — [Ponos's browser](https://the-ponos.app/docs/configuration/#ponoss-browser-external-tickets-that-sign-in-on-their-own).
- **A doubtful type is asked, not guessed**: a ticket that could be a text or an action is never run as the more dangerous one without you.

## FAQ

### Which registrars and services does it work with?
Any that a browser can reach, or that has an API or an MCP server on your machine. The session uses what is there; the ticket can say which.

### Can it undo a change?
The log keeps the value before each change, so a second ticket — *put back what PON-142 changed* — has everything it needs.
