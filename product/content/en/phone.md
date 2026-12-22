---
name: On your phone
title: Ponos on your phone — decide on your Claude Code tickets, answer questions, get notified
description: The Ponos console fits a phone: the tickets waiting for you first, a pull request decided in two taps, push notifications with the console closed, Telegram or Slack replies, and Tailscale to reach it all.
order: 16
group: anywhere
card: Decide a ticket from your pocket.
---
The two moments that need you — a session asked a question, a pull request is waiting — rarely happen while you sit at the machine running Ponos. So the console is built to be used from a phone, and there are three ways to be told.

## The console, made for a small screen

On a phone, the menu runs along the bottom edge: the board, *Chat*, the projects, the ideas, and **More** for the rest. The bar fits a 360 px screen and never scrolls sideways.

{{shot product/phone-board | The console on a phone: the board, the status chips In progress, Blocked, Paused, and the bottom bar Board / Chat / Projects / Ideas / More. | The board on a phone, the menu at your thumb.}}

The Board page opens on **To handle**: the blocked tickets and the ones in review, one card each — blocked first, then the pull requests to decide, the one waiting longest first. Each card says why the ticket waits and carries its gesture. **Unblock** opens the discussion on the question and its quick replies; **Decide** opens the numbered choices of the pull request. A tap there, a tap on the answer.

{{shot product/phone-ticket | A ticket in review on a phone: In review, Decide, PR #219 open waiting for review, CI running, View the diff. | The pull request, its CI and the files touched — enough to decide without opening GitHub.}}

The Decide tab shows the pull request, its checks job by job, the files it touches with their lines added and removed, and the points the session could not check: enough to merge a green pull request from a phone.

{{film phone | On a phone: the board scrolled to In review, a ticket opened, its decision taken. | From the board to the decision, with one thumb.}}

The recurrences, the projects and the ideas follow the same layout, one panel at a time.

{{shot product/phone-schedules | The recurrences on a phone: each with its cadence, next run and on/off switch. | The recurrences, checked and switched from the phone.}}

## Being told, the console closed

**Push notifications.** *Settings › Communication › Notifications on this device* pushes the bell to your phone, the console closed and the phone asleep — Web Push, with no third party to sign up to: the console signs what it sends with its own key and encrypts it for your browser. A push leaves when the bell rings anew — a question, a pull request to read, failing checks, a failed session — and touching it opens the ticket on the tab its decision is taken in. *Send a test* checks that it arrives. It needs the console over HTTPS, notifications allowed, and on an iPhone the console added to the home screen (*Share → Add to Home Screen*) and opened from there.

{{shot product/bell | The notification bell open over the board: a session waiting for an answer, a case study ready to read, failing checks on a pull request, tickets done. | The bell — what a push brings to your lock screen.}}

**Telegram or Slack**, when you want to answer where you are told: your reply becomes a comment on the ticket and wakes it — see [Telegram](/product/telegram/). And with Ponos's MCP connector, the Claude app on your phone can ask what is waiting and answer a blocked ticket too.

## Reaching it from anywhere

The console listens on the machine's loopback and must not go on the Internet: whoever reaches it can run commands there. **Tailscale** brings it to your phone over HTTPS, inside your tailnet — the same address that push notifications need. `ponos tailscale enable` sets it up; the [Tailscale page](/product/tailscale/) walks through it.

More in [The web console](https://the-ponos.app/docs/console/#the-web-console) and [From your phone, and from Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).
