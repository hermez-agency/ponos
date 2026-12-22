---
name: Dokploy and servers
title: Deploy Ponos on a server with Docker Compose or Dokploy — Claude Code tickets that never sleep
description: Run Ponos on a server: a Dokploy template behind your domain, or compose.yaml with its own Docker and a Tailscale side-car, reached on your tailnet only. Same runner, same console, nothing to keep awake.
order: 18
group: anywhere
card: Ponos on a server that never sleeps.
logo: dokploy
---
Ponos is at its best where it never sleeps. The Docker image is another way to install it, not another program: the same runner and console, with git, `gh`, Node, Claude Code, and a Chromium driven by Playwright MCP on a desktop of its own. Two roads lead to a server.

## The short road: the Dokploy template

Ponos is in Dokploy's template catalogue. Three steps:

1. **Create it**: in a Dokploy project, *Templates* › search *Ponos* › *Create*. Dokploy draws a domain, a password and a token, and writes them in the service's *Environment* tab.
2. **Give it a way to reach Claude** — the only thing required: `CLAUDE_CODE_OAUTH_TOKEN`, the token `claude setup-token` prints on any machine with a browser, or an Anthropic key in `ANTHROPIC_API_KEY`.
3. **Deploy and open the domain**, HTTPS on, and sign in with `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD`.

The console's *Summary* then says what is still missing, and the step that fills it in. The rest — `GH_TOKEN` or the GitHub App, Telegram, Slack, OpenRouter, `TZ` for the schedules' hours — can come later, the same way.

{{shot product/dashboard | The top of the Board page: sessions, places 0/2, Pause, tickets handled, dollars spent, and the statistics with the activity chart. | The same console, served by the container.}}

The template pins the image to a release, keeps the configuration, the board and the sign-ins on volumes so a redeploy loses nothing, runs as the `ponos` user (Claude Code refuses `bypassPermissions` to root), sets a healthcheck on `/healthz` and a memory ceiling of 4 GB.

The template is listed in [Dokploy's catalogue](https://templates.dokploy.com/?q=ponos). A Dokploy without Ponos in its catalogue imports it: a *Compose* service, *Advanced › Import*, and the Base64 the documentation prints. With Docker alone, on your own machine and without a tailnet, `compose.local.yaml` runs Ponos on a port of yours.

## The private road: compose.yaml and the tailnet

The repository's `compose.yaml` publishes **no port and no domain**. It runs three services:

| Service | What it is |
|---|---|
| `ponos` | the runner, its console, Claude Code, Chromium, the XFCE desktop |
| `docker` | `docker:29-dind`, a Docker of its own for projects whose tests start a database — never the host's socket |
| `tailscale` | the only way in, and the browsers' only way out |

`tailscale serve` relays `https://<TS_HOSTNAME>.<tailnet>.ts.net` to the console with Tailscale's certificate. Only the browsers leave by an exit node at home, so the sites they visit see your home address, while Claude, npm and git use the server's own connection. In Dokploy it is a *Compose* service on `./compose.yaml`, with no domain; elsewhere, `docker compose up -d --build`.

{{shot product/board | The Board page: Ready, In progress and Blocked columns, cards with Run now, a card in progress reading "Ponos is working… Editing src/…". | The board, wherever the runner lives.}}

## What changes off your laptop

Claude Code needs its own credentials there; `gh` needs `GH_TOKEN` or the GitHub App; desktop notifications have no screen, so Telegram, Slack or the bell's push become how you hear anything. **Run one runner, not two** on the same board. And remember that whoever can write a ticket can run commands on that machine: keep the console behind its sign-in, or on the tailnet.

{{shot product/settings-execution | Settings › Execution in the Ponos console: how tickets run — places, worktrees. | How many tickets run at once is a setting, on a server as on a laptop.}}

Updating is a new image (*Deploy* again, or `docker compose pull && docker compose up -d`): inside a container the runner never updates itself. Back up the `ponos-data` volume — the board, the configuration, the vault — with Dokploy's *Volume Backups*. An installation already running on a laptop moves over whole with `ponos migrate`.

{{shot product/phone-board | The console on a phone: the board, status chips In progress, Blocked, Paused, and the bottom bar Board / Chat / Projects / Ideas / More. | The server's console, from a phone on the tailnet.}}

{{film terminal-install | A terminal running the one-line installer, its output, then ponos --version. | Not Docker: the one-line install on a machine. The image carries the same runner.}}

The full walk is in [Install with Dokploy](https://the-ponos.app/docs/server/#install-with-dokploy) and [Docker](https://the-ponos.app/docs/server/#docker); the tailnet side is on the [Tailscale page](/product/tailscale/).
