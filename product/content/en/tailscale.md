---
name: Tailscale
title: Reach the Ponos console from anywhere with Tailscale — on your tailnet, never on the Internet
description: The console runs Claude Code sessions with every right on the machine, so it never goes public. Tailscale brings it to your phone and laptops over HTTPS, inside your tailnet; only the MCP connector goes out.
order: 17
group: anywhere
card: Reach the console, never make it public.
logo: tailscale
---
The Ponos console listens on `127.0.0.1`, and for a good reason: it starts Claude Code sessions with `bypassPermissions`, so whoever reaches that port can run commands on the machine. Widening it is a decision. Tailscale is the way to reach it from your phone or another computer **without ever putting it on the Internet**.

## The console, inside your tailnet

`tailscale serve --bg 8787` relays `https://<machine>.<tailnet>.ts.net` to the loopback console, for your devices only, with Tailscale's certificate. Set `web.url` to that address: the console answers that name, and still turns any other away. Never `tailscale funnel` on the console itself — that one is the whole Internet.

Ponos packs this into one command. `ponos tailscale enable` publishes **two doors**, kept apart:

| Door | Address | Who reaches it |
|---|---|---|
| Console | `https://<machine>.<tailnet>.ts.net:8443` | your devices on the tailnet |
| Connector | `https://<machine>.<tailnet>.ts.net/mcp` | the Internet — `/mcp`, `/oauth`, `/.well-known` and `/api/hooks`, no other path |

Claude's connectors are called from Anthropic's servers, which are not on your tailnet; so the MCP endpoint alone goes through Funnel, behind its OAuth sign-in. As a second lock, the console answers 404 to any other path on a request that came through Funnel.

{{shot product/phone-board | The console on a phone: the board, status chips In progress, Blocked, Paused, and the bottom bar Board / Chat / Projects / Ideas / More. | The console, on a phone on the tailnet.}}

## Setting it up

1. **On the machine**: install Tailscale and `sudo tailscale up`. In the admin console, turn on *MagicDNS* and *HTTPS certificates*, and allow Funnel for this machine.
2. **On the phone**: install the Tailscale app, sign in with the same account, open the console's address and sign in with its email and password.
3. **Set `web.url`** to `https://<machine>.<tailnet>.ts.net`, then `systemctl --user restart ponos-web`.
4. **Publish**: `ponos tailscale enable`. `ponos tailscale` prints both addresses and whether they are up.

A `ponos-tailscale` unit looks every 30 seconds: while the laptop sleeps or changes network it waits, then puts the serve configuration back if it drifted. Nothing turns it on but you, and `ponos tailscale disable` takes both doors down.

{{shot product/phone-ticket | A ticket in review on a phone: In review, Decide, PR #219 open waiting for review, CI running, View the diff. | Decide on a pull request from anywhere the tailnet reaches.}}

{{film phone | On a phone: the board scrolled to In review, a ticket opened, its decision taken. | From the board to the decision, on a phone.}}

## What HTTPS opens

The address over HTTPS is also what lets the console push its bell to your phone: **Settings › Communication › Notifications on this device** needs the console on HTTPS, which `ponos tailscale` gives it.

{{shot product/settings-communication | Settings › Communication in the Ponos console: Telegram, Slack and the browser's push notifications. | Push notifications need HTTPS: the tailnet address provides it.}}

{{shot product/phone-schedules | The recurrences on a phone: each with its cadence, next run and switch. | The recurrences, checked from the phone.}}

## On a server

The repository's `compose.yaml` runs Tailscale as a side-car: the console is published on the tailnet and nowhere else — no port, no domain — and the browsers the sessions drive leave by an exit node at home, while everything else uses the server's own connection. A tag and two grants in the policy file keep the server from reaching the rest of your tailnet. That road is on the [Dokploy and servers page](/product/dokploy/).

The commands and keys are in [From your phone, and from Claude: `ponos tailscale`](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale); why the console stays private is in [What is behind that port](https://the-ponos.app/docs/console/#what-is-behind-that-port).
