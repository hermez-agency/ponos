# Servers and containers

[The guide](README.md) · [Ponos](../README.md)

Ponos on a server, in Docker, or on Dokploy.

## On a server

The runner is at its best where it never sleeps. Nothing about it assumes a desktop, but
five things change when it moves off your laptop.

**Claude Code needs its own credentials there.** This is the real prerequisite, and it is
worth settling before anything else: a headless machine has no browser to log in with.
Authenticate once, or provide `ANTHROPIC_API_KEY` — which bills per token rather than
against a subscription, and changes the economics of a ten-second cadence considerably. An
OpenRouter key does as well, with no Claude account at all: see
[With OpenRouter alone](#with-openrouter-alone).

**`gh` has no keyring.** Password-store lookups fail silently in a systemd service and you
get pushed branches with no pull request. Put a token in the unit instead:

```ini
# ~/.config/systemd/user/ponos.service
Environment=GH_TOKEN=ghp_…
```

Scope it to the repositories the runner may touch, and nothing else.

**Paths differ from your laptop.** A project's `Path` property on the board names one
machine's layout, and the server's is not the same. That is why the *Repository path* of a
project's Settings tab, kept in that machine's `ponos.db`, wins over it: each machine
overrides what it needs, and the board keeps the mapping that suits the machine you use most.

**The session link must cross the network.** A session that ran on the server left its
transcript there, so a link opening a local terminal would find nothing. Set
`session_host` to the ssh destination and the Session cell keeps working from your laptop
— the click opens the conversation over ssh:

```toml
[runner]
session_host = "salva@vps.example.com"
```

A link is something anybody can paste into a cell, so the handler reads it as data and
nothing else: the destination must look like one — letters, digits and `. _ : @ [ ] -`,
never a leading dash — the session identifier must be letters, digits and dashes, and ssh
is given the destination after `--`. A link that does not fit is refused with the reason
rather than opened, which is what keeps `?host=-oProxyCommand=…` from being an option.

**Desktop notifications are pointless there.** They fail quietly, so nothing breaks, but
set `notify = false` to stop trying. This is where
[Telegram or Slack](channels.md#being-told-and-answering-with-one-word) stops being a convenience and
becomes the way you hear about anything at all: a server has no screen to draw on, and a
question nobody is told about waits until you next open the board.

And the thing to make sure of: **run one runner, not two.** Claiming a ticket is a read
then a write, not an atomic operation, so two runners watching the same board will
occasionally start the same ticket twice. If you keep a copy on your laptop, keep it
stopped (`ponos service off`) and use it for `--ticket` runs on demand.

### Who can write a ticket can run commands on that machine

This deserves saying plainly rather than burying it. The runner starts sessions in
`bypassPermissions`: the worktree protects your *repository*, not the machine. Anyone who
can move a ticket to the ready column can therefore have arbitrary commands run under the
account the runner uses.

On a personal laptop where you are the only author, that is the same trust you already
give Claude Code. On a server whose board is shared — a console partners sign into, a
ticket someone else can edit — it is a different proposition. What makes it sound:

- a **dedicated account** on the server, holding the repositories and nothing else: no
  other project's secrets, no keys that reach beyond what the runner needs;
- a **narrowly scoped `GH_TOKEN`**, so the worst case stays inside the repositories the
  runner already writes to;
- **editing rights on the tickets database limited** to the people you would let run a
  command on that machine — which is the honest way to read that permission. Since the
  comments of a ticket reach the prompt too, and since answering a ticket the runner has
  already handled starts a run of its own, that includes **comment-only** collaborators:
  on a shared board, they are the same permission.

The same holds of the **messaging channels**, one step removed: an answer typed in
Telegram or Slack becomes a comment on the ticket, and a comment wakes it. With
`allowed_users` empty — the default, and the old behaviour — anybody who can write where
the runner reads can do that: only you in a private Telegram chat, but every member of a
Telegram group or of the Slack channel. On anything shared, fill in
`[notify.telegram] allowed_users` and `[notify.slack] allowed_users` with the ids of the
people you would let run a command on that machine; `ponos doctor` warns about a
channel that answers to anybody.

Setting `permission_mode = "acceptEdits"` narrows it further, at the cost of sessions that
stall the first time one needs to run the test suite. It is the right setting for a shared
board and the wrong one for a private machine.

The same sentence covers the web console, more directly: whoever can reach that port can
run commands on that machine. On a server, leave it on loopback and reach it through the
ssh tunnel above — never on `0.0.0.0` because it happened to be easier that evening. In a
container behind a domain, see [Docker](#docker): there it listens to the proxy, and the
installation code then the password are what stand between the Internet and the runner.

## Docker

The image is another way to install the runner, not another program: the very archive an
installation unpacks, on the same Node, with what `install.sh` would have found on the machine — git,
`gh`, npm, Claude Code — and what a desktop gave the sessions: Chromium, driven by
Playwright MCP, on a screen of its own with an XFCE desktop a person can watch and take over
(see [The browser and the desktop](#the-browser-and-the-desktop)). Nothing is built
in it. Its one Python is Debian's, for noVNC: a project whose tests need `pip` or another Python
installs them itself.

```sh
docker compose up -d
docker compose logs ponos          # the address, and "code  XXXX-XXXX"
```

`compose.yaml` runs it beside two services: `docker` (`docker:dind`), the Docker a project's
tests start their stacks on — `ponos` shares its network, so what they publish answers on
`localhost` —, and `tailscale`, which serves the console on the tailnet and carries the
browsers' traffic, and theirs only, through an exit node at home. It publishes no port and
names no domain: [DEPLOY.md](../DEPLOY.md) is the walk through it — the tailnet, Dokploy, the
first start, updates, backups. To open the console on your own machine without a tailnet,
add `ports: ["127.0.0.1:8787:8787"]` to the `docker` service, whose network `ponos` uses,
then open `http://127.0.0.1:8787` — the request comes from Docker's network rather than
from loopback, so the first connection asks for the code from the logs.

**Without a tailnet**, `compose.local.yaml` runs the same image alone — no `docker` service,
no Tailscale — and publishes the console on `PONOS_PORT` (8787), on `127.0.0.1` unless
`PONOS_BIND=0.0.0.0` opens it to the network. It listens on `0.0.0.0` inside the container, and
stays behind the installation code, the account and the token. The volumes and variables below
are the same; a project whose tests start a Docker stack has no Docker there.

```sh
docker compose -f compose.local.yaml up -d
docker compose -f compose.local.yaml logs ponos   # "code  XXXX-XXXX"
```

**One service, supervised.** supervisord, as the `ponos` user, runs six programs and starts
each one again alone when it stops: the daemon — `ponos daemon`, the one process that holds
the places and starts the next ready ticket the moment one frees — and the console, whose
logs are the container's (`docker compose logs`), then the screen (TigerVNC's `Xvnc`), its
clipboard, the XFCE desktop and noVNC, whose logs are under `/tmp`. A desktop that crashes
takes nothing else with it; `docker compose exec ponos supervisorctl -c
/app/docker/supervisord.conf status` says what runs. The daemon reads the configuration again when it changes: the minute a board is
connected, it starts looking at it. Until there is one, it says so once and waits. The image sets the interval to 60 seconds in the configuration it writes on
first start — so there is a board to write a ticket on at once, in `ponos.db` on the data volume; with `ANTHROPIC_API_KEY`
and no `CLAUDE_CODE_OAUTH_TOKEN`, the `api_key` provider. That file is written once: the
console changes it afterwards. `GET /healthz` answers `{"ok": true}` without a key, and is
the image's `HEALTHCHECK`.

**The volumes** are the places that outlive a container — a restart, a redeploy, a new
image:

| Volume | Mounted on | What it holds |
|---|---|---|
| `ponos-data` | `/data` | `XDG_CONFIG_HOME` and `XDG_STATE_HOME`: `config.toml`, `ponos.db`, the vault, the attachments, the logs, the worktrees — and `gh`'s sign-in (`/data/config/gh`) and git's global configuration (`/data/config/git/config`), which follow `XDG_CONFIG_HOME` |
| `ponos-workspace` | `/workspace` | `workspace_root`: the projects, cloned there by Ponos when they are missing |
| `ponos-claude` | `/home/ponos/.claude` | `CLAUDE_CONFIG_DIR`: Claude Code's sign-in, its settings and its sessions |
| `ponos-profiles` | `/data/profiles` | the browser profiles, one folder each: their cookies are the sessions' sign-ins |
| `ponos-ssh` | `/home/ponos/.ssh` | the keys `git` and `ssh` use, and `known_hosts` |
| `ponos-cache` | `/home/ponos/.cache` | npm's cache (`npm_config_cache`) among others |

An installation made before the browser came had a `ponos-gh` volume on
`/home/ponos/.config/gh`: `gh` never wrote there — it follows `XDG_CONFIG_HOME` — and
`compose.yaml` no longer mounts it. `compose.yaml` adds two of its own: `ponos-docker`,
dind's images and containers, and `tailscale-state`, the node's identity on the tailnet.

**The variables**, each optional, read from the environment or from a `.env` beside the
compose file. **This is where a container's secrets go** — Dokploy's *Environment* tab, below
— and never into a `config.toml` copied into the image or onto a volume: the runner does
not read a secret from that file anyway (see [Configuration](configuration.md#configuration)). A secret
typed in the console's first connection or Settings is sealed in Ponos's vault,
`/data/state/ponos/vault.db` on the `ponos-data` volume, and wins over the variable — the
variables stay a way in of their own: nothing is moved out of the environment.

| Variable | What it does |
|---|---|
| `PONOS_WEB_EMAIL`, `PONOS_WEB_PASSWORD` | Both set: the console is claimed before anybody opens it, and the first connection starts after the account. |
| `PONOS_TELEGRAM_TOKEN`, `PONOS_SLACK_TOKEN` | The bots that reach your phone. |
| `PONOS_WEB_TOKEN` | The console's token, for scripts; drawn and kept in the volume when empty. |
| `PONOS_VAULT_KEY` | The key of Ponos's own vault (32 bytes, base64: `openssl rand -base64 32`). Without it, the image has no keyring and the key is a file on the same volume as `vault.db` — see [Ponos's own vault](configuration.md#ponoss-own-vault-context--vault). |
| `GH_TOKEN` | The account pull requests are opened as; `git` pushes through `gh` with it. |
| `ANTHROPIC_API_KEY` | The key of the `api_key` provider. |
| `OPENROUTER_API_KEY` | The OpenRouter key. |
| `CLAUDE_CODE_OAUTH_TOKEN` | The subscription without a terminal: the token `claude setup-token` prints, read by Claude Code itself. |
| `PONOS_LANGUAGE` | `en` or `fr`: `runner.language` when the file names none — the reports, and the console until somebody picks another. |
| `PONOS_BROWSER_PROFILES` | The browser profiles, by name, separated by spaces (`cardona hermez`): a folder each under `/data/profiles`, and a launcher each on the desktop. Each is a profile the tickets can use, with nothing to write in `config.toml`. `default` when not set. |
| `PONOS_DESKTOP_HOST`, `PONOS_DESKTOP_PORT` | Where noVNC listens: `127.0.0.1` and `6080`, the container's own loopback. |
| `PONOS_DESKTOP_GEOMETRY` | The screen's size when nobody resizes it, `1600x1000`. |
| `PLAYWRIGHT_MCP_PROXY_SERVER` | The browsers' proxy — Playwright MCP's own variable, read by `ponos-browser` and the Machine page too, so a profile leaves by one address whoever drives it. `compose.yaml` sets it to Tailscale's SOCKS server. |
| `DOCKER_HOST` | The Docker `docker` and `docker compose` drive: `compose.yaml` sets it to its `docker` service. |

At build time, `--build-arg PONOS_UID=… --build-arg PONOS_GID=…` give the `ponos` user a
host's numbers (1000 otherwise), for a bind mount in the place of a volume.

**Signing Claude Code in**, for the `cli` provider: `CLAUDE_CODE_OAUTH_TOKEN`, above, or
once from a terminal in the container, and the sign-in is kept in its volume.

```sh
docker compose exec ponos claude auth login
```

The first connection shows the command and checks the sign-in afterwards; `docker compose
exec ponos ponos doctor` says the same from a terminal. The runner runs as the `ponos`
user, not as root — Claude Code refuses `bypassPermissions` to root.

**Updating** is pulling a new image: `docker compose pull && docker compose up -d`. Inside a
container the runner never updates itself — there is no install directory to move and no
unit to restart — and the version in the console's header says so instead of offering a
button. A stable release publishes `ghcr.io/hermez-agency/ponos` with its version as the tag,
and `latest`. A micro-version (`2.1.1-next.3`, one for each merge whose tests passed) is published
under its number too, and never moves `latest`: `next` is the newest of both, for a compose file
that would rather follow every change — `image: ghcr.io/hermez-agency/ponos:next`.

### With OpenRouter alone

No Claude account and no Anthropic key: one [OpenRouter key](https://openrouter.ai/settings/keys)
answers the conversations and the tickets. From start to finish:

1. Start the container as above, on empty volumes. `OPENROUTER_API_KEY` in the environment is
   optional: the key can be typed in the console instead.
2. Open the console and go through the first connection — the code from the logs, your email, a
   password.
3. At **Claude provider**, choose the **OpenRouter** card, paste the key — or leave the field
   empty when `OPENROUTER_API_KEY` gives it — and **Continue**. The key is tried, then
   `provider = "openrouter"` is written. **The variable alone does not do it**: until OpenRouter
   is chosen, the sessions look for Claude Code's sign-in, and the band over the board says so,
   with a **Use OpenRouter** button.
4. Finish the steps. The last one runs a short ticket: it answers, everything is in place.

A restart, a redeploy or a new image keeps the choice, which is in `config.toml` on the
`ponos-data` volume. Choosing *Claude Code CLI* later does not stop anything either: as long as
nobody is signed in to it, the sessions stay on OpenRouter — see
[Who answers the sessions](configuration.md#who-answers-the-sessions).

`opus`, `sonnet` and `haiku` are served by OpenRouter under those names; any other model is
named by its slug. What is missing without the CLI's sign-in: Claude in Chrome — the container's
own browser works —, and the wait for a subscription's credits.

**The key can have an end and a limit**, both set on OpenRouter. `ponos doctor` says the date and
what is left to spend; the console warns seven days before the end, and says it in red once the
key is refused or spent. Give a server's key a limit you would not mind losing, and no date
unless you mean to renew it.

### The browser and the desktop

Debian's Chromium, not Playwright's download nor Google Chrome — updated by apt, on amd64 and
arm64 alike —, driven by [Playwright MCP](https://github.com/microsoft/playwright-mcp)
(`@playwright/mcp`, pinned), and always shown on the container's screen, never headless: a
headless browser is easier to detect, and nobody could watch it. Any client that speaks MCP
drives it, Claude or not:

```sh
ponos-browser-mcp cardona          # Playwright MCP over stdio, on /data/profiles/cardona
ponos-browser cardona              # the same profile, opened by hand from the desktop
```

Both work whatever `TMPDIR` they are started with: a long one stops Chromium and Playwright
from opening their sockets, so each uses a short one under `/tmp`.

**On a new installation there is nothing to declare.** The image comes with one profile,
`default`, and an external ticket that names none is given it. With several, a line of the
ticket says which — see
[Browser profiles](configuration.md#browser-profiles-one-session-at-a-time-each).

- **One server per session, over stdio**: it closes its browser when it leaves. An HTTP
  server a session forgot would keep the profile, and refuse everybody else.
- **One profile, one user at a time.** Chromium locks its folder: a second server on the
  same profile is refused at once (*Browser is already in use*); a person who opens the
  launcher while a session holds it gets a window in the session's own browser. The locks a
  killed container leaves are cleared when the next one starts. Ponos itself never gives a
  profile to two sessions at once: see
  [Browser profiles](configuration.md#browser-profiles-one-session-at-a-time-each).
- **The cookies are written on the way out** — about every thirty seconds otherwise: close a
  window opened by hand with its ×, and give a stopping container its `stop_grace_period`.
- **No sandbox.** Chromium runs with `--no-sandbox`, as Playwright starts it in Docker: its
  sandbox needs a seccomp profile Docker's default refuses.

**The desktop** is XFCE on TigerVNC's `Xvnc` — the X server and the VNC server in one
process —, which listens to the container's loopback only and asks no password. noVNC
(`websockify`) serves it on port 6080 of the same loopback: nothing publishes either. A
person reaches it through the console's **Machine** page, which relays it itself, behind the
console's sign-in, for an admin, from this machine or the tailnet only — see
[The Machine page](console.md#the-machine-page-the-desktop-and-a-terminal); the same page has
a terminal in the container. To look at it without the console — the image being debugged —,
open noVNC to the container's network and publish it on loopback:

```yaml
    environment:
      PONOS_DESKTOP_HOST: 0.0.0.0
    ports: ["127.0.0.1:6080:6080"]
```

then `http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=remote`. Never on a server: the
desktop is the browsers, signed in.

How it was chosen, and measured: `notes/essai-navigateur-conteneur-2026-12.md`.

### What a container answers instead of the machine

Nothing in the image knows a user's name or home: what an installation by `install.sh` finds
on its machine, the container is told.

| On a machine | In the image |
|---|---|
| `~/.config/ponos/config.toml`, `~/.local/state/ponos/` | `XDG_CONFIG_HOME=/data/config`, `XDG_STATE_HOME=/data/state` |
| `~/workspace` | `workspace_root = "/workspace"`, written in the first configuration |
| `~/.claude`, `~/.claude.json` | `CLAUDE_CONFIG_DIR=/home/ponos/.claude` — everything Ponos reads of Claude Code follows it |
| `~/.config/gh`, `~/.gitconfig` | under `XDG_CONFIG_HOME`, on `/data` |
| `~/.local/share/ponos/app-*` and its `node`, `~/.local/bin/ponos` | `/app`, the image's own Node; a new version is a new image (`PONOS_CONTAINER`) |
| `ponos.service`, `ponos-web.service` (systemd) | supervisord; `PONOS_CONTAINER` turns every systemd and update path off |
| the desktop's Chrome, Claude in Chrome | Chromium and Playwright MCP, on `/data/profiles` |
| desktop notifications, the `ponos://` handler | none: Telegram or Slack, and `session_host` |
| the user's uid | `ponos`, 1000 unless `PONOS_UID` says otherwise |

**What you lose** in a container, against a machine:

- **Claude in Chrome**: the container has no desktop Chrome. Its browser is Playwright MCP's
  (above): a ticket is handed a profile as a `browser-<name>` server when it names it, once
  the profile is declared in `[browsers]` — see
  [Browser profiles](configuration.md#browser-profiles-one-session-at-a-time-each);
- **desktop notifications** — there is no desktop. Telegram or Slack are the only ways to be
  told, which is why the first connection asks for them;
- **`ponos://` links** — a session cannot open in a terminal on your machine from there;
  `session_host` with an ssh destination is the way back to one.

## Install with Dokploy

<p>
  <a href="https://templates.dokploy.com/?q=ponos"><picture><source media="(prefers-color-scheme: dark)" srcset="../docs/media/dokploy/deploy-on-dokploy-dark.svg"><img src="../docs/media/dokploy/deploy-on-dokploy-light.svg" width="190" height="40" alt="Deploy on Dokploy"></picture></a>
</p>

[Dokploy](https://dokploy.com) runs a compose file behind Traefik, with HTTPS and a domain,
and that is the whole of what the console needs. Ponos is in its template catalogue — the
[Ponos card](https://templates.dokploy.com/?q=ponos) —, from the files in
[`docker/dokploy/`](../docker/dokploy/). Three steps:

1. **Create it.** In your Dokploy, a project, then **Templates** › search *Ponos* ›
   **Create**. Dokploy draws a domain, a password and a token, and writes them in the
   service's *Environment* tab.
2. **Give it a way to answer the sessions** — the only thing required — in that *Environment*
   tab: your subscription, with the token `claude setup-token` prints on any machine with a
   browser, in `CLAUDE_CODE_OAUTH_TOKEN`; or an Anthropic key in `ANTHROPIC_API_KEY`; or an
   OpenRouter key in `OPENROUTER_API_KEY`, which you then choose in the first connection — see
   [With OpenRouter alone](#with-openrouter-alone). The rest is optional, and can be added
   later the same way.
3. **Deploy, and open the domain** (*Domains* tab; turn HTTPS on). Sign in with
   `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD`, shown in the *Environment* tab. The console's
   *Summary* says what is still missing, and the step that fills it in.

Every variable, as `template.toml` gives it — each one carries the same comment there:

| Variable | Filled in by | What it does |
|---|---|---|
| `PONOS_WEB_EMAIL` | the template: `admin@<the domain>` | the console's sign-in — only a login, never written to; change it to yours if you like |
| `PONOS_WEB_PASSWORD` | the template: `${password:32}` | its password; the *Environment* tab shows it whenever you need it |
| `PONOS_WEB_TOKEN` | the template: `${password:48}` | what a script carries in `Authorization: Bearer` |
| `CLAUDE_CODE_OAUTH_TOKEN` | **you**, or the next one | your Claude subscription: `claude setup-token`, run once on a machine with a browser, prints it |
| `ANTHROPIC_API_KEY` | **you**, or the previous one | an Anthropic key, billed by the token; given without the token above, the provider is `api_key` from the first start |
| `OPENROUTER_API_KEY` | you, optional | an OpenRouter key, in every session's environment for the other models a ticket calls; it can also answer everything, with no Claude account, once OpenRouter is chosen in the first connection or in *Settings › Models and costs* — see [With OpenRouter alone](#with-openrouter-alone) |
| `GH_TOKEN` | you, optional | the account pull requests are opened as (`repo` scope, or fine-grained with Contents and Pull requests on read and write). Empty: create a GitHub App from the console instead, *Settings › GitHub › Connect GitHub* — see [Connect GitHub in one click](configuration.md#connect-github-in-one-click) |
| `PONOS_TELEGRAM_TOKEN` | you, optional | a bot from @BotFather; say anything to it, then `ponos notify --pair` in Dokploy's *Terminal* tab finds your chat |
| `PONOS_SLACK_TOKEN` | you, optional | a Slack bot (`xoxb-…`); the channel's ID goes in *Settings › Slack* |
| `PONOS_LANGUAGE` | the template: `en` | `en` or `fr` — the reports, and the console until you pick another |
| `TZ` | the template: `UTC` | the zone a schedule's hours are read in — `Europe/Paris`, say: 09:00 is then nine in Paris |

**One way to answer the sessions is required**: the subscription's token, an Anthropic key, or an OpenRouter key. With nothing else, the container
starts on a board kept in `ponos.db` and the console is the whole of the interface: sign in,
add a project, write a ticket. Everything not given yet is said in the console's *Summary*
— `missing`, and the step that fills it in — rather than by a container restarting in a loop;
the image answers its healthcheck on `/healthz` whatever is configured. A variable changed
in the *Environment* tab is read at the next **Deploy**.

What the template decides for you, and why:

- **the image is pinned** to a release, `ghcr.io/hermez-agency/ponos:<version>`, never
  `latest`, and `meta.json` says the same version: the release moves both in the
  same commit. A new version is a new pin — see [Updating a Dokploy
  installation](#updating-a-dokploy-installation);
- **four volumes** of [Docker](#docker) — the configuration, the board, the journal and
  `gh`'s sign-in on `ponos-data`, the clones on `ponos-workspace`, and Claude Code's sign-in
  on `ponos-claude` (`ponos-gh` is mounted too, and stays empty) — so a restart, a redeploy
  or a new image keep everything. The browser profiles land on `ponos-data`, under
  `/data/profiles`; the ssh keys and the caches are not kept by the template yet;
- **the `ponos` user**, as in the image, never root: Claude Code refuses `bypassPermissions`
  to root;
- **a healthcheck** on `/healthz`, which needs no key, with a minute of grace for the first
  start;
- **a memory ceiling of 4 GB** (`deploy.resources.limits.memory`): a ceiling, not a
  reservation — enough for the two sessions `runner.max_concurrent` allows by default. Raise
  it in the compose with that number;
- **the domain** on port `8787` of the `ponos` service, the port the console listens on;
  turn HTTPS on and every cookie the console sets is `Secure`. `https://<the domain>/mcp`
  is then what you paste in Claude — see [Connect Ponos to Claude](console.md#connect-ponos-to-claude).

**When the catalogue is not there** — a Dokploy too old to have Ponos in it, or a template
newer than the catalogue's copy —, the same thing is one import away: a **Compose** service,
*Advanced › Import*, and the Base64 of the two files —

```sh
node -p 'const read = (name) => fs.readFileSync("docker/dokploy/" + name, "utf8"); btoa(unescape(encodeURIComponent(JSON.stringify({ compose: read("docker-compose.yml"), config: read("template.toml") }, null, 2))))'
```

— which is what the catalogue's own *Copy Base64* button produces. Then steps 2 and 3 above.

### Updating a Dokploy installation

A service created from the template keeps the compose it was created with: it never updates
itself, and a newer card in the catalogue only changes what the *next* service gets. To move
one you already run to a new version:

1. **Read what changed** — the [changelog](../CHANGELOG.md), or the
   [releases](https://github.com/hermez-agency/ponos/releases). A new major number means
   your installation needs a hand.
2. In the service's *General* tab, in the compose file, change the number at the end of
   `image: ghcr.io/hermez-agency/ponos:<version>`, and save. Keep a number, never `latest`.
3. **Deploy.** The volumes stay, so the board, the configuration, the clones and Claude's
   sign-in are still there.
4. Check the version at the foot of the console's menu.

**The first start of a new image tries it on a copy of the board**, and *Logs* says so. If it
fails, the container stops there with the volumes as they were: put the number that ran before back (`1.1.0`, the last Python image) and
deploy. Coming from an image on Python (`1.x`), read
[Moving from Python to Node](python-to-node.md#with-docker-or-dokploy) first.

A release can also add a variable or change the compose: compare with the current
[`docker/dokploy/`](../docker/dokploy/), and add what is missing — the variables in the
*Environment* tab, the rest in the compose — before deploying. The image of a release can be
pulled before the catalogue lists it, so this does not wait for the card to change.

### From this repository instead

The template is the short road, on a public domain. The repository's own `compose.yaml`
runs the published image with two services beside it, and is reached by a tailnet only — no domain at all: that road is
[DEPLOY.md](../DEPLOY.md). What follows is the template's single service on an image
you built — for a fork, or a commit no release carries yet —, still behind a domain.

1. **Build the image** and push it to a registry your server can read. It is made of the
   archive, which Dokploy cannot pack by itself — on a machine with Node 24.15 or later and pnpm:

   ```sh
   pnpm install
   node scripts/pack.mjs --version 0.0.1-mine     # dist/ponos-0.0.1-mine.tar.gz
   docker build --build-arg ARCHIVE=dist/ponos-0.0.1-mine.tar.gz -t <registry>/ponos:mine .
   docker push <registry>/ponos:mine
   ```

   Then **create a Compose service** with a compose file that keeps the `ponos` service of
   `compose.yaml` alone, its `image:` naming yours.
2. **Environment** tab: whichever of the variables above you want — at the least
   `GH_TOKEN`, and the provider's key unless you sign the CLI in. `PONOS_WEB_EMAIL` and
   `PONOS_WEB_PASSWORD` make the console yours before it is ever reachable. Every secret
   goes here — `PONOS_TELEGRAM_TOKEN`, `PONOS_SLACK_TOKEN` too —
   rather than into a file: Dokploy keeps them out of the repository and out of the image.
3. **Domains** tab: a domain on the service `ponos`, port `8787`, HTTPS on. Traefik
   terminates TLS and says so in `X-Forwarded-Proto`, and every cookie the console sets is
   then `Secure`. It also says who it relays in `X-Forwarded-For`, which the console only
   believes from a proxy it was told about: `PONOS_WEB_TRUSTED_PROXIES` in the
   **Environment** tab, Traefik's address on Dokploy's network (`docker inspect
   dokploy-traefik` on the server). Without it, a wrong password is counted against
   Traefik, and so against every visitor at once. `https://<the domain>/mcp` is then what you paste in Claude — see
   [Connect Ponos to Claude](console.md#connect-ponos-to-claude).
4. **Deploy**, then **Logs**: the line `code  XXXX-XXXX` is the installation code the first
   connection asks for — unless the console was claimed by the two variables.
5. Open the domain and go through the steps. For the `cli` provider, Dokploy's **Terminal**
   tab on the service is where `claude auth login` is typed.

The console behind a domain is reachable by the whole Internet, and behind it sits a
runner with `bypassPermissions`: the installation code is what keeps the first stranger
from claiming it, and the password is what keeps everybody out after you. Choose it
accordingly.
