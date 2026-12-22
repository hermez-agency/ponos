---
name: Ponos from your phone
title: How do I reach Ponos from my phone, away from my desk?
description: With Tailscale, a private network between your own devices: serve the console on your tailnet, give Ponos that address, and open it on your phone. No port opened on the Internet.
order: 5
---
With Tailscale, a private network between your own devices, free for personal use — no port opened on the Internet.

1. **Tailscale on the machine that runs Ponos.** Create an account, then on Linux: `curl -fsSL https://tailscale.com/install.sh | sh`, then `sudo tailscale up`.
2. **Tailscale on your phone.** The app, signed in to the same account.
3. **Serve the console on your tailnet.** It listens on `127.0.0.1:8787` only — on purpose, since it starts sessions that run code. `sudo tailscale serve --bg 8787` relays to it over HTTPS and prints its address, `https://<machine>.<tailnet>.ts.net`. The first time, it may ask you to enable HTTPS for your tailnet.
4. **Give Ponos that name**, in *Settings › Public address* or as `url` under `[web]` in the configuration. The console answers that name, and that one only — a `421` otherwise.
5. **Open the address on your phone**, and sign in as on the machine: your email and password, or the token (`ponos service run --print-token`).

Never `tailscale funnel`: Funnel puts the console on the public Internet, with a runner that runs code behind it.

{{shot product/phone-board | The console on a phone: the board with its status chips and the bottom bar Board, Chat, Projects, Ideas, More. | The console, on the phone.}}

The rest — notifications, answering from Telegram or Slack — is in the guide [From your phone](/guides/from-your-phone/) and in [the documentation](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).
