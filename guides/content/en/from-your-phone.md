---
name: From your phone
title: Follow and answer Claude Code tickets from your phone with Ponos
description: Reach the Ponos console from your phone through Tailscale or a server, get its notifications with the console closed, and answer a blocked ticket or validate a pull request in a tap — or a word on Telegram or Slack.
order: 5
---
The two moments a ticket needs you — a question asked, a pull request waiting — rarely come while you sit at your desk. This guide puts the console on your phone, its bell in your pocket, and lets you answer in a word.

## 1. Choose how your phone reaches the console

The console listens on `127.0.0.1:8787`, on its own machine only — on purpose, since it starts sessions that run code. Two ways to reach it from elsewhere:

- **Ponos on your own machine: Tailscale.** A private network between your own devices, free for personal use; no port opened on the Internet. Steps 2 to 4.
- **Ponos on a server behind a domain** (the Dokploy template): open its address on your phone and sign in. Skip to step 5.

## 2. Put the machine and the phone on one tailnet

On the machine that runs Ponos, create a Tailscale account, then on Linux:

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

On your phone, install the Tailscale app and sign in to the same account.

## 3. Serve the console on your tailnet

```sh
sudo tailscale serve --bg 8787
```

Tailscale relays to the console over HTTPS and prints its address, `https://<machine>.<tailnet>.ts.net`. The first time, it may ask you to enable HTTPS for your tailnet.

Never `tailscale funnel` on the console: Funnel puts it on the public Internet, with a runner that runs code behind it.

## 4. Give Ponos that name

In **Settings › Public address**, or under `[web]` in the configuration (`ponos config`):

```toml
[web]
url = "https://<machine>.<tailnet>.ts.net"
```

The console answers that name, and that one only.

## 5. Open the console on your phone

Open the address and sign in as on the machine: your email and password. The console is drawn for the phone — the Board page opens on **To handle**, the blocked tickets and those in review, one card each with its gesture, and a bar at the bottom leads to *Board*, *Chat*, *Projects*, *Ideas* and *More*.

{{shot product/phone-board | The console on a phone: the board with its status chips In progress, Blocked, Paused, and the bottom bar Board, Chat, Projects, Ideas, More. | The board on a phone: one column at a time, the bar at the bottom.}}

## 6. Turn on the notifications

In **Settings › Communication › Notifications on this device**, switch them on, then **Send a test**. The phone is then told when the bell rings — a session stopped on a question, a pull request ready to read, checks failing, a session failed — even with the console closed and the phone asleep. Touching one opens the ticket where its decision is taken.

Three conditions, which the card names when one is missing: the console over HTTPS (Tailscale gives it one), notifications allowed for the site, and on an iPhone the console added to the home screen (*Share › Add to Home Screen*) and opened from there.

## 7. Decide from the phone

**Unblock** opens a blocked ticket's discussion on its question, with one-tap answers. **Decide** on a ticket in review shows what it delivered — the pull request, its checks one by one, the files it touched — then the choices: validate, send back with an instruction. Enough to merge a green pull request without opening GitHub.

{{film phone | On a phone: the board scrolled to In review, a ticket opened, its decision taken. | From the board to the decision, on a phone.}}

{{shot product/phone-ticket | A ticket in review on a phone: In review, the Decide button, pull request 219 open waiting for review, its CI running, and View the diff. | A ticket in review, as the phone shows it.}}

## 8. Or answer in a word, on Telegram or Slack

A bot on Telegram or Slack sends you the question, and your reply lands on the ticket as a comment — the same comment that wakes a blocked ticket. *yes*, *oui*, *ok*, 👍 count as a yes; *no*, *stop*, 👎 as a no; a number answers a numbered choice.

For Telegram: create a bot with @BotFather, type its token in the console's Settings, say anything to the bot, then run `ponos notify --pair`, which finds your chat. `ponos notify` sends a first message. A message that opens with `/ticket` even writes a ticket from your phone, once `allowed_users` names who may.

The whole of it is in [Telegram and Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) and, for the tailnet, [From your phone, and from Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).
