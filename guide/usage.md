# Every command

[The guide](README.md) · [Ponos](../README.md)

The `ponos` command, from a terminal.

## Usage

```sh
ponos config       # convert config.toml if an older version wrote it, else open it in your editor
ponos config --convert       # convert it if it needs it, and never open an editor
ponos list         # the ready tickets, and their project
ponos daemon       # hold the places and fill each one as it frees — what ponos.service runs (--dry-run)
ponos run          # start now what can start: the daemon is asked, or this runs alone when there is none
ponos run --dry-run          # what it would do, touching nothing
ponos run --ticket <url>     # that one ticket now, in a free place — or says none is (--force: past the limit, once)
ponos run --limit <n>        # with no daemon: at most that many tickets in this run
ponos logs -f      # follow the running session (--follow)
ponos logs <ticket>          # the last session of that ticket (--raw: the raw JSON stream)
ponos logs <ticket> --runs   # the ticket's runs, from the local journal
ponos logs --service         # the runner's and the console's own log, ponos.log
ponos show <ticket>          # its mission, its result and its journal
ponos show <ticket> --result # the result alone, as it is — to pipe into a clipboard or a file
ponos move <ticket> <status> # change a ticket's status as the console does, without its login (--from <status>: only if it is still in that one; --at <when>: scheduled for then) — see « On »
ponos fix <ticket>             # rebase, resolve and fix a ticket blocked on its merge — red job, conflict, base moved (--choice "…": for a conflict to decide); twice at most
ponos stop [<ticket>]          # pause a session in progress (--abandon: abandon the ticket; --all: every session; --yes: no question); alone, lists what is running
ponos resume <ticket>          # a paused ticket back in Ready (`ponos move <ticket> ready`)
ponos pause                    # pause Ponos as a whole: nothing new starts, nothing merged or published — the sessions in flight finish (see Pausing Ponos in console.md)
ponos pause --now --until "demain 9h"  # pause the sessions in flight too, work saved (--yes: no question); --until: resume on its own then
ponos resume                   # without a ticket: Ponos back at work, the tickets the pause stopped back in Ready
ponos comment <ticket> "text"  # comment on a ticket, as a reply from the console does
ponos on <ticket> "prompt"     # write a ticket's « On » prompt (empty: clear it)
ponos edit <ticket> --title …  # change fields (--body, --on, --priority, --model, --effort, --validation, --project, --type, --subtype, --at, --after); an empty value clears
ponos schedule <ticket> <when>  # hold it back until then: "2026-11-21 09:00", "demain 9h", "+2d" — `now` removes the date (see Scheduled in board.md)
ponos status       # daemon, console, the pause, places taken and free per project, the queue and why each waits, recent tickets
ponos history      # what has been handled, with the pull requests (-n, --number: how many)
ponos history --csv --project <name> --month 2026-10   # every session of a project and what it cost, as CSV (--since, --to: another period)
ponos projects     # project → local repository mapping
ponos chats        # the latest console conversations: id, date, title, project (-n, --number; --search: words in the title or the content)
ponos chat <id>    # one conversation as text, user and assistant only (--tools: with the tool calls); the id may be shortened to its first four digits
ponos diagnose "<what does not work>" --project <name>  # a Diagnostic ticket, ready: the cause found, then its fix tickets (--draft: leave it in the drafts)
ponos subtypes     # the code tickets by sub-type
ponos subtypes --backfill    # fill the empty ones from their prefix (--dry-run: write nothing, --all: done and cancelled ones too)
ponos schedules    # what comes back on its own, and when it next does
ponos schedules --run <name>  # make its ticket now, without waiting for the hour (refused if the last one is still open, or if one was already made today — or this hour, for an hourly schedule; --force: anyway)
ponos doctor       # full diagnostics
ponos doctor --tighten       # only close the state directory to other accounts: modes change, nothing is removed (configuration.md)
ponos clean                  # empty worktree directories that are only root-owned residue (no .git) or orphaned worktrees (a .git pointing at nothing) with nothing uncommitted
ponos clean --force          # remove worktrees, their branches, and scratch dirs
ponos clean --force --days <n>  # and drop the session logs older than that many days (default 14)
ponos update       # move the installation to the newest version
ponos update --check         # what is available, changing nothing
ponos update --environment   # make the .venv of the version in use again
ponos update --node [archive]  # move to the Ponos that runs on Node, tried first on a copy of the board — once one is released
ponos update --back          # and back to the last version that ran on Python, with what was done since
ponos extras list            # the optional extras (browser): installed and declared?
ponos extras add browser     # install one in the environment in use, and keep it through updates
ponos extras remove browser  # stop keeping it, and uninstall it
ponos export       # this Ponos in one archive, ponos-export-<date>.zip — never the vault, never a secret (installation.md#export-and-import)
ponos export --no-tickets -o <file>  # without the tickets (--tickets: with them, the default), to that file or folder (--output)
ponos export --conversations  # also the conversations with the assistant (--skip <category>: leave one out)
ponos import <archive>       # merge an export in: what is missing is added, nothing here is replaced, conflicts listed
ponos import <archive> --dry-run  # the preview: what would be imported, ignored, in conflict — writes nothing
ponos import <archive> --replace --yes  # empty the chosen categories first, ponos.db copied beside itself before (--only <category>: that one only)
ponos migrate check          # before moving: sessions, daemon, worktrees with unpushed work, recurrences and missions naming Claude in Chrome (installation.md#moving-a-whole-installation)
ponos migrate export -o <dir>  # this Ponos whole, vault and its key included, to ponos-migration-<date>.tar.gz in that file or folder (--output) — refused while a session or the daemon runs
ponos migrate import <archive> --yes  # replace this Ponos with it, what was here moved to before-migration-<date>/, left paused (--dry-run: say what would arrive)
ponos service on   # write the units, (re)start the daemon and the console — the sessions in flight carry on
ponos service off  # stop the daemon, the console and the Tailscale doors
ponos service status         # the state of ponos.service, ponos-web.service and ponos-tailscale.service
ponos service run  # the web console, in this terminal (it already runs on its own)
ponos service run --host <address> --port <port>  # bind elsewhere than web.host and web.port
ponos service run --print-token    # print the console's token, and exit
ponos service run --sign-out-everywhere  # end every browser's and every connector's sign-in, and exit
ponos open <uri>   # what a ponos://session/<id>?cwd=<path> link runs on the desktop
ponos tailscale [status|apply|enable|disable|watch]  # the console on your tailnet, MCP through Funnel (--interval: seconds, for watch)
ponos machine totp          # the Machine page's second factor: a TOTP secret kept in the vault, shown once (--label for the app, --off to remove it)
ponos computer [install|status]  # computer use: the user service of Cua Driver, written and started, or how it stands
ponos computer orca [on|off|status]  # GNOME's screen reader: turn it on or off, or say if it is on
ponos notify [message]       # send yourself a test message on Telegram or Slack
ponos notify --pair          # find your Telegram chat id and save it
ponos notify --digest        # send the digest of the period under way, now
ponos mcp token    # a key to the MCP server, for a client that cannot sign in (--read-only, --name)
ponos mcp list     # the address to paste in Claude, the MCP clients and their last writes (-n, --number: how many)
ponos mcp revoke <client>    # take back every key of one client
ponos hook pre-tool-use --rules <file>   # what Claude Code runs before each tool: the guards of a session (guide/safety.md)
ponos vault list   # Ponos's own vault: names, projects, last use — never a value
ponos vault set <NAME> --project <P>   # keep a value, read from stdin or asked without echo (--all-projects: every project, those added later too; --kind login|note, --description, --expires, --url for its site, given as <NAME>_URL)
ponos vault rm <NAME>       # remove an entry for good (--yes without a terminal)
ponos vault rotate          # seal every entry again under a new key
```

The first attempt is best made by hand, on a ticket you choose:

```sh
ponos run --ticket http://127.0.0.1:8787/tickets/... --dry-run   # look first
ponos run --ticket http://127.0.0.1:8787/tickets/...             # then go
```

### Exit codes

What a script, a cron line or a container's healthcheck can read from `$?`:

| Code | Means |
|------|-------|
| `0` | Done — and also a `run` that found the daemon and asked it to look, or a network that is down: the next look is the one that does the work. |
| `1` | A problem to look at: `doctor` found some, the board could not be read, a `run` whose every ticket failed (one failed out of three is still `0`), a `run --ticket` the daemon had no free place for. |
| `2` | Nothing was tried: the configuration cannot be read or is unusable (`run`, `status`, `doctor`, `notify`…), a command line `ponos` does not understand, or a checkout refused because it would write the real state. |
| `130` | Stopped with Ctrl-C. |

### Each session's tests take their part of the cores

Every test runner a session calls would take a worker per core, beside the other
sessions doing the same. The session is told a number instead, in its prompt and
in `VITEST_MAX_WORKERS`, `PLAYWRIGHT_WORKERS`, `PYTEST_XDIST_AUTO_NUM_WORKERS` and
their kin: the cores divided among the sessions running when it starts, itself
included, plus one that may start next while `runner.max_concurrent` has a place
for it — never more than 8, nor than one per GB of free memory, and one at the
least. A session alone on twenty cores gets 8; five side by side get 3 for the
next one. The number is decided at launch and does not change while the session
runs.

### The runner gives way to your desktop

The sessions run in the daemon's unit, `ponos.service`, and the unit puts them
in the background: `Nice=10`, `CPUWeight=20` (the desktop's apps keep
the default 100), `IOSchedulingClass=idle` (they touch the disk when nothing else
wants it), and `MemoryHigh=60%` — past 60% of the machine's memory, the kernel
reclaims theirs and slows them down rather than yours. Five sessions at once no
longer make the browser they share with you crawl; they take longer instead.

`ponos service on` rewrites the unit, and `ponos doctor` reads back what systemd
applies (*Priority*, under the machine): a unit written before this warns until
it is rewritten. To give the runner more room, override a line in a drop-in
rather than in the unit, which `ponos service on` and every update write again:

```ini
# ~/.config/systemd/user/ponos.service.d/priority.conf
[Service]
MemoryHigh=80%
```

then `systemctl --user daemon-reload`.

### What `clean` removes, and what it refuses to

A branch is named after its ticket, so it is the same name on every attempt. A
run that finds it there picks it up rather than refusing the ticket — the branch
is checked out again, replayed on top of the newest base, and the session
continues what the last one committed. `clean --force` is what you run when you
would rather it started over: it removes the branch along with the worktree, but
only when nothing on it is anybody's but the runner's.

A branch with commits of its own that are not on the base branch, one whose pull
request is still open, or a worktree holding changes that were never committed:
those are kept, named, and given the reason. That ticket stays blocked until you
look at it — which is the point, since a commit that failed to push is sometimes
the only copy there is — and the line printed under it is the command that drops
the branch once you have what you need.

`clean --force` leaves alone the worktree of every ticket in flight — a session followed,
a session written down for the daemon to take back, a ticket claimed: a worktree kept by a
failure and the worktree a session is working in right now sit side by side, and nothing
on disk tells them apart. And it only ever acts on a repository that claims the directory:
a directory counts as a worktree when it carries git's `.git` *file* and the repository
that file names lists it among its worktrees. Anything else — a scratch directory, a clone
a session made inside one — is removed as a directory, and git is never asked from inside
it, where it would have climbed to whatever repository the state directory sits in.

Nobody has to remember it, though. Once a day the daemon tidies on its own — the
retention is `log_retention_days`: session logs older than that — and in `ponos.db`
the steps of the runs of that age (the runs themselves stay, with their outcome and
cost), the sync journal, the MCP calls and the finished transitions, the file being
compacted once a quarter of it is free — and, with
`clean_done_worktrees` on, the worktrees and scratch directories of tickets the
board says have been **done** or **cancelled** for that long, plus the scratch
directories of tickets no longer on the board. A ticket in progress, blocked,
failed or in review keeps its directory until `stale_worktree_days` (30) have
passed without anything touching it; even then a worktree whose ticket is in
progress, or that holds uncommitted changes or commits no remote has, is kept
and named. A branch is deleted only when a remote holds all its commits. A
folder under `worktrees/` that no repository knows, with no `.git` and no ticket
on the board, goes like an orphan scratch directory. An orphaned worktree — its
`.git` file names a registration git already removed, what `git worktree remove
--force` leaves when containers wrote files as root in it — is compared with its
ticket's branch: with no uncommitted change it is removed, or moved aside to
`leftovers/` when it cannot be deleted, and the tidy says which; otherwise it is
kept and named, with the `mv` that puts it aside. `ponos clean` does the same, and
says `removed` only once the directory is really gone; `ponos doctor` counts
orphans with residue under *Worktrees*.

Apart from that daily tidy, `logs/` has a ceiling of its own: `runner.log_max_mb`
(4 096 MB). At the daemon's start and then at most once an hour, a folder over it
loses its oldest files — by modification date, the service journal's rotated
`ponos.log.N` included — down to 90 % of the ceiling. The logs of a ticket a session
is working on, or that is running, blocked, in review or validated, and the live
`ponos.log`, are never removed: when only those remain over the ceiling, the journal
says so (WARNING) and so does `ponos doctor`, which also shows the folder's size.
Each rotation is noted in `ponos.log` (files, size freed); a log that was removed is
reported as "removed by the rotation" by `ponos logs <id>` and by the console, and
`ponos.db` keeps the run, its outcome and its cost.

The same tidy empties the temporary folders — each session works in a `TMPDIR`
of its own under `~/.cache/ponos/tmp`, removed when it ends, and what is left
after `tmp_retention_hours` goes, with the old `tmp*` folders of `~/.cache` and
`~` — and prunes Docker (`docker_prune`): the images, build cache and volumes no
container refers to. `ponos doctor` shows the temporary folders in the size of
what Ponos holds, and what Docker could give back. `ponos clean --force` never
lists, nor stops what runs in, the worktree of a ticket in progress.

The disk is watched too. Under `min_free_disk_mb` free, the run tidies before it
starts a ticket (at most every ten minutes), and if the space is still short it
starts nothing — the ticket stays in Ready, not Blocked, and the console and a
notification say so. `worktree_exclude = "docs/media"` makes new worktrees
without those folders (a sparse checkout, decided before the first file is
written), so a repository's videos never fill the disk once per ticket. The
*General* page of the console's settings shows the space the three directories take, with
a **Clean up** button that applies the same retention straight away — once confirmed, since
what it removes does not come back — and
`ponos doctor` says both.
