# Deploying Ponos on a server

[The guide](guide/README.md) · [Ponos](README.md)

Ponos off your laptop: [`compose.yaml`](compose.yaml) starts it as it is, with
`docker compose up -d` on any machine with Docker, or as a Compose service in
[Dokploy](https://dokploy.com). The console is never on the Internet: it is reached on
your tailnet only, and the browsers the sessions drive leave by your home connection.
What the image itself holds — the runner, Chromium and Playwright MCP, the desktop — is
[Docker](guide/server.md#docker) in the guide; this page is the deployment around it.

## What runs

| Service | Image | What it is |
|---|---|---|
| `ponos` | built from this repository (`ghcr.io/hermez-agency/ponos`) | the runner, its console, Claude Code, Chromium, the XFCE desktop |
| `docker` | `docker:29-dind` | a Docker of its own, for the projects whose tests start a database or a stack |
| `tailscale` | `tailscale/tailscale` | the only way in, and the browsers' only way out |

- **Nothing is published.** No port, no domain: `tailscale serve` relays
  `https://<TS_HOSTNAME>.<tailnet>.ts.net` to the console, with Tailscale's certificate.
  The desktop and a terminal are only reached through the console's
  [Machine page](guide/console.md#the-machine-page-the-desktop-and-a-terminal), which lets
  in an admin, from the tailnet.
- **Only the browsers leave by the exit node.** Tailscale runs in userspace mode, where the
  exit node carries what goes through its SOCKS5 proxy and nothing else. Chromium is given
  that proxy — by Playwright MCP for the sessions, by the desktop's launchers and the
  Machine page for a person —, so LinkedIn, X and Google see your home address, while
  Claude, npm, git and Docker leave by the server's own connection, at its speed. WebRTC is
  held to the proxy, so a page cannot learn the server's address over UDP either.
- **Docker is not the server's.** `docker`, `docker compose` in the `ponos` container talk
  to the `docker` service (`DOCKER_HOST`); the host's socket is never mounted. `ponos`
  shares that service's network, so a database a project's compose file publishes on
  `5432` answers on `localhost:5432`, as on a laptop. Bind mounts work for the clones
  (`/workspace`) and the worktrees (under `/data/state`), mounted on the same paths there.

Why each line of `compose.yaml` is what it is is written above it.

## Before the first start

### The tailnet

In the [admin console](https://login.tailscale.com/admin):

1. **DNS**: MagicDNS and *HTTPS Certificates* on — the console is served over HTTPS on the
   node's `ts.net` name.
2. **Access controls**: a tag for the server, which reaches the Internet through the exit
   node and nothing of the tailnet, and which your devices reach on 443 only. In the
   policy file:

   ```json
   "tagOwners": { "tag:ponos": ["autogroup:admin"] },
   "grants": [
     { "src": ["autogroup:member"], "dst": ["tag:ponos"], "ip": ["443"] },
     { "src": ["tag:ponos"], "dst": ["autogroup:internet"], "ip": ["*"] }
   ]
   ```

   Without it, the default policy lets every node reach every other: a session could then
   reach your laptop through the proxy.
3. **Settings › Keys › Generate auth key**: not reusable, not ephemeral, tagged
   `tag:ponos`. It is `TS_AUTHKEY`, used once: the node's identity is then kept in the
   `tailscale-state` volume, and the key may expire.

### The exit node at home

A device that stays on at home — a mini PC, a Raspberry Pi, an Apple TV, a router that runs
Tailscale — advertises itself:

```sh
sudo tailscale set --advertise-exit-node
```

then, in the admin console, **Machines › that device › Edit route settings › Use as exit
node**. Its name (or its `100.x` address) is `TS_EXIT_NODE`. While it is off, the browsers
have no way out: a page does not load, rather than load from the server's address. Leave
`TS_EXIT_NODE` empty and they leave by the server's connection instead.

### The variables

[`.env.example`](.env.example) lists them all, each with its comment and no value:
`cp .env.example .env` beside `compose.yaml`, or type them in Dokploy's *Environment* tab.
At the least `TS_AUTHKEY`, `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD` — the console is
then yours before anybody reaches it. The rest can come later, the same way; a variable
changed is read at the next start.

## Deploy

**With Dokploy.** In a project, **Create Service › Compose**:

1. *General*: provider **Git** (or GitHub), this repository, branch `main`, compose path
   `./compose.yaml`. Compose type *Docker Compose*.
2. *Environment*: the variables above.
3. *Domains*: **none**. The console is reached by the tailnet.
4. **Deploy**. Dokploy pulls the images and starts the three services; *Logs* shows each.

**Without Dokploy**, on any machine with Docker and Compose 2.23 or later:

```sh
git clone https://github.com/hermez-agency/ponos && cd ponos
cp .env.example .env               # then fill it in
docker compose up -d
docker compose logs -f tailscale   # "Startup complete", then the serve configuration
```

The node appears in the admin console under `TS_HOSTNAME`. Open
`https://<TS_HOSTNAME>.<tailnet>.ts.net` from a device of the tailnet — the first visit
waits a few seconds for the certificate.

## First start

Sign in with `PONOS_WEB_EMAIL` and `PONOS_WEB_PASSWORD`. The console's *Summary* says what
is still missing; four things are done by hand once, from the **Machine** page's terminal
(or `docker compose exec ponos bash`), and kept in their volumes.

**Claude Code on your subscription.** Either `CLAUDE_CODE_OAUTH_TOKEN` — the token
`claude setup-token` prints on any machine with a browser — or, in the terminal:

```sh
claude auth login
```

which prints an address to open on your own device, and asks for the code it gives back.
The sign-in is kept in `ponos-claude`. `ponos doctor` checks it.

**An ssh key, and `gh`.** For the repositories cloned over ssh:

```sh
ssh-keygen -t ed25519 -N "" -C "ponos@$(hostname)" -f ~/.ssh/id_ed25519
cat ~/.ssh/id_ed25519.pub          # GitHub › Settings › SSH and GPG keys › New SSH key
ssh -T git@github.com              # accepts GitHub's host key, says hello
```

kept in `ponos-ssh`. `gh` uses `GH_TOKEN` when it is set; otherwise `gh auth login` (kept
under `/data/config/gh`), or the console's *Settings › GitHub › Connect GitHub*.

**The browser profiles.** `PONOS_BROWSER_PROFILES` makes their folders and their launchers,
and declares them. Say who each is signed in as, so that a session never acts as the wrong
one — in the terminal, `nano /data/config/ponos/config.toml`:

```toml
[browsers.cardona]
identity = "Salvador Cardona: the projects, X @salvadevme and @hermez_agency, the Hermez LinkedIn page, posted as the page"

[browsers.hermez]
identity = "Rémy Martinez, CEO of Hermez, on LinkedIn: his posts, comments and invitations"
```

(see [Browser profiles](guide/configuration.md#browser-profiles-one-session-at-a-time-each)).

**Signing in to each account, in its profile.** On the Machine page, open the desktop, then
a profile's shortcut: Chromium opens on it, through the exit node. Sign in to every account
that profile is for — Google, GitHub, LinkedIn, X… —, answer the second factors on your
phone, then close the window with its ×: Chromium writes its cookies on the way out, and the
profile is given back to the sessions. Do it again whenever a site signs the profile out.

**Check the way out.** In the same window, open <https://ifconfig.me>: it shows your home
address. In the terminal, the server's own and the browsers':

```sh
curl -s https://ifconfig.me; echo                                   # the server
curl -s --socks5-hostname 10.87.0.2:1055 https://ifconfig.me; echo # the browsers
```

## Move an installation here

An installation that already runs your tickets on a laptop comes over whole — board, history,
recurrences, ideas, memories, skills, Context, vault, the pages' files, the library,
`config.toml` — with [`ponos migrate`](guide/installation.md#moving-a-whole-installation),
and goes back the same way. **One instance works at a time**: the laptop is switched off
before the export, and the server arrives paused.

The repositories are not carried: each project is cloned again from GitHub by its first
ticket. The sign-ins are not carried either — Claude, GitHub, and each account of the browser
profiles are signed in to again by you, on the Machine page's desktop ([First
start](#first-start)); nothing asks for a password anywhere else.

**On the laptop:**

```sh
ponos migrate check          # the worktrees holding unpushed work, the recurrences, the projects without GitHub
ponos pause                  # nothing new starts; the sessions in flight go to their end
ponos migrate check          # again, until "no session running"
ponos service off            # daemon, console and Tailscale door stopped — the units are kept
ponos migrate export -o ~/   # ~/ponos-migration-<date>.tar.gz, private: it holds the vault and its key
```

A worktree `check` lists as *uncommitted* or *unpushed* holds work only the laptop has —
usually a blocked ticket's: finish it, or push its branch, before the export.

**On the server**, the stack deployed as above with `TZ=Europe/Paris` (the recurrences' hours
are read in it) and `PONOS_VAULT_KEY` left empty — the laptop's key comes in the archive and
goes into `/data/config/ponos/vault.key`. From the server's shell (the Machine page's terminal
goes with the console the import stops); `docker ps` gives the container's name, on Dokploy
`<appName>-ponos-1`:

```sh
scp laptop:ponos-migration-<date>.tar.gz /tmp/ && docker cp /tmp/ponos-migration-<date>.tar.gz <container>:/data/
docker exec <container> supervisorctl stop daemon console
docker exec <container> ponos migrate import /data/ponos-migration-<date>.tar.gz --dry-run
docker exec <container> ponos migrate import /data/ponos-migration-<date>.tar.gz --yes
docker exec <container> supervisorctl start daemon console
docker exec <container> rm /data/ponos-migration-<date>.tar.gz && rm /tmp/ponos-migration-<date>.tar.gz
```

What was on the server is moved into `/data/state/ponos/before-migration-<date>/`; the
server's own keys of `config.toml` — `workspace_root`, the console's address, `[machine]`,
`[browsers.*]` — are kept, the laptop's settings taken for the rest. The import ends with
what to look at: the recurrences with their hours, and every recurrence, context page, skill
or memory that still names Claude in Chrome or a `deviceId`. Rewrite those for the browser
profiles — a line `Navigateur : cardona` or `Navigateur : hermez` in the mission, see
[Browser profiles](guide/configuration.md#browser-profiles-one-session-at-a-time-each).

**The checklist:**

- [ ] laptop: `ponos migrate check` — no worktree with unsaved work left behind
- [ ] laptop: `ponos pause`, then no session running
- [ ] laptop: `ponos service off`, `ponos migrate export`
- [ ] server: `TZ=Europe/Paris`, `PONOS_VAULT_KEY` empty, `PONOS_BROWSER_PROFILES=cardona hermez`
- [ ] server: daemon and console stopped, `ponos migrate import --dry-run`, then `--yes`
- [ ] server: daemon and console started; the archive deleted on both sides
- [ ] server: Claude Code signed in (`ponos doctor`), `gh` and the ssh key ([First start](#first-start))
- [ ] server: `[browsers.cardona]` and `[browsers.hermez]` declared, each profile signed in to its accounts from the desktop
- [ ] server: `ifconfig.me` in a profile shows the home address
- [ ] server: each recurrence's hour checked, the missions naming Claude in Chrome or a `deviceId` rewritten
- [ ] server: the console's *Summary* has nothing red; `ponos resume`
- [ ] laptop: `ponos service status` still says stopped — one instance at a time

### Going back

The same commands the other way round. On the server: `ponos pause`, until no session runs;
`supervisorctl stop daemon console`, then `ponos migrate export -o /data/` and `docker cp` it out. On
the laptop, its services still off: `ponos migrate import <archive> --yes`, then
`ponos service on` and, once checked, `ponos resume`. Stop the server's stack (Dokploy's
**Stop**) so that only the laptop works. The laptop keeps its own `workspace_root` and
console address, and finds its clones again by their GitHub remote; what it held before the
import is in `~/.local/state/ponos/before-migration-<date>/`.

An import is undone without any archive, too: stop the daemon and the console, then move the
files of `before-migration-<date>/` back into the state directory (`config.toml` and
`vault.key` into the configuration directory).

## Update

A new version is a new image; nothing updates itself in a container.

- **Dokploy**: **Deploy** again — it pulls the branch and the newest image, and recreates what changed.
- **Without Dokploy**: `git pull && docker compose pull && docker compose up -d`.

The first start of a new image tries it on a copy of the board, and stops there if it fails,
with the volumes as they were. Coming from an image on Python (`1.x`), read
[Moving from Python to Node](guide/python-to-node.md#with-docker-or-dokploy) first.

The volumes are kept. Sessions running when `ponos` is recreated are stopped with it;
their tickets are taken up again at the next start. To update the `docker` or
`tailscale` image, change its tag in `compose.yaml`.

## Back up

What to keep, by volume — on Dokploy their names are `<appName>_<volume>`, the *appName*
shown in the service's *General* tab:

| Volume | Keep? | What is lost without it |
|---|---|---|
| `ponos-data` | **yes** — with *Turn off Container* | the board (`ponos.db`), the configuration, the vault, the attachments, `gh`'s sign-in |
| `ponos-profiles` | **yes** | every sign-in of the browsers: each account to sign in to again, by hand |
| `ponos-claude` | yes | Claude Code's sign-in and its sessions' transcripts |
| `ponos-ssh` | yes | the ssh key: a new one to add to GitHub |
| `tailscale-state` | yes | the node: a new auth key, and a new name if the old one is taken |
| `ponos-workspace` | optional | the clones, which Ponos clones again |
| `ponos-cache`, `ponos-docker` | no | downloads, and the projects' containers: made again |

In Dokploy, the service's **Volume Backups** tab, one backup per volume: a *Name*, a
*Schedule* (`0 3 * * *`, at night), an S3 *Destination* (made beforehand in *Settings ›
S3 Destinations*, with encryption on: these volumes hold sign-ins), the *Service Name*, the
*Volume Name* it then offers, and **Turn off Container** for `ponos-data` on the `ponos`
service — `ponos.db` and the vault are SQLite databases, which a copy taken while they are
written may catch half-written. It stops the sessions running at that hour.

If `PONOS_VAULT_KEY` is set, it is not in any volume: keep it in your password manager —
without it, `vault.db` cannot be opened. Unset, the key is a file beside the vault on
`ponos-data`, and the backup holds both.

Without Dokploy, the same volume as a tarball:

```sh
docker compose stop ponos
docker run --rm -v ponos_ponos-data:/volume:ro -v "$PWD":/backup alpine \
    tar czf /backup/ponos-data.tar.gz -C /volume .
docker compose start ponos
```

(`docker volume ls` gives the volumes' names: the project's name, the folder's by default,
then the volume's.)

## Restore

The target volume must not exist, and nothing may use it:

1. Stop the stack — Dokploy's **Stop**, or `docker compose down` (never `down -v`, which
   deletes the volumes).
2. Remove the volume to replace: `docker volume rm <appName>_ponos-data`.
3. **Dokploy**: *Volume Backups › Restore Volume*, the destination, the backup, and the
   volume's full name. **Without**: create it again and unpack the tarball —

   ```sh
   docker volume create ponos_ponos-data
   docker run --rm -v ponos_ponos-data:/volume -v "$PWD":/backup alpine \
       tar xzf /backup/ponos-data.tar.gz -C /volume
   ```

4. Start the stack again (**Deploy**, or `docker compose up -d`).

A restored `ponos-data` brings back the board as it was at the backup: tickets that ran
after it are no longer on it, though their branches and pull requests still are on GitHub.
