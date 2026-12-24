# Troubleshooting

[The guide](README.md) · [Ponos](../README.md)

## While installing

| Where it stops | What to do |
| --- | --- |
| the installer prints `✗ … is missing` | run the command printed under it, then the install line again — everything missing is listed at once |
| `Failed to connect to bus` (an older installer) | there is no systemd user session here — WSL, a container, SSH: install again, the console is now started without it |
| the browser does not open | open `http://127.0.0.1:8787` yourself; nothing answers? `ponos service run` starts it and says why it cannot |
| `ponos: command not found` | `~/.local/bin` is not in your `PATH` — the installer prints the line to add |
| the demonstration ticket fails | the console shows what the run said. *Run the full diagnosis* on the summary is `ponos doctor`, and is the text to paste when asking for help |

[When it does not work](#when-it-does-not-work) has the rest, once Ponos runs.

---

## When it does not work

| Symptom | Most likely cause |
| --- | --- |
| a comment gets no answer | the comment is not addressed to it — reply under one of its reports, or name it (`@claude`). `ponos doctor` says whether replies are on |
| the agent knows nothing about you | the global context, on top of the Projects page, is empty. The run says so once |
| the runner says it is not answering a ticket any more | it gave that ticket `reply_max_per_day` answers in 24 h. Write `@ponos resume` there — see [the cap on a ticket's answers](tickets.md#the-cap-on-a-tickets-answers) |
| a comment on a ticket changes nothing | the ticket is *done*, or no run of this host ever reported on it — those two never wake |
| a ticket ignores its agent | the `Rôle` column is missing or is not a relation — `doctor` names it |
| “project not found on disk” | none of what the project declares leads to a repository — the comment lists each way that was tried and why it failed. Fix its `Path` or `Repository` property, or set its *Repository path* in the project's Settings tab |
| a ticket ran, but its comment says a declaration is wrong | the repository was found by a fallback: a `Path` pointing nowhere, or a `Repository` GitHub has since renamed. Correct the project page — `ponos projects` shows it with a `!` until you do |
| a ticket became a document when you wanted code | its project names no repository. Give the project page a `Path` or a `Repository` |
| “nothing to work from” | the ticket has neither a title nor a description — a page left on the bare template counts as empty |
| a ticket failed with “the runner itself broke” | something raised while that ticket was being handled — a board that stopped answering, a bug. The comment carries what was raised, and the other tickets ran on. A git or `gh` command that outlives its timeout is not one of those any more: it answers as a failed command (code 124), which every step already knows how to report |
| a ticket sat in *In progress* forever | it no longer can: the daemon puts back any ticket this host claimed that no session is on any more |
| the daemon runs and nothing moves | `ponos status` says why each ticket of the queue waits: every place taken, its project at its limit, a ticket it comes after, or the subscription's window spent — until when. Tickets are where they were, and start as soon as that changes |
| a ticket ran before and its branch is still there | it is picked up, not refused: the branch is checked out again and rebased onto the base branch, and the session continues from what it already holds. The ticket's comment says so, and says when the rebase conflicted. `ponos clean --force` is what starts it over instead |
| “could not make the worktree”, git saying the directory already exists | an earlier attempt's worktree that git no longer knows: its `.git` file points at a registration `git worktree remove` dropped while it stopped on files a container wrote as root. Ponos clears it on its own when it holds nothing uncommitted — compared with the ticket's branch — by a container if it must, or moves it into `leftovers/` under the state directory; `ponos.log` says which. When it does hold changes the ticket stops, and the message gives the path and the `mv` that puts it aside |
| `branch … is checked out in …` | two attempts at the same ticket at once, or a worktree kept somewhere else — the one case that still stops it. `git worktree remove <path>`, once you are done with what is in there |
| no desktop notification | `notify-send` is missing, or the service has no session bus. `ponos logs --service` says which way each one went — `dbus+follow`, `notify-send` or `nothing`, and why it fell back (a tool missing, what `gdbus` refused) — or, once a day, that `notify.desktop = false` switched them off |
| a desktop notification that does not open its ticket | the click needs `gdbus`, `dbus-monitor` and `xdg-open`, and a desktop that says it supports notification actions. Without them the notification is shown as it always was. The process that follows a notification writes to `ponos.log` too: the identifier the desktop gave it, the action clicked and what `xdg-open` returned, or that it was closed without a click, or that nobody clicked within the hour. A daemon started before the desktop session has no display: the opening takes `DISPLAY`, `WAYLAND_DISPLAY`, `XDG_CURRENT_DESKTOP` and `XDG_SESSION_TYPE` from `systemctl --user show-environment` when it lacks them, and the journal names those it took. It also carries the activation token GNOME sends with the click (`XDG_ACTIVATION_TOKEN`, `DESKTOP_STARTUP_ID`), so that under Wayland the page opens in front rather than behind — the journal's line says `with an activation token` |
| nothing arrives in Telegram or Slack | `ponos notify` says which end refused — a revoked token, a chat id that is not yours, a bot not invited to the channel |
| an answer typed in Slack changes nothing | the bot cannot read the channel: add `channels:history` (or `groups:history`, `im:history`) and reinstall the app |
| an answer lands on the wrong ticket | a bare “oui” answers the last question asked. Reply *to* the message, or paste the ticket's link, when two are waiting |
| the runner talks but never listens | `notify.replies = false`, or the daemon runs `--dry-run`: answers are only read by a real one |
| the daemon stops when you log out | `sudo loginctl enable-linger $USER` |
| `status` says `ponos.service` is not running | it was stopped, or keeps failing: `journalctl --user -u ponos.service -n 50` says why, `ponos service on` writes the unit again and restarts it — the sessions in flight carry on |
| the console says a page could not be displayed | a part of it did not arrive, even asked for twice — the network changed or dropped — or the tab was left open across an update: **Reload**. If it comes back, unfold *Technical details* and report what it says |
| the version never moves | the install directory is a copy, not a clone: an installation older than self-updating, or one made with `TR_SRC`. `doctor` says which — run `install.sh` again |
| branch pushed, no pull request | `gh` cannot reach its credentials from a systemd service — locked keyring. Use `gh auth login` with a token, or set `GH_TOKEN` in the unit |
| `claude: command not found` in the journal | the PATH baked into the unit predates a node version change: run `install.sh` again |

Session logs are in `~/.local/state/ponos/logs/` (one `.jsonl` per ticket, the raw
session stream), the history in `ponos.db` (`ponos history`), and the daemon's own journal in
`journalctl --user -u ponos -f`.

The runner and the console also keep a journal of their own, `ponos.log`, in the same
`logs/` directory: every line they print, dated and levelled, and — which the standard
output never shows — the full trace of every error they caught, a route of the console
that answered a 500 included, and a line for each request that came back 4xx or 5xx. It
turns over at a megabyte and keeps five files behind; `ponos clean --days` drops the old
ones with the session logs. Values read from a vault and anything shaped like a token
(`ghp_…`, `sk-…`, a Telegram bot token…) are masked before they are written.
`ponos logs --service` prints its end (`-f` follows it), and the console shows the same
lines in **Settings**, under *What this console runs on*, with **Read the journal**.

`~/.local/state/ponos/ponos.db` is the runner's local memory — a SQLite file, kept
beside the board rather than instead of it. Its schema is numbered and brought up to date
the first time a process opens it; `ponos doctor` opens it and says at which version it
is, and how much room the file and its `-wal` take, and a file written by a newer Ponos
is refused untouched rather than read: update Ponos instead. The daily tidy keeps it from
growing for ever: what it holds row by row — the steps of each run, the sync journal, the
MCP calls, the transitions that are over — goes after `log_retention_days`, as the logs do.

Each migration is remembered by its name, in the `migrations` table, and not only counted:
one the file has not been through is applied wherever it sits in the list, and one it went
through under another rank — a branch's code, not yet rebased, migrated it in its own order
— is not applied twice. A file that names a migration this code does not know is refused
the same way as a newer one. A file from before the table is given the names of its first
migrations, by its version.

`ponos doctor` also compares the tables themselves with the ones this version makes on an
empty file:

- **another order, the same tables** — it says so for information, and there is nothing to do;
- **a table or an index is missing** — an error, since what uses it fails without a word.
  `doctor` names it and gives the commands: stop the runner and the console, copy the file to
  `ponos.db.before-repair.bak`, add what is missing. It never runs them itself;
- **a column differs** — an error too, without a command: open an issue with what it names,
  and work on a copy of the file.

Before it applies the first migration a file is missing, Ponos copies the file as it was to
`ponos.db.v<N>.bak` beside it — N its schema version then, a copy SQLite takes whole even
while the other process writes — and keeps the last three. That is the way back after an
update: the previous version stays on disk, but refuses the file the new one migrated.
`ponos doctor` names the latest copy and the command that puts it back; stop the runner and
the console, remove `ponos.db-wal` and `ponos.db-shm`, copy the `.bak` over `ponos.db`, then
point `~/.local/share/ponos/app` at the previous `app-<commit>`. What the runner wrote since
the copy is lost.

Launched from a repository rather than from its installation — `PYTHONPATH=src python3 -m
ponos …` in a checkout or a worktree — Ponos refuses to touch the real state until
`XDG_STATE_HOME` is set: `XDG_STATE_HOME=$(mktemp -d)` for a state of its own, or
`XDG_STATE_HOME=~/.local/state` to really work on the installation's. The tests set it.
Even then a repository never migrates the installation's `ponos.db`: it opens the file when
there is nothing to apply, and refuses it otherwise.

It holds what used to be a dozen JSON files beside it — the history, the claims, the replay
counts, the conversations, the credit waits, the Markdown mirror's stamps and journal, the
index of project pictures. An installation that still has them reads each one in, once,
the first time the new version starts, and renames it `<name>.imported`: nothing is
deleted, and once you have checked that `ponos history` and the console say what they
said, the `.imported` files can go. The session logs stay files, under `logs/`.

#### The run journal

Every run — one session on one ticket — is a row of `ponos.db`, and every step of it a
row under that: what the agent said, which tool it called on what (a command, a file),
which call failed, when, and what the run had cost so far when that is known. It is
written as the session goes, whatever
`runner.progress` says; it is closed with what the ticket came to (*done* with its pull
request, *blocked* with its question, *failed*, *waiting* for credit). A run the runner was
killed in keeps no status, and reads as such.

It is what the console's **live** tab reads, a page at a time, and what `ponos logs
--runs` lists. The ticket's page keeps only the agent's sentences and the result; the
`.jsonl` beside it stays the complete record — what a command printed, what a file held —
which the journal does not copy. A database that cannot be written switches the journal
off for that run, and the ticket goes on.
