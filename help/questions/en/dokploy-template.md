---
name: The Dokploy template
title: What does the Dokploy template set up, and what can I add?
description: Ponos in a container behind your domain, with HTTPS, four named volumes and a healthcheck. Only a way to reach Claude is required; GitHub, Telegram, Slack and OpenRouter can be added later.
order: 4
---
The template runs Ponos in a container behind a domain of its own, with HTTPS, in three steps: *Templates* › *Ponos* › *Create* (domain, password and token are generated), a way to reach Claude in the *Environment* tab, then *Deploy* and sign in with `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD`.

**What it sets up.** The image carries everything a ticket needs — Claude Code, git, `gh`, Node —, pinned to the release the template was published with, and runs as a user of its own, never root. Four named volumes keep the configuration and the board, the clones, and the sign-ins of Claude Code and `gh`; a healthcheck asks `/healthz`; memory is capped at 4 GB.

**What you add**, in the *Environment* tab:

- **required** — `CLAUDE_CODE_OAUTH_TOKEN` (your subscription, from `claude setup-token`) or `ANTHROPIC_API_KEY`;
- **optional** — `OPENROUTER_API_KEY` for other models; `GH_TOKEN` for the pull requests, or a GitHub App created from the console; `PONOS_TELEGRAM_TOKEN` and `PONOS_SLACK_TOKEN` for your phone;
- **generated or set** — `PONOS_WEB_EMAIL`, `PONOS_WEB_PASSWORD`, `PONOS_WEB_TOKEN`; `PONOS_LANGUAGE`, `en` or `fr`; `TZ`, the zone a schedule's hours are read in.

A Dokploy without Ponos in its catalogue imports it: a *Compose* service, *Advanced › Import*, and the Base64 the documentation prints. Every variable: [Install with Dokploy](https://the-ponos.app/docs/server/#install-with-dokploy).
