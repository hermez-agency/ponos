# Installing Ponos

[The guide](README.md) · [Ponos](../README.md)

Installing, updating and uninstalling.

## Installation

[The install line](../README.md#install-it) runs `install.sh`. The script checks the machine
first and says everything that is missing at once, each with
the command that installs it here — `apt-get`, `dnf`, `pacman` or `brew`, whichever this
machine has — and ends on one line that installs them all (`sudo apt-get install -y python3 python3-venv git`); it picks the newest Python that is recent enough, `python3.12` beside an older
`python3` included, and offers to install Claude Code when it is not there. Then it installs
the `ponos` command into `~/.local/bin` and starts **the daemon**, `ponos daemon`: one
process that holds the places (`max_concurrent`, `max_concurrent_per_project`) and starts
the next ready ticket — by priority, a ticket waiting for another left where it is — the
moment one frees. A ticket moved to *Ready* from the console, the MCP or `ponos run` wakes it
at once; one made ready anywhere else is seen within seconds, and the board is looked at again
every `interval_seconds` (30 minutes by default) whatever happens, as a safety net:

- **Linux with a systemd user session** — `ponos.service`, always on (`Restart=always`), and
  the console as a service. An installation from before the daemon had a timer,
  `ponos.timer`: the daemon turns it off and removes it the first time it starts;
- **macOS** — two launchd agents in `~/Library/LaunchAgents`, `app.ponos.run` (the daemon,
  kept alive) and `app.ponos.web`, logging under `~/.local/state/ponos/`;
- **neither** — WSL, a container, an SSH session with no user bus: no systemd, so the
  installer starts two processes in the background — the console, and `ponos daemon`. Both
  last until the machine restarts: start them again with `ponos service run` and
  `ponos daemon`. `ponos doctor`, `ponos status` and the console's runner strip say the same
  thing — and `doctor` warns, rather than ticking, when no daemon is running.

### On Windows, through WSL

There is no Windows version of Ponos: it runs in WSL, the Linux that Windows 10 and 11 carry,
installed with the same line as anywhere else.

1. In PowerShell, as administrator, `wsl --install` — WSL and Ubuntu; restart Windows when it
   asks.
2. Open *Ubuntu* from the Start menu, and choose a user name and a password the first time.
3. In that terminal, [the install line](../README.md#install-it).

WSL is the *neither* case above: without a systemd user session, the installer starts the
console and `ponos daemon` in the background, and they last until WSL restarts —
`ponos service run` and `ponos daemon`, in Ubuntu, start them again. The console listens on
`http://127.0.0.1:8787` inside WSL; open that address, as the installer prints it, in the
Windows browser, which WSL 2 lets reach it.

**The sessions are not the daemon's children.** Each Claude session is held by a small
process of its own (it writes the session's log and how it ended), written down in
`ponos.db` with its ticket. Restart the daemon — `ponos service on`, an update, a crash — and
the sessions carry on; the daemon that comes back takes each one back, reads it to its end,
and does the rest of its ticket: the push, the pull request, the status. The unit is
`KillMode=process` for that reason: stopping it never stops a session.

It ends by opening the [web console](console.md#the-web-console) on `http://127.0.0.1:8787`, where the
[first connection](console.md#the-first-connection) does the rest; `TR_NO_WEB=1` leaves the console
stopped, `TR_NO_OPEN=1` only skips the browser. Nothing is asked in the terminal any more.
Later,

```sh
ponos doctor
```

tells you, line by line, what is still missing — the same text as *Run the full diagnosis*
in the console.
GitHub is not among them until a project of the board has a repository: before that, a
machine without `gh` or a GitHub App gets an information line — no pull request until GitHub
is connected — and `doctor` still exits 0.

Running the same command again **updates** the installation: the code is replaced, your
configuration is kept.

What it installs is **the newest release** — the highest `vX.Y.Z` tag of the repository,
the one the updates below follow — and not the tip of `main`: `ponos --version` prints that
number, and `ponos doctor` finds nothing newer. `TR_REF=main` installs the tip of `main`
instead, and sets `runner.update_channel = "main"`, so that the updates follow every commit
rather than wait for the next release; a repository with no release yet is installed from
`main` the same way.

You will rarely need to. The installer clones the repository into
`~/.local/share/ponos/app`, which is what lets the runner answer *"am I still on
the latest version"* with one `git fetch`. The daemon asks **once an hour**
(`update_interval_seconds`), and if the answer is no it installs the new version beside the
one in use — the launcher and the systemd units included — then restarts itself on it: an
`exec`, same process, new code. It waits, to do so, only for what a restart could not carry
on (a push, a merge, a reply under way, never more than a few minutes); the Claude sessions in
flight finish on the code they started with, and are taken back by the new daemon. Everything
that starts afterwards runs on the new version.

What it asks about is **the newest release** — the highest `vX.Y.Z` tag on the remote —
and not the tip of `main`. A commit merged into `main` is not something every installation
should be running an hour later; a release is somebody having said *this one*. No release
tagged yet means no update at all, and the run says so rather than falling back on `main`;
an installation already ahead of the newest tag is left where it is rather than taken back.
To tell which of the two is ahead, the first check fetches, once, the history that the
shallow clone of `install.sh` left out.
`runner.update_channel = "main"` is the other answer, for whoever wants every commit as it
lands.

```sh
ponos update --check   # what is available, changing nothing
ponos update           # apply it now
ponos update --environment  # make the version in use its .venv again, nothing else
```

**From the console**, the version at the top right is the release number followed by the
commit it runs — `0.1.0+1a2b3c4`, read from git when the header is drawn, so it changes with
every commit without anybody bumping it; outside a git checkout (a copy, the Docker image)
it is the number alone. Hovered, it gives the full hash, the date and the subject of that
commit. The console also asks the remote itself, when it starts and every 15 minutes (one
`git fetch`, whatever the number of pages open, and none with `runner.auto_update = false`)
— without counting as the hourly check a run makes, so the runs keep updating on their own.
The day a check has found a newer version, an amber *Update* button appears beside the
number, with how many commits behind it is; hovered, it lists their subjects and names the
installed version and the one waiting; clicked, it shows both, links the release notes (or
the commits in between, on `main`), and asks before doing anything. *Update now* then does
what `ponos update` does, with every step drawn as it happens — downloading,
installing, restarting — and the page reloads by itself from the new version:

- **nothing running is cut short.** The new version is put in place beside the one in use,
  then the daemon is asked to restart on it, which it does as above: the sessions in flight
  carry on and are taken back. Only another install under way (the daemon's own) is waited
  for, and a chat turn or a command typed in the console — the update can be called off
  meanwhile;
- **a failure leaves the old version.** The new code is started by a Python of its own
  before it is kept; if it does not start, or its launcher and units cannot be written,
  the installation goes back to the commit it replaced, the dialog says why, and the log is
  there — in the dialog, and in `~/.local/state/ponos/web/update.log`. The same
  holds for an update made by the daemon or by `ponos update`;
- **only its own files are written.** The launcher and the systemd units are rewritten when
  they run the installation being updated, wherever its launcher is on the `PATH`. Those of
  another installation — a copy tried beside the real one — are left as they are, and the
  update says which, and what they run; running `install.sh` again is what takes them over;
- **nothing runs on half of two versions.** Each version is installed in a directory of
  its own, `~/.local/share/ponos/app-<commit>`, and `app` is a link moved onto it
  in one step once it starts. A process reads the link once, when it starts, and runs whole
  on the version it found — the daemon reads it again when it restarts itself; the previous version stays on disk beside the new one, and
  `ponos.db` as it was before the new one migrated it, as `ponos.db.v<N>.bak`
  (see [Troubleshooting](troubleshooting.md#when-it-does-not-work));
- **each version has its own Python environment.** `app-<commit>/.venv` is made from the
  machine's `python3` before `app` points at the version, and holds what
  `requirements.txt` lists — httpx and pydantic for the runner, cryptography for the pushes to a phone, the console's FastAPI and uvicorn, and
  the few packages they pull in, at the versions of `uv.lock`, hashes checked;
  [uv](https://docs.astral.sh/uv/) installs them when the machine has it, pip otherwise (on
  Debian and Ubuntu, pip in an environment comes with `python3-venv`). A version whose
  environment cannot be made, or whose console does not import in it, is never pointed at,
  and the one in use keeps its own. An installation updated by a version from before
  environments gets its `.venv` the next time the daemon starts, with nothing to do: until
  then, and on a `python3` that cannot make one at all, the launcher runs the machine's
  `python3` as it always has — where the daemon, which cannot read `config.toml` without
  pydantic, makes the environment and starts again in it —, and the console says what it is
  missing and starts again on the environment once it is made;
- **no `pip` is needed to install a package.** On Debian or Ubuntu without `python3-venv`,
  `python3` cannot give an environment pip. When `requirements.txt` lists a package and the
  machine has neither `uv` nor `ensurepip`, `install.sh` and the update fetch
  [uv](https://docs.astral.sh/uv/) themselves — the official binary, at the version pinned
  in `environment.py`, its SHA-256 checked before it is unpacked — into
  `~/.local/share/ponos/uv`, without `sudo`, and install with it. Offline, the new version
  is not made, and the one in use carries on; the next check tries again. An environment
  whose Python a distribution upgrade took away (`.venv/bin/python` leading nowhere, or
  `pyvenv.cfg` naming an interpreter that is gone) is made again by the daemon's next check.
  `ponos doctor` has a *Python environment* line under *Machine* — there, its interpreter runs, and each
  package of `requirements.txt` imports — and when it is not, the command that mends it:
  `ponos update --environment`;
- **the optional extras are declared.** The environment of a new version is built from
  scratch, so a package added by hand to the one before (`pip install piper-tts`) was
  gone at the next update. `[install] extras` in `config.toml` lists the extras of
  `pyproject.toml` that every environment gets — `voice` (Piper) and `browser`
  (Playwright) — and each version ships `requirements-<extra>.txt`, the same export as
  `requirements.txt` with the extra and its hashes. The update installs them in the new
  environment *before* the daemon switches to it. One that cannot be installed does not
  stop the update: `ponos doctor`, the console's health band and a notification say which
  is missing and why, and `ponos extras add <extra>` tries again. The first update onto this
  code declares the extras already installed in the environment in use or in the version
  kept for going back, so an installation that had Piper keeps it. The voices
  (`~/.cache/ponos/voices`) are outside the versions, as before.
  See [Optional extras](#optional-extras-voice-browser).
- **the page chooses nothing.** `POST /api/update` takes no command, no version and no
  path; it asks the remote again, under the lock, for the newest version of the configured
  channel. It answers only a request from this machine carrying the console's guard header
  and, from a browser, the console's own `Origin`. Opened from another machine, the dialog
  shows `ponos update` to copy instead — as it does when the app directory is not
  writable by the console.

The console restarts through its systemd unit when that is what started it, and replaces
its own process with the same command line otherwise.

`runner.auto_update = false` turns the automatic half off; `runner.update_interval_seconds`
changes the hour; `runner.update_channel` chooses between releases and `main` —
`ponos doctor` says which one is followed. An installation made from a local copy (`TR_SRC=.`) has no remote to
compare itself against: it says so once per check and carries on.

> **Requirements** — Linux or macOS, `python3` >= 3.11 (and `uv`, or `python3-venv` on
> Debian and Ubuntu: each version installs httpx, pydantic and cryptography, which the runner imports, and the
> console's FastAPI and uvicorn in a `.venv` of its own — see above), `git`,
> [Claude Code](https://claude.com/claude-code),
> and for pull requests either the GitHub App the console connects or `gh` authenticated.

| Variable | Effect |
| --- | --- |
| `TR_INTERVAL=10` | seconds between two runs (default: 1800, i.e. 30 min) |
| `TR_NO_SERVICE=1` | no daemon and no console: you run `ponos daemon` (or `ponos run`) yourself |
| `TR_NO_WEB=1` | the console's unit is installed, but left stopped |
| `TR_NO_OPEN=1` | the console is started, but not opened in the browser |
| `TR_SRC=.` | install from a local clone, without the network — and without self-updating |
| `TR_REF=main` | install the tip of `main` rather than the newest release, and follow every commit (`runner.update_channel = "main"`) |
| `TR_REF=v1.2` | install that tag rather than the newest release, and stay on it |

---

## Uninstall

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/uninstall.sh | sh
```

It takes back everything `install.sh` put down, on Linux and on a Mac: the Tailscale doors
first (`ponos tailscale disable`, while the binary is still there), then the systemd units
and their drop-ins (`~/.config/systemd/user/ponos*`), the launchd agents
(`~/Library/LaunchAgents/app.ponos.*.plist`, unloaded before they go), the console and the runner loop started
in the background where there was neither, the `ponos://` handler and its `xdg-mime`
association, the icons, the launcher and the installed versions.

`TR_PURGE=1` also removes the configuration, the logs and the history (`ponos.db`
included). Branches already pushed are never touched.

## Export and import

Everything Ponos holds can leave in one archive and come back elsewhere — another machine, a
reinstallation, a drawer. **Settings → Export & import** in the console (an administrator's
page), or the command line:

```sh
ponos export                       # ponos-export-<date>.zip, here
ponos export --no-tickets -o ~/    # without the tickets, into that folder
ponos import ponos-export-2026-11-20-0930.zip --dry-run   # what it would do
ponos import ponos-export-2026-11-20-0930.zip             # merge it in
```

**What goes in.** One box per category, every one ticked but the conversations: the
settings (`config.toml`), the projects and their own settings (validation, models, rights,
the *names* of the vault keys they are given), the context and the agents, the memories (every
scope), the goals, the recurrences, the ideas, the skills and their files, the tickets — their
mission, result and its versions, journal, status, comments, the tickets they come after,
their audit and their history — and, ticked by hand, the conversations with the assistant.
The archive is a zip: a `manifest.json` (the format's version, Ponos's, the date, the
categories and how many items each holds) and one JSON file per category.

**What never goes in, and has no box.** The vault and every secret: no value of
**Context → Vault**, no API key, no GitHub, Telegram or Slack token, no password, no session
cookie, no `.env`. `config.toml` leaves without the keys a secret used to sit under, and every
text of the archive is masked against Ponos's own secrets on its way out. What the archive
carries instead is their **names** — the vault's entries, Ponos's own secrets, the settings
they answer — listed at the end of the export and of the import: what to type again on the
other side. The worktrees, the logs, the caches, the sessions' runs and the library's files
are not exported either.

**Importing.** Drop the archive on the page: Ponos reads its manifest and shows what it holds,
how many items, and what conflicts with what is already here — that preview writes nothing.
Untick the categories you do not want, then pick how:

- **Merge** (the default) adds what is missing and replaces nothing. A row already here and
  identical is ignored; one already here and different is a conflict, listed by its name and
  left as it is. A setting already in `config.toml` with another value is one too.
- **Replace** empties the chosen categories first, and writes the archive's. It asks for an
  explicit confirmation (`--replace --yes` on the command line), and copies `ponos.db` beside
  itself before it starts — `ponos.db.before-import-<date>.bak`; the settings it rewrites
  leave `config.toml.bak`.

**Nothing starts on its own.** A ticket arrives in its status, but a ready, running or
validated one arrives as a **draft**: move it back yourself. Its « On » starts from the status
it arrives in, so the import is not a change that runs it; every recurrence arrives
**switched off**, to be switched on again by hand. Page and ticket identifiers are kept, so a
ticket still points at its project, its goal, its agent and the tickets it comes after; the
rows numbered by the database (memories, skills, ideas, comments) are numbered again, their
files and versions following them.

An archive written by a newer Ponos, in a format this one does not read yet, is refused with
the versions of both: update, then import again. A project's path is the other machine's —
check it in the project's settings if the repositories are somewhere else here.

### Moving a whole installation

An export is made to be chosen from, merged, and handed over without a secret. Moving the
installation that runs your tickets — a laptop to a server, and back — is the opposite:
nothing to choose, nothing to merge, and the vault has to come too. That is `ponos migrate`:

```sh
ponos migrate check                  # what stands in the way, and what to look at again on the other side
ponos migrate export -o ~/           # ponos-migration-<date>.tar.gz: everything, the vault and its key included
ponos migrate import <archive> --dry-run   # what would arrive — writes nothing
ponos migrate import <archive> --yes       # this Ponos replaced, left paused
```

**What goes in**: `ponos.db` (tickets, history, recurrences, ideas, memories, skills, Context,
projects and their settings, conversations), `vault.db` and its key, the files the pages and
the library carried, the channels' memory, and `config.toml`. The archive holds every secret
of the installation: it is private to your account, carried over the tailnet, and deleted once
imported. The clones, the worktrees, the logs and the caches stay behind — each project is
cloned again from GitHub by its first ticket.

**The export waits for a quiet machine.** It is refused while a session runs or the daemon is
up: `ponos pause`, wait for the sessions to end, `ponos service off`. `check` lists the
worktrees holding work nobody pushed — a blocked ticket's diff — since those do not travel.

**The import replaces, and keeps what it replaced.** It is refused while the daemon or the
console runs on that machine. What was there is moved into `before-migration-<date>/` in the
state directory. The keys of `config.toml` that belong to the machine — `workspace_root`, the
console's `host`, `port` and `url`, `[install] extras`, `[machine]`, `[browsers.*]` — keep
this machine's values; the rest is the archive's. A project's path that leads nowhere here is
dropped when the project names its GitHub repository; one without says so, to be copied by
hand. A `PONOS_VAULT_KEY` that holds another key is refused: leave it empty, and the archive's
key is written where this machine keeps its own. Ponos arrives **paused**: `ponos resume` once
you have looked. The import says what to look at — each recurrence and its hour, a timezone
other than the archive's, and every recurrence, context page, skill or memory that still names
Claude in Chrome or a `deviceId`.

The whole procedure, from a laptop to the server and back, with its checklist, is
[Move an installation here](../DEPLOY.md#move-an-installation-here).

## Optional extras (voice, browser)

Two features need a package the base installation does not carry: `voice` (`piper-tts`,
the console's voice) and `browser` (`playwright`, Ponos's own browser).

```sh
ponos extras list          # each extra: installed? declared?
ponos extras add voice     # install it in the environment in use and write [install] extras
ponos extras remove voice  # stop keeping it, and uninstall it
```

An extra added this way is kept by every update (see above). Do not `pip install` it by
hand: the next version's environment would not have it.
