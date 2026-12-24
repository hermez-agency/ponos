"""The runner's local memory, in one SQLite file: ~/.local/state/ponos/ponos.db.

It began beside the board, as what the runner keeps *about* its own work and
wants to ask questions of rather than read back whole, and has since become
the board itself (migration 44 onwards) — the
dozen JSON files beside it, each with its own atomic write and no version
number, could only ever be reread from the first line. `sqlite3` ships with
Python, so the core still needs nothing but `python3` and `git`.

**One connection per process, and WAL.** The timer's run and the console are
two processes writing the same file at the same time. Write-ahead logging lets
one write while the other reads, and `busy_timeout` makes a second writer wait
its turn instead of failing on `database is locked`. Inside a process, the
console answers from several threads: they share the one connection, and
`transaction()` takes them in turn.

**Migrations, numbered by `PRAGMA user_version`.** The schema's version lives
in the file's own header, so it cannot drift from the tables it describes.
`MIGRATIONS` is an ordered tuple, and the version is how many of them have
been applied: a migration is only ever appended, never edited once released —
an installation that already ran it will not run it again. Each one runs in
its own `BEGIN IMMEDIATE` with the version bumped inside it, so a migration
that raises leaves the file as it was, and two processes starting together do
not both apply it: the second waits on the write lock, reads the version again
once it has it, and finds nothing left to do.

**Migrations known by their name, not only by their number.** Counting
assumed one list for everybody, and a branch has its own until it is rebased:
the file migrated by a branch where `_write_ups` was the 18th was then asked by
main, where it is the 19th, to apply the 19th once more — and every run's
journal stopped on "table write_ups already exists" for an evening. So the file
keeps, in `migrations`, the name of each one it went through (a function's name
without its underscore) and when, and `migrate` applies those whose name is not
there, wherever they sit in the list; one applied under another rank is not
applied again. A file from before the table has it filled in from its version,
by rank, as the only thing it can be read from — `at` empty, since nobody wrote
the moment down. `user_version` is still kept, as the number of names, for the
runner from before them. `doctor` says when the names are not in the code's
order: the file was once written by another branch's code.

**A name is not the table it stands for.** The names filled in by rank said
`mends` of a file whose 20th migration, a branch's, had made that same table
as `repairs`. Every read of `mends` failed from then on, each caught as one
unreadable table is, and no red pull request was sent a session for two months
while `doctor` spoke only of the order. So `drift` compares the tables
themselves with those the migrations make on an empty file.

**A file newer than the code is refused, not read.** A downgrade — a rollback
of the install, two machines sharing a state directory — would otherwise have
an old runner writing into tables it does not know the shape of. It says which
version it found and which it knows — or which migration it has never heard
of, the mark of a newer version or of another branch — and touches nothing.

Migration 1 holds what the next tickets need first: a run, and the steps of a
run. A run is one session on one ticket — a ticket run three times is three
rows, which is the point: `history.jsonl` keeps one line per outcome and has
no place for the attempts in between. The ticket is referred to by its board
id and copied by title, because the board is not ours to join against and a
renamed or deleted ticket must not take its runs with it. Times are ISO 8601
in UTC, as text, the way every other file here writes them; `status` stays
NULL while a run is still going, so a run killed mid-way is findable for what
it is. A step is one line of what the session did, in order — `position`
rather than the clock, because two steps can share a second.

Migration 2 is what filling them taught: a step is `said`, `tool` or `error`,
and a tool step is two things — the tool, and what it was pointed at — which
one `text` column could only hold glued together. So `tool` has its own, and
`cost_usd` says what the run had cost when the step was taken, as far as it
was known then: Claude Code reports a price at the end of a session, so it is
NULL until one has ended — the first half of a session picked up again.
See journal.py for who writes them, and who reads them.

Migrations 3 to 9 are the tables that took over the JSON files that once sat
beside this one — the history, the claims, the replay counts, the
conversations, the credit waits, the Markdown mirror's stamps and journal, the
index of project pictures — one file per migration. They used to read each
file in; every installation has been through them since, so they only create
their table now, and a file still lying there is read by nobody: this file is
the runner's only memory. Session logs stay files: they are read whole, by a
person, and are pruned by age.

Migration 10 has a run say which model it ran on, whether that model was
chosen by the runner rather than written by somebody, and whether it was one
level up from a run that failed — what models.py reads to climb once, and only
once.

Migration 12 holds the ideas Ponos proposes and what was decided about them —
see ideas.py. A batch is a row of its own because a batch is what a session
costs: ten ideas come out of one call, and the price is the batch's before it
is anybody's share. An idea outlives the decision taken on it — kept or thrown
away, it stays, since it is what the next batch is told never to propose again.

Migration 13 is the MCP server's — see web/oauth.py and web/mcp.py: the clients
that registered, the codes and tokens they were given, and every write one of
them asked for. A token is kept as its SHA-256 and never as itself, so a copy of
this file opens nothing; a code, an access token, a refresh token and a token
drawn for Claude Code are one table told apart by `kind`, because they are
checked, expired and revoked the same way.

Migration 14 tells who wrote an idea and what happened to it since. An idea is
Ponos's or a person's (`origin`, and the person's name and picture, copied as
they were then, since nothing here can look a person up later); a person may
reword one, and the last of them is kept with the moment. Being kept and
becoming a ticket part ways: `kept` is a decision, `ticket` is a page on the
board — every idea kept before this migration had become one, so it is moved
there. `changed_at` is when the status last changed, whichever way: unlike
`decided_at`, it is not cleared when an idea is proposed again.

Migration 15 is why a ready ticket is still where it is: the pass writes it
down each time it reads the column and leaves a ticket there — still running,
every place taken — and the console reads it to say so on the card. Nothing
about it outlives the pass that wrote it, so the table is rewritten whole, and
emptied when the pass ends; it is a table and not a file because the console
reads it while the run writes it.

Migration 16 holds what a project decides for itself, against the settings of
`config.toml` — see project_settings.py. One row a project, keyed by its page
id without dashes, and its settings as one JSON object: the first of them is
its own automatic validation, and the next ones are keys of the same object
rather than a migration each. Here rather than on the board because nobody
should have to add a column to their board for a switch of Ponos's;
the project's name is copied beside it, as `runs` copies a ticket's title, so
that the global settings can say which projects decide for themselves without
reading the board.

Migration 17 gives a stop its cause: a `code` column on the history and on
the runs, from the catalogue of blocks.py. It once read the cause back from
the sentences of the lines written before it; every installation has been
through it since, and it only adds the two columns now.

Migration 19 is the tickets whose session was picked up once more, only to
write the report it stopped without — see `Execution._write_up`. Once a ticket,
ever: a session that does not write it when asked is not asked again, on this
run or on the next one, and the table is what remembers that across a restart.

Migration 21 sorts an idea into one category — UX/UI, feature, security or
technical, see ideas.py. A column with one value rather than a table of tags,
because an idea is one of them and nothing else. Those written before it are
left unsorted (""), not guessed at: nothing read then said which they were.

Migration 24 gives an idea its score, out of 100 — see ideas.py. A column of
its own rather than a key of `detail`, because the list is sorted and filtered
on it; NULL is "not scored", which is what every idea from before it is, and
stays until somebody asks for it to be scored. The line that says why is
read, never sorted on, so it goes into `detail` with the rest of what an idea
says.

Migration 27 is what finding ideas on a schedule remembers — see
idea_schedule.py. `idea_plan` holds the moment of the next pass (a single row,
with the timing keys it was drawn from), `idea_passes` one row per pass done.

Migration 28 is what the day's spending limit adds up — see `state.spend`. One
row per session the runner started, written the moment it ends, whatever
becomes of its ticket afterwards. The history could not be that: it holds one
line per *ticket*, written once the ticket is closed, and the sessions that
name it, classify it or repair its CI, or whose ticket never got as far as its
line, were paid without ever reaching it. What the history said was spent is
copied in, so that the day the migration runs keeps its figure.

Migration 29 gives a sync stamp the file's own fingerprint — see `sync.Stamps`.
A file changed in an editor keeps the `edited` it had, and the timestamp alone
never saw it; what the file said when the two boards last agreed does. Empty
for the stamps written before it, filled in by the next pass that finds both
sides still agreeing.

Migration 39 is the people a console is shared with — see web/accounts.py. An
account is an email, a name, a scrypt digest and a role; an invitation is kept
as the SHA-256 of its link, as an MCP token is, and deleted once taken; the
audit is one row per thing somebody did to a ticket from the console, the name
copied as it was then, as `ideas` copies who wrote one. The console's own
sign-in of `[web]` is not a row: it is the first administrator, whatever the
file says, and needs nothing migrated to stay one.

Migration 44 is the ticket itself, which `ponos.db` is about to become the
source of — see tickets.py. A row a ticket with the properties of the board
and the two parts of its page, the tickets it comes after, its comments, and
the queue of changes the mirror of the time had still to push. Only the tables are
here: nothing reads or writes them yet.
"""

from __future__ import annotations

import os
import sqlite3
import threading
import time
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any, NamedTuple

from .config import RealStateRefused, checkout, refuse_real_state, state_dir

# How long a writer waits for the other process to finish before it gives up.
# A run's write is a row or two; the console's, the same. Five seconds is many
# times either, and still short enough to be an answer.
BUSY_TIMEOUT_MS = 5000

# How many copies taken before a migration stay beside the file: one per
# version gone through, and an update rarely jumps more than one or two.
BACKUPS_KEPT = 3

# The share of the file left free by deleted rows past which `compact` rewrites
# it. SQLite reuses a free page for the next insert, so a little is no waste.
VACUUM_SHARE = 0.25


class DatabaseError(Exception):
    """The local database cannot be opened, or cannot be brought up to date."""


class TooNew(DatabaseError):
    """The file was written by a newer Ponos than the one running."""


def path() -> Path:
    return state_dir() / "ponos.db"


def _runs_and_steps(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE runs (
            id          INTEGER PRIMARY KEY,
            ticket      TEXT NOT NULL,
            title       TEXT NOT NULL DEFAULT '',
            kind        TEXT NOT NULL DEFAULT '',
            project     TEXT NOT NULL DEFAULT '',
            agent       TEXT NOT NULL DEFAULT '',
            session     TEXT NOT NULL DEFAULT '',
            log         TEXT NOT NULL DEFAULT '',
            started_at  TEXT NOT NULL,
            ended_at    TEXT,
            status      TEXT,
            reason      TEXT NOT NULL DEFAULT '',
            cost_usd    REAL
        )
        """
    )
    connection.execute("CREATE INDEX runs_by_ticket ON runs (ticket, started_at)")
    connection.execute("CREATE INDEX runs_by_start ON runs (started_at)")
    connection.execute(
        """
        CREATE TABLE steps (
            id        INTEGER PRIMARY KEY,
            run       INTEGER NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
            position  INTEGER NOT NULL,
            at        TEXT NOT NULL,
            kind      TEXT NOT NULL,
            text      TEXT NOT NULL DEFAULT '',
            UNIQUE (run, position)
        )
        """
    )


def _history(connection: sqlite3.Connection) -> None:
    """One row per outcome, the whole entry kept in `entry`.

    The line is kept whole because its keys vary with what happened (a pull
    request, a merge, a reason); what one sorts and sums on — when, which
    ticket, how it ended, which project, how long, how much — is copied into
    columns of its own.
    """
    connection.execute(
        """
        CREATE TABLE history (
            id        INTEGER PRIMARY KEY,
            at        TEXT NOT NULL DEFAULT '',
            ticket    TEXT NOT NULL DEFAULT '',
            status    TEXT NOT NULL DEFAULT '',
            kind      TEXT NOT NULL DEFAULT '',
            project   TEXT NOT NULL DEFAULT '',
            seconds   REAL,
            cost_usd  REAL,
            entry     TEXT NOT NULL
        )
        """
    )
    connection.execute("CREATE INDEX history_by_at ON history (at)")


def _claims(connection: sqlite3.Connection) -> None:
    """The column each ticket in flight was taken from."""
    connection.execute("CREATE TABLE claims (ticket TEXT PRIMARY KEY, status TEXT NOT NULL)")


def _rebases(connection: sqlite3.Connection) -> None:
    """How many times a validated ticket has been replayed."""
    connection.execute("CREATE TABLE rebases (ticket TEXT PRIMARY KEY, count INTEGER NOT NULL)")


def _conversations(connection: sqlite3.Connection) -> None:
    """The pages spoken on, the threads, and where the scan is.

    `conversation_scan` has one row, always the same: the cursor of the
    rotation and the moment of the last scan.
    """
    connection.execute(
        "CREATE TABLE conversation_pages (page TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )
    connection.execute(
        """
        CREATE TABLE conversation_threads (
            discussion  TEXT PRIMARY KEY,
            session     TEXT NOT NULL DEFAULT '',
            answered    TEXT NOT NULL DEFAULT '',
            at          TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE conversation_scan (
            id      INTEGER PRIMARY KEY CHECK (id = 1),
            cursor  INTEGER NOT NULL DEFAULT 0,
            at      REAL NOT NULL DEFAULT 0
        )
        """
    )


def _waits(connection: sqlite3.Connection) -> None:
    """The two credit waits, one row each while it lasts."""
    connection.execute(
        """
        CREATE TABLE waits (
            what   TEXT PRIMARY KEY,
            until  REAL NOT NULL,
            since  REAL NOT NULL DEFAULT 0
        )
        """
    )


def _sync(connection: sqlite3.Connection) -> None:
    """What the two boards last agreed on, and the journal."""
    connection.execute(
        """
        CREATE TABLE sync_stamps (
            page      TEXT PRIMARY KEY,
            notion    TEXT NOT NULL DEFAULT '',
            markdown  TEXT NOT NULL DEFAULT '',
            printed   TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE sync_journal (
            id          INTEGER PRIMARY KEY,
            at          TEXT NOT NULL DEFAULT '',
            what        TEXT NOT NULL DEFAULT '',
            collection  TEXT NOT NULL DEFAULT '',
            page        TEXT NOT NULL DEFAULT '',
            title       TEXT NOT NULL DEFAULT '',
            detail      TEXT NOT NULL DEFAULT ''
        )
        """
    )


def _images(connection: sqlite3.Connection) -> None:
    """What was agreed on each project picture, by page and slot.

    An entry is kept as the JSON it was: its shape is `images.py`'s business
    (agreed, pending, conflict, the copy on disk), and nothing asks it questions.
    """
    connection.execute("CREATE TABLE images (key TEXT PRIMARY KEY, entry TEXT NOT NULL)")


def _steps_name_their_tool(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE steps ADD COLUMN tool TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE steps ADD COLUMN cost_usd REAL")


def _runs_say_their_model(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE runs ADD COLUMN model TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE runs ADD COLUMN chosen INTEGER NOT NULL DEFAULT 0")
    connection.execute("ALTER TABLE runs ADD COLUMN escalated INTEGER NOT NULL DEFAULT 0")


def _runs_say_the_model_they_ran(connection: sqlite3.Connection) -> None:
    # What the session announced of itself, as opposed to `model`, what it was asked to run on.
    connection.execute("ALTER TABLE runs ADD COLUMN reported TEXT NOT NULL DEFAULT ''")


def _ideas(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE idea_batches (
            id          INTEGER PRIMARY KEY,
            scope       TEXT NOT NULL,
            project     TEXT NOT NULL DEFAULT '',
            model       TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL,
            count       INTEGER NOT NULL DEFAULT 0,
            cost_usd    REAL,
            error       TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE ideas (
            id           INTEGER PRIMARY KEY,
            batch        INTEGER REFERENCES idea_batches (id) ON DELETE SET NULL,
            scope        TEXT NOT NULL,
            project      TEXT NOT NULL DEFAULT '',
            kind         TEXT NOT NULL,
            title        TEXT NOT NULL,
            description  TEXT NOT NULL DEFAULT '',
            detail       TEXT NOT NULL DEFAULT '{}',
            status       TEXT NOT NULL DEFAULT 'proposed',
            ticket       TEXT NOT NULL DEFAULT '',
            created      TEXT NOT NULL DEFAULT '',
            cost_usd     REAL,
            created_at   TEXT NOT NULL,
            decided_at   TEXT
        )
        """
    )
    connection.execute("CREATE INDEX ideas_by_scope ON ideas (scope, project, status)")
    connection.execute("CREATE INDEX ideas_by_decision ON ideas (decided_at)")


def _idea_passes(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE idea_plan (
            signature  TEXT NOT NULL,
            next_at    TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE idea_passes (
            id        INTEGER PRIMARY KEY,
            at        TEXT NOT NULL,
            found     INTEGER NOT NULL DEFAULT 0,
            cost_usd  REAL NOT NULL DEFAULT 0,
            projects  INTEGER NOT NULL DEFAULT 0,
            skipped   TEXT NOT NULL DEFAULT '{}',
            error     TEXT NOT NULL DEFAULT ''
        )
        """
    )


def _mcp(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE mcp_clients (
            id             TEXT PRIMARY KEY,
            name           TEXT NOT NULL DEFAULT '',
            redirect_uris  TEXT NOT NULL DEFAULT '[]',
            secret         TEXT NOT NULL DEFAULT '',
            created_at     TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE mcp_tokens (
            id          INTEGER PRIMARY KEY,
            hash        TEXT NOT NULL UNIQUE,
            kind        TEXT NOT NULL,
            client      TEXT NOT NULL REFERENCES mcp_clients (id) ON DELETE CASCADE,
            scope       TEXT NOT NULL DEFAULT '',
            detail      TEXT NOT NULL DEFAULT '{}',
            created_at  TEXT NOT NULL,
            expires_at  TEXT,
            revoked_at  TEXT
        )
        """
    )
    connection.execute("CREATE INDEX mcp_tokens_by_client ON mcp_tokens (client, kind)")
    connection.execute(
        """
        CREATE TABLE mcp_calls (
            id         INTEGER PRIMARY KEY,
            at         TEXT NOT NULL,
            client     TEXT NOT NULL DEFAULT '',
            name       TEXT NOT NULL DEFAULT '',
            tool       TEXT NOT NULL,
            arguments  TEXT NOT NULL DEFAULT '{}',
            outcome    TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX mcp_calls_by_time ON mcp_calls (at)")


def _ideas_say_who_wrote_them(connection: sqlite3.Connection) -> None:
    for column in (
        "origin TEXT NOT NULL DEFAULT 'ponos'",
        "author TEXT NOT NULL DEFAULT ''",
        "author_avatar TEXT NOT NULL DEFAULT ''",
        "edited_by TEXT NOT NULL DEFAULT ''",
        "edited_by_avatar TEXT NOT NULL DEFAULT ''",
        "edited_at TEXT",
        "changed_at TEXT",
    ):
        connection.execute(f"ALTER TABLE ideas ADD COLUMN {column}")
    connection.execute("UPDATE ideas SET status = 'ticket' WHERE status = 'kept'")
    connection.execute("UPDATE ideas SET changed_at = COALESCE(decided_at, created_at)")


def _held(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE held (
            ticket  TEXT PRIMARY KEY,
            reason  TEXT NOT NULL,
            detail  TEXT NOT NULL DEFAULT ''
        )
        """
    )


def _project_settings(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE project_settings (
            project   TEXT PRIMARY KEY,
            name      TEXT NOT NULL DEFAULT '',
            settings  TEXT NOT NULL DEFAULT '{}'
        )
        """
    )


def _red_bases(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE base_waits (
            ticket  TEXT PRIMARY KEY,
            base    TEXT NOT NULL,
            url     TEXT NOT NULL,
            names   TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE base_repairs (
            repository  TEXT NOT NULL,
            base        TEXT NOT NULL,
            ticket      TEXT NOT NULL,
            PRIMARY KEY (repository, base)
        )
        """
    )


def _stops_have_a_cause(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE history ADD COLUMN code TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE runs ADD COLUMN code TEXT NOT NULL DEFAULT ''")


def _write_ups(connection: sqlite3.Connection) -> None:
    connection.execute(
        "CREATE TABLE write_ups (ticket TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )


def _mends(connection: sqlite3.Connection) -> None:
    connection.execute(
        "CREATE TABLE mends (ticket TEXT NOT NULL, head TEXT NOT NULL, "
        "at TEXT NOT NULL DEFAULT '', PRIMARY KEY (ticket, head))"
    )


def _reviewed_heads(connection: sqlite3.Connection) -> None:
    connection.execute(
        "CREATE TABLE reviewed_heads (ticket TEXT PRIMARY KEY, head TEXT NOT NULL, "
        "at TEXT NOT NULL DEFAULT '')"
    )


def _browser_holds(connection: sqlite3.Connection) -> None:
    """Who holds each browser profile — see profiles.py.

    A row is a profile taken: by a ticket's session (`ticket`), or by a person
    (`who`). In the database rather than in the daemon's memory, because the
    console is another process, and a person opening a profile there must see,
    and be seen by, the sessions the daemon starts.
    """
    connection.execute(
        "CREATE TABLE browser_holds (profile TEXT PRIMARY KEY, holder TEXT NOT NULL, "
        "ticket TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '', since TEXT NOT NULL)"
    )


def _machine_openings(connection: sqlite3.Connection) -> None:
    """Who opened the Machine page's desktop or shell, when, and from where — see machine.py.

    Kept with the board rather than in the console's log: the log turns over,
    and this is what somebody reads back after the fact, on the page itself.
    """
    connection.execute(
        "CREATE TABLE machine_openings (id INTEGER PRIMARY KEY AUTOINCREMENT, "
        "at TEXT NOT NULL, who TEXT NOT NULL, door TEXT NOT NULL, "
        "address TEXT NOT NULL DEFAULT '', profile TEXT NOT NULL DEFAULT '')"
    )


def _ideas_have_a_category(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE ideas ADD COLUMN category TEXT NOT NULL DEFAULT ''")


def _ideas_have_a_score(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE ideas ADD COLUMN score INTEGER")


def _notifications(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL,
            ticket TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            at TEXT NOT NULL,
            read_at TEXT NOT NULL DEFAULT ''
        )
        """
    )


def _ci(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE ci (
            ticket  TEXT PRIMARY KEY,
            url     TEXT NOT NULL,
            head    TEXT NOT NULL DEFAULT '',
            state   TEXT NOT NULL DEFAULT '',
            checks  TEXT NOT NULL DEFAULT '[]',
            since   REAL NOT NULL DEFAULT 0,
            asked   REAL NOT NULL DEFAULT 0
        )
        """
    )


def _reworks(connection: sqlite3.Connection) -> None:
    # How many times a ticket in review was put back in ready for its red CI or
    # its conflict (ci.py), and whether its card has already said that the base
    # branch is red. One row a ticket, gone when the counter goes back to zero.
    connection.execute(
        """
        CREATE TABLE reworks (
            ticket    TEXT PRIMARY KEY,
            count     INTEGER NOT NULL DEFAULT 0,
            base_said INTEGER NOT NULL DEFAULT 0
        )
        """
    )


def _pr_reviews(connection: sqlite3.Connection) -> None:
    # What the runner has read of the GitHub reviews of a ticket's pull request
    # (reviews.py): the last review and the last line comment it saw, when it
    # last asked, and the threads it owes an answer to once the session pushed.
    connection.execute(
        """
        CREATE TABLE pr_reviews (
            ticket     TEXT PRIMARY KEY,
            url        TEXT NOT NULL,
            review_id  INTEGER NOT NULL DEFAULT 0,
            comment_id INTEGER NOT NULL DEFAULT 0,
            asked      REAL NOT NULL DEFAULT 0,
            pending    TEXT NOT NULL DEFAULT '[]',
            brief      TEXT NOT NULL DEFAULT ''
        )
        """
    )


def _pages_in_two_parts(connection: sqlite3.Connection) -> None:
    # What each session wrote in its ticket's part « What was done », kept
    # with its run so that the part can be written again from here whatever
    # holds the ticket — and the tickets whose page was put into that shape
    # once, so that it is not read again for it (ticket_page.py, board.py).
    connection.execute("ALTER TABLE runs ADD COLUMN report TEXT NOT NULL DEFAULT ''")
    connection.execute(
        "CREATE TABLE page_formats (ticket TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )


def _tickets(connection: sqlite3.Connection) -> None:
    # The ticket itself — see tickets.py. Its id is the one the board gave it
    # (dashes removed) while a board still exists, so every table that names a
    # ticket by that id keeps pointing at it. `mission` and `report` are the
    # two parts of the page; the other columns are the properties of the board.
    # `kind` is the ticket's type (`type` is a keyword in too many places).
    connection.execute(
        """
        CREATE TABLE tickets (
            id            TEXT PRIMARY KEY,
            title         TEXT NOT NULL DEFAULT '',
            project       TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'draft',
            priority      INTEGER NOT NULL DEFAULT 50,
            kind          TEXT NOT NULL DEFAULT '',
            subtype       TEXT NOT NULL DEFAULT '',
            mission       TEXT NOT NULL DEFAULT '',
            report        TEXT NOT NULL DEFAULT '',
            pull_request  TEXT NOT NULL DEFAULT '',
            session       TEXT NOT NULL DEFAULT '',
            agent         TEXT NOT NULL DEFAULT '',
            model         TEXT NOT NULL DEFAULT '',
            progress      TEXT NOT NULL DEFAULT '',
            block         TEXT NOT NULL DEFAULT '',
            ci            TEXT NOT NULL DEFAULT '',
            on_change     TEXT NOT NULL DEFAULT '',
            cost          REAL NOT NULL DEFAULT 0,
            duration      REAL NOT NULL DEFAULT 0,
            due           TEXT NOT NULL DEFAULT '',
            scheduled     TEXT NOT NULL DEFAULT '',
            waiting       INTEGER NOT NULL DEFAULT 0,
            plan_first    INTEGER NOT NULL DEFAULT 0,
            notion        TEXT NOT NULL DEFAULT '',
            created_at    TEXT NOT NULL,
            edited_at     TEXT NOT NULL
        )
        """
    )
    connection.execute("CREATE INDEX tickets_by_status ON tickets (status, priority)")
    connection.execute("CREATE INDEX tickets_by_project ON tickets (project, status)")
    # The tickets a ticket comes after: a relation, so one row a pair.
    connection.execute(
        """
        CREATE TABLE ticket_after (
            ticket  TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
            after   TEXT NOT NULL,
            PRIMARY KEY (ticket, after)
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE ticket_comments (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket      TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
            discussion  TEXT NOT NULL DEFAULT '',
            author      TEXT NOT NULL DEFAULT '',
            text        TEXT NOT NULL,
            at          TEXT NOT NULL
        )
        """
    )
    connection.execute("CREATE INDEX ticket_comments_by_ticket ON ticket_comments (ticket, id)")
    # What the mirror has still to tell Notion, in the order it happened: a
    # change is a row until Notion has taken it, and an unreachable Notion
    # leaves the rows where they are.
    connection.execute(
        """
        CREATE TABLE mirror_queue (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket    TEXT NOT NULL,
            what      TEXT NOT NULL,
            payload   TEXT NOT NULL DEFAULT '{}',
            at        TEXT NOT NULL,
            tries     INTEGER NOT NULL DEFAULT 0,
            error     TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX mirror_queue_by_ticket ON mirror_queue (ticket, id)")


def _tickets_have_a_validation(connection: sqlite3.Connection) -> None:
    # « Force validated » ticket par ticket — see project_settings.py. Empty: the
    # ticket inherits the project's or the file's; "forced" or "free" decides
    # for itself, whatever they say. Ledger-only, like `attempts`.
    connection.execute("ALTER TABLE tickets ADD COLUMN validation TEXT NOT NULL DEFAULT ''")


def _runs_branch_off(connection: sqlite3.Connection) -> None:
    # « Relancer depuis ici » — see forks.py. A step says which message of its
    # session it ended on (`anchor`, the CLI's own uuid; empty for a step a
    # subagent took, or one written before), which is what a new session is
    # cut at. A run started that way names the run and the step it branched
    # from; `forks` holds the one a ticket is waiting to start, until it does.
    connection.execute("ALTER TABLE steps ADD COLUMN anchor TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE runs ADD COLUMN parent INTEGER")
    connection.execute("ALTER TABLE runs ADD COLUMN parent_position INTEGER")
    connection.execute(
        """
        CREATE TABLE forks (
            ticket    TEXT PRIMARY KEY,
            run       INTEGER NOT NULL,
            position  INTEGER NOT NULL,
            session   TEXT NOT NULL,
            anchor    TEXT NOT NULL,
            message   TEXT NOT NULL DEFAULT '',
            at        TEXT NOT NULL
        )
        """
    )


def _tickets_have_attempts(connection: sqlite3.Connection) -> None:
    # « Tentatives » — see attempts.py. `attempts` is how many tries the author
    # asked for (1 or 2); `twin` is the other ticket of a pair, whichever of the
    # two it is held on, empty for a ticket tried once. Neither goes to the board.
    connection.execute("ALTER TABLE tickets ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1")
    connection.execute("ALTER TABLE tickets ADD COLUMN twin TEXT NOT NULL DEFAULT ''")


def _tickets_have_a_role_and_a_goal(connection: sqlite3.Connection) -> None:
    # The two relations of the board `tickets` left out: the craft that works
    # the ticket (Master Agents) and the goal it serves (Master Objectifs). Each
    # holds one page id, bare, as `project` does — see tickets.py.
    connection.execute("ALTER TABLE tickets ADD COLUMN role TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE tickets ADD COLUMN goal TEXT NOT NULL DEFAULT ''")


def _kind_switches(connection: sqlite3.Connection) -> None:
    # The tickets a session ran as a text or an action said were code, and the
    # runner made code and put back in ready (execution.py): once a ticket.
    connection.execute(
        "CREATE TABLE kind_switches (ticket TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )


def _network_retries(connection: sqlite3.Connection) -> None:
    # The tickets a cut network or API put back in line, and how many times:
    # the count that stops a ticket looping on an outage (reports.py).
    connection.execute(
        "CREATE TABLE network_retries (ticket TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0)"
    )


def _schedules_to_review(connection: sqlite3.Connection) -> None:
    # The schedules an MCP client wrote and nobody has turned on yet: the
    # console marks them "to review" until the first activation.
    connection.execute(
        "CREATE TABLE schedules_to_review (schedule TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )


def _chats(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE chats (
            id        TEXT PRIMARY KEY,
            title     TEXT NOT NULL DEFAULT '',
            model     TEXT NOT NULL DEFAULT '',
            project   TEXT NOT NULL DEFAULT '',
            claude    TEXT NOT NULL DEFAULT '',
            turns     INTEGER NOT NULL DEFAULT 0,
            folder    TEXT NOT NULL DEFAULT '',
            created   TEXT NOT NULL DEFAULT '',
            updated   TEXT NOT NULL DEFAULT '',
            messages  TEXT NOT NULL DEFAULT '[]'
        )
        """
    )
    connection.execute("CREATE INDEX chats_updated ON chats (updated)")


def _transitions(connection: sqlite3.Connection) -> None:
    # `watched`: the last status seen on each ticket that carries a prompt, and
    # how many generations of executions it is from a ticket a person made.
    # `transitions`: one row per change of status met, written in the same
    # transaction that moves `watched` forward — which is the whole of the
    # idempotence: a change is either on both sides or on neither.
    connection.execute(
        """
        CREATE TABLE watched (
            ticket  TEXT PRIMARY KEY,
            status  TEXT NOT NULL DEFAULT '',
            depth   INTEGER NOT NULL DEFAULT 0,
            at      TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE transitions (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket      TEXT NOT NULL,
            title       TEXT NOT NULL DEFAULT '',
            project     TEXT NOT NULL DEFAULT '',
            old         TEXT NOT NULL DEFAULT '',
            new         TEXT NOT NULL DEFAULT '',
            depth       INTEGER NOT NULL DEFAULT 0,
            state       TEXT NOT NULL DEFAULT 'pending',
            seen_at     TEXT NOT NULL DEFAULT '',
            started_at  TEXT NOT NULL DEFAULT '',
            ended_at    TEXT NOT NULL DEFAULT '',
            cost_usd    REAL,
            seconds     REAL,
            session     TEXT NOT NULL DEFAULT '',
            result      TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX transitions_by_ticket ON transitions (ticket, id)")


def _spending(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE spending (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            at        TEXT NOT NULL,
            ticket    TEXT NOT NULL DEFAULT '',
            cost_usd  REAL NOT NULL
        )
        """
    )
    connection.execute("CREATE INDEX spending_by_at ON spending (at)")
    connection.execute(
        "INSERT INTO spending (at, ticket, cost_usd)"
        " SELECT at, ticket, cost_usd FROM history WHERE cost_usd > 0"
    )


def _digests(connection: sqlite3.Connection) -> None:
    # One row per period a digest was claimed for, named by the moment it ends:
    # the row is written before the message goes, which is what makes it go once
    # whatever number of passes meet the same period.
    connection.execute(
        "CREATE TABLE digests (period TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
    )


def _stamps_print_the_file(connection: sqlite3.Connection) -> None:
    connection.execute("ALTER TABLE sync_stamps ADD COLUMN content TEXT NOT NULL DEFAULT ''")


def _occurrences(connection: sqlite3.Connection) -> None:
    # One row per occurrence of a schedule the runner met: the ticket it made,
    # or why it made none. The schedule's own page keeps only the last ticket;
    # this is how the console says which ones came before it.
    connection.execute(
        """
        CREATE TABLE occurrences (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            schedule  TEXT NOT NULL,
            at        TEXT NOT NULL,
            outcome   TEXT NOT NULL,
            ticket    TEXT NOT NULL DEFAULT '',
            title     TEXT NOT NULL DEFAULT '',
            reason    TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX occurrences_by_schedule ON occurrences (schedule, id)")


def _phases(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE phases (
            ticket  TEXT PRIMARY KEY,
            phase   TEXT NOT NULL,
            detail  TEXT NOT NULL DEFAULT '',
            since   TEXT NOT NULL
        )
        """
    )


def _indexes_for_what_is_asked(connection: sqlite3.Connection) -> None:
    # What the queries really filter on, as EXPLAIN QUERY PLAN read them: no
    # query of ideas names its scope, so `ideas_by_scope` was never used; the
    # causes a card falls back on are a few rows out of the whole history; and
    # the bell asks whether a ticket already rings for a kind on every ring.
    connection.execute("CREATE INDEX ideas_by_project ON ideas (project, status)")
    connection.execute("CREATE INDEX ideas_by_batch ON ideas (batch)")
    connection.execute("CREATE INDEX history_causes ON history (ticket, id) WHERE code != ''")
    connection.execute(
        "CREATE INDEX notifications_by_ticket ON notifications (ticket, kind, read_at)"
    )


def _sync_conflicts_by_page(connection: sqlite3.Connection) -> None:
    # The board asks the journal for the last conflict on each card, however
    # far back it was written: without this, every reading of the board walks
    # every line the console and the passes ever wrote.
    connection.execute(
        "CREATE INDEX sync_journal_conflicts ON sync_journal (what, collection, page)"
    )


def _billing_holds(connection: sqlite3.Connection) -> None:
    # A GitHub account whose Actions billing refused to start a job, said once;
    # and the validated tickets that wait on it, each with when it began to.
    connection.execute(
        """
        CREATE TABLE billing_holds (
            account  TEXT PRIMARY KEY,
            name     TEXT NOT NULL,
            reason   TEXT NOT NULL DEFAULT '',
            since    TEXT NOT NULL,
            probed   REAL NOT NULL DEFAULT 0
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE billing_waits (
            ticket   TEXT PRIMARY KEY,
            account  TEXT NOT NULL,
            at       REAL NOT NULL DEFAULT 0
        )
        """
    )


def _runs_say_their_subtype(connection: sqlite3.Connection) -> None:
    # A code ticket's sub-type, beside its type: what an estimate compares a
    # new ticket with first — see estimates.py.
    connection.execute("ALTER TABLE runs ADD COLUMN subtype TEXT NOT NULL DEFAULT ''")


def _accounts(connection: sqlite3.Connection) -> None:
    # The people a console is shared with, the invitations not yet taken, and
    # what each of them did to a ticket from it — see web/accounts.py.
    connection.execute(
        """
        CREATE TABLE accounts (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            email    TEXT NOT NULL UNIQUE,
            name     TEXT NOT NULL,
            digest   TEXT NOT NULL,
            role     TEXT NOT NULL,
            created  TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE invitations (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            digest   TEXT NOT NULL UNIQUE,
            role     TEXT NOT NULL,
            made_by  TEXT NOT NULL DEFAULT '',
            created  TEXT NOT NULL,
            expires  TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE audit (
            id      INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket  TEXT NOT NULL,
            at      TEXT NOT NULL,
            who     TEXT NOT NULL DEFAULT '',
            email   TEXT NOT NULL DEFAULT '',
            action  TEXT NOT NULL,
            detail  TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX audit_by_ticket ON audit (ticket, id)")


def _push_subscriptions(connection: sqlite3.Connection) -> None:
    # The phones and browsers that asked for the bell as a push — see push.py.
    # The endpoint is the subscription: a browser that subscribes again is the
    # same row, and one the push service no longer knows is deleted.
    connection.execute(
        """
        CREATE TABLE push_subscriptions (
            endpoint  TEXT PRIMARY KEY,
            p256dh    TEXT NOT NULL,
            auth      TEXT NOT NULL,
            label     TEXT NOT NULL DEFAULT '',
            who       TEXT NOT NULL DEFAULT '',
            created   TEXT NOT NULL
        )
        """
    )


def _hooks(connection: sqlite3.Connection) -> None:
    # Les déclencheurs entrants (triggers.py). `digest` : le SHA-256 de la clé
    # de l'adresse, jamais la clé. `revoked_at` NULL tant que la clé répond.
    # `hook_events` : un événement reçu, inscrit avant son ticket — la clé
    # primaire est ce qui fait qu'un même événement n'en crée qu'un.
    connection.execute(
        """
        CREATE TABLE hooks (
            id          TEXT PRIMARY KEY,
            digest      TEXT NOT NULL UNIQUE,
            name        TEXT NOT NULL,
            preset      TEXT NOT NULL DEFAULT 'generic',
            project     TEXT NOT NULL DEFAULT '',
            kind        TEXT NOT NULL DEFAULT '',
            subtype     TEXT NOT NULL DEFAULT '',
            priority    INTEGER NOT NULL DEFAULT 50,
            status      TEXT NOT NULL DEFAULT 'draft',
            title       TEXT NOT NULL DEFAULT '',
            brief       TEXT NOT NULL DEFAULT '',
            event       TEXT NOT NULL DEFAULT '',
            per_hour    INTEGER NOT NULL DEFAULT 10,
            created_at  TEXT NOT NULL,
            revoked_at  TEXT
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE hook_events (
            hook    TEXT NOT NULL REFERENCES hooks (id) ON DELETE CASCADE,
            event   TEXT NOT NULL,
            at      TEXT NOT NULL,
            ticket  TEXT NOT NULL DEFAULT '',
            PRIMARY KEY (hook, event)
        )
        """
    )
    connection.execute("CREATE INDEX hook_events_by_time ON hook_events (hook, at)")


def _board_pages(connection: sqlite3.Connection) -> None:
    # Les pages qui ne sont pas des tickets, quand il n'y a pas de Notion
    # (pages.py) : projets, agents, objectifs, récurrences, et le contexte
    # permanent. `properties` est un objet JSON à plat, sous les noms du board.
    connection.execute(
        """
        CREATE TABLE board_pages (
            id          TEXT PRIMARY KEY,
            collection  TEXT NOT NULL,
            title       TEXT NOT NULL DEFAULT '',
            properties  TEXT NOT NULL DEFAULT '{}',
            body        TEXT NOT NULL DEFAULT '',
            created     TEXT NOT NULL,
            edited      TEXT NOT NULL,
            cover       TEXT NOT NULL DEFAULT '',
            icon        TEXT NOT NULL DEFAULT '',
            trashed     INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    connection.execute(
        "CREATE INDEX board_pages_by_collection ON board_pages (collection, created)"
    )
    connection.execute(
        """
        CREATE TABLE board_comments (
            id          TEXT PRIMARY KEY,
            page        TEXT NOT NULL,
            at          TEXT NOT NULL,
            author      TEXT NOT NULL DEFAULT '',
            discussion  TEXT NOT NULL DEFAULT '',
            body        TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX board_comments_by_page ON board_comments (page)")


def _markdown_board_is_gone(connection: sqlite3.Connection) -> None:
    # Le board Markdown et sa synchronisation avec Notion ont disparu : les
    # empreintes de ce que les deux côtés avaient convenu n'ont plus de lecteur.
    # Le journal (`sync_journal`) reste, la console y écrit encore ses refus.
    connection.execute("DROP TABLE IF EXISTS sync_stamps")


def _detached_sessions(connection: sqlite3.Connection) -> None:
    # Les sessions en cours, détachées du démon qui les a lancées : de quoi les
    # réadopter après un redémarrage ou une mise à jour (adoption.py). Et ce que
    # l'ordonnanceur dit de ses places, une ligne, réécrite à chaque tour.
    connection.execute(
        """
        CREATE TABLE sessions (
            session  TEXT PRIMARY KEY,
            ticket   TEXT NOT NULL DEFAULT '',
            handle   TEXT NOT NULL,
            job      TEXT NOT NULL DEFAULT '',
            started  TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE places (
            id        INTEGER PRIMARY KEY CHECK (id = 1),
            snapshot  TEXT NOT NULL DEFAULT '{}',
            at        TEXT NOT NULL
        )
        """
    )


def _memories(connection: sqlite3.Connection) -> None:
    # Ce que Ponos retient d'une session à l'autre (memory.py). `scope` est vide
    # pour un souvenir global, sinon la clé du projet ; `mark` l'empreinte du
    # fait, pour qu'un souvenir refusé ne revienne pas et qu'un doublon ne se
    # pose pas deux fois. `options` : les réglages de la mémoire, une ligne chacun.
    connection.execute(
        """
        CREATE TABLE memories (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            text        TEXT NOT NULL,
            kind        TEXT NOT NULL DEFAULT 'preference',
            scope       TEXT NOT NULL DEFAULT '',
            source      TEXT NOT NULL DEFAULT 'manual',
            source_ref  TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'accepted',
            mark        TEXT NOT NULL,
            created     TEXT NOT NULL,
            updated     TEXT NOT NULL,
            UNIQUE (scope, mark)
        )
        """
    )
    connection.execute("CREATE INDEX memories_by_scope ON memories (scope, status)")
    connection.execute(
        "CREATE TABLE memory_options (name TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')"
    )


def _library(connection: sqlite3.Connection) -> None:
    # Les fichiers de référence que les sessions peuvent lire (library.py). Le
    # fichier lui-même vit dans le dossier `library/` de l'état, sous `stored` ;
    # `tags` et `projects` sont des listes JSON (`projects` vide : tous les projets).
    connection.execute(
        """
        CREATE TABLE library_files (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            tags        TEXT NOT NULL DEFAULT '[]',
            projects    TEXT NOT NULL DEFAULT '[]',
            stored      TEXT NOT NULL,
            size        INTEGER NOT NULL DEFAULT 0,
            created     TEXT NOT NULL,
            updated     TEXT NOT NULL
        )
        """
    )


def _notion_is_gone(connection: sqlite3.Connection) -> None:
    # Ponos ne parle plus à Notion : la file du miroir, les pages déjà mises en
    # deux parties et l'adresse de la page Notion de chaque ticket n'ont plus de
    # lecteur. Un ticket « après » un autre nommé par cette adresse le nomme
    # désormais par son id. Les deux fichiers que le client gardait à côté de la
    # base, et la marque de l'importation, partent avec.
    connection.execute("DROP TABLE IF EXISTS mirror_queue")
    connection.execute("DROP TABLE IF EXISTS page_formats")
    # Le relevé des commentaires page par page, à son rythme, n'existait que
    # pour ménager l'API : les commentaires sont dans ce fichier. Reste de lui la
    # session qui parle dans un fil, posée sur la dernière réponse de ce fil.
    connection.execute("ALTER TABLE ticket_comments ADD COLUMN session TEXT NOT NULL DEFAULT ''")
    connection.execute(
        "UPDATE ticket_comments SET session = (SELECT session FROM conversation_threads "
        "WHERE conversation_threads.discussion = ticket_comments.discussion) "
        "WHERE discussion != '' AND id IN "
        "(SELECT MAX(id) FROM ticket_comments GROUP BY ticket, discussion) "
        "AND EXISTS (SELECT 1 FROM conversation_threads "
        "WHERE conversation_threads.discussion = ticket_comments.discussion)"
    )
    for table in ("conversation_pages", "conversation_threads", "conversation_scan"):
        connection.execute(f"DROP TABLE IF EXISTS {table}")
    # Ce qui avait été convenu de chaque image avec Notion : relu au prochain tour.
    connection.execute("DELETE FROM images")
    columns = {row[1] for row in connection.execute("PRAGMA table_info(tickets)")}
    if "notion" in columns:
        connection.execute(
            "UPDATE OR IGNORE ticket_after SET after = "
            "(SELECT id FROM tickets WHERE notion = ticket_after.after) "
            "WHERE after IN (SELECT notion FROM tickets WHERE notion != '' AND notion != id)"
        )
        connection.execute(
            "DELETE FROM ticket_after "
            "WHERE after IN (SELECT notion FROM tickets WHERE notion != '' AND notion != id)"
        )
        connection.execute("ALTER TABLE tickets DROP COLUMN notion")
    # Les deux causes de blocage qui nommaient Notion nomment le board.
    for table, column in (("tickets", "block"), ("runs", "code"), ("history", "code")):
        for old, new in (
            ("notion.write-failed", "board.write-failed"),
            ("notion.read-failed", "board.read-failed"),
        ):
            connection.execute(f"UPDATE {table} SET {column} = ? WHERE {column} = ?", (new, old))
    for row in connection.execute("PRAGMA database_list"):
        if row[1] == "main" and row[2]:
            folder = Path(row[2]).parent
            for leftover in ("notion-identity.json", "notion-pages.json", "tickets-adopted"):
                (folder / leftover).unlink(missing_ok=True)


def _skills(connection: sqlite3.Connection) -> None:
    # Les skills Claude Code données aux sessions (skills.py). `scope` est une
    # liste JSON de clés de projets, vide pour toutes les sessions ; le SKILL.md
    # est une ligne de `skill_files` comme les fichiers à côté de lui.
    connection.execute(
        """
        CREATE TABLE skills (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL DEFAULT '',
            enabled     INTEGER NOT NULL DEFAULT 1,
            scope       TEXT NOT NULL DEFAULT '[]',
            created     TEXT NOT NULL,
            updated     TEXT NOT NULL
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE skill_files (
            skill   INTEGER NOT NULL,
            path    TEXT NOT NULL,
            content BLOB NOT NULL,
            PRIMARY KEY (skill, path)
        )
        """
    )


def _tickets_have_a_result(connection: sqlite3.Connection) -> None:
    # Un ticket en trois parties (results.py) : la mission, le résultat — le
    # livrable, versionné dans `ticket_results` — et le journal, ce que
    # `report` tenait. La partie « Ce qui a été fait » de chaque ticket est
    # découpée une fois : ce que la session a rendu, sur un ticket fini, devient
    # sa première version ; le reste, et tout ce qui ne se démêle pas, reste au
    # journal. Une copie du fichier est prise avant (`_back_up`).
    from . import results

    connection.execute("ALTER TABLE tickets RENAME COLUMN report TO journal")
    connection.execute("ALTER TABLE tickets ADD COLUMN result TEXT NOT NULL DEFAULT ''")
    connection.execute(
        """
        CREATE TABLE ticket_results (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket   TEXT NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
            version  INTEGER NOT NULL,
            text     TEXT NOT NULL,
            source   TEXT NOT NULL DEFAULT 'session',
            author   TEXT NOT NULL DEFAULT '',
            note     TEXT NOT NULL DEFAULT '',
            at       TEXT NOT NULL,
            UNIQUE (ticket, version)
        )
        """
    )
    rows = connection.execute(
        "SELECT id, journal, edited_at FROM tickets WHERE journal != ''"
    ).fetchall()
    for ticket, done, edited in rows:
        result, journal = results.legacy(done)
        if not result:
            continue
        connection.execute(
            "UPDATE tickets SET result = ?, journal = ? WHERE id = ?", (result, journal, ticket)
        )
        connection.execute(
            "INSERT INTO ticket_results (ticket, version, text, source, at) "
            "VALUES (?, 1, ?, 'migration', ?)",
            (ticket, result, edited),
        )


def _projectless(connection: sqlite3.Connection) -> None:
    # « Sans projet » (projectless.py) : la page du projet des tickets qui n'en
    # ont pas, où vont tous ceux qui n'en avaient pas ; et le nom d'un projet
    # écrit à la place de son id — par l'API de la console — remplacé par l'id.
    from . import projectless

    projectless.migrate(connection)


def _one_ticket_per_due_moment(connection: sqlite3.Connection) -> None:
    # Une occurrence d'une récurrence, une seule fois : la clé (récurrence,
    # échéance) est ce qui l'interdit, quel que soit le nombre de passes —
    # démon, `ponos run`, console — qui lisent la même échéance en retard au
    # même moment. Le premier qui l'écrit la prend ; les autres la laissent.
    connection.execute(
        """
        CREATE TABLE schedule_slots (
            schedule  TEXT NOT NULL,
            due       TEXT NOT NULL,
            at        TEXT NOT NULL,
            PRIMARY KEY (schedule, due)
        )
        """
    )


def _tickets_have_a_public_id(connection: sqlite3.Connection) -> None:
    # `PON-142` : le préfixe de chaque projet, le compteur de chaque préfixe
    # (jamais réutilisé, même quand un ticket change de projet), et les tickets
    # existants numérotés projet par projet dans l'ordre de leur création —
    # voir public_ids.py.
    from . import public_ids

    connection.execute(
        "CREATE TABLE ticket_prefixes (project TEXT PRIMARY KEY, prefix TEXT NOT NULL UNIQUE)"
    )
    connection.execute(
        "CREATE TABLE ticket_counters (prefix TEXT PRIMARY KEY, last INTEGER NOT NULL DEFAULT 0)"
    )
    connection.execute("ALTER TABLE tickets ADD COLUMN prefix TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE tickets ADD COLUMN number INTEGER NOT NULL DEFAULT 0")
    public_ids.backfill(connection)
    connection.execute(
        "CREATE UNIQUE INDEX tickets_by_public_id ON tickets (prefix, number) WHERE number > 0"
    )


def _projects_can_be_shelved(connection: sqlite3.Connection) -> None:
    # « Archivé » dans la console : une case `Shelved` sur la page d'un projet
    # (projects.SHELVED), autre chose que la corbeille. Tous les projets
    # existants la reçoivent décochée — rien n'est rangé par la migration.
    connection.execute(
        "UPDATE board_pages SET properties = json_set(properties, '$.Shelved', json('false'))"
        " WHERE collection = 'projects' AND json_valid(properties)"
        " AND json_extract(properties, '$.Shelved') IS NULL"
    )


def _tickets_wait(connection: sqlite3.Connection) -> None:
    # « En attente » : un ticket prêt dont le moment n'est pas venu — une date
    # encore devant lui, ou un ticket « Après » ni terminé ni validé — n'est
    # plus retenu dans Prêt mais posé dans sa propre colonne (config.STATUS),
    # d'où `Board.release` le rend à Prêt le moment venu.
    from datetime import datetime

    from .schedules import scheduled_for

    now = datetime.now().astimezone()
    finished = {"done", "validated"}
    statuses = dict(connection.execute("SELECT id, status FROM tickets"))
    after: dict[str, list[str]] = {}
    for ticket, earlier in connection.execute("SELECT ticket, after FROM ticket_after"):
        after.setdefault(ticket, []).append(earlier)
    for ticket, scheduled in connection.execute(
        "SELECT id, scheduled FROM tickets WHERE status = 'ready'"
    ).fetchall():
        moment = scheduled_for(scheduled) if scheduled else None
        dated = moment is not None and moment > now
        held = any(
            earlier in statuses and statuses[earlier] not in finished
            for earlier in after.get(ticket, [])
        )
        if dated or held:
            connection.execute("UPDATE tickets SET status = 'waiting' WHERE id = ?", (ticket,))


# Appended to, never edited or renamed: a file remembers each of these by name,
# and the version of a file is how many of them it has been through. Statements go through `execute` one at a time — `executescript`
# commits whatever transaction is open before it starts, which would apply half
# a migration under the old version number. What a migration returns, if
# anything, runs once its transaction is committed.
Migration = Callable[[sqlite3.Connection], None]


def _chats_can_be_renamed_by_hand(connection: sqlite3.Connection) -> None:
    # A conversation whose title a person wrote is never retitled by the
    # console's own summary — see web/titling.py.
    connection.execute("ALTER TABLE chats ADD COLUMN renamed INTEGER NOT NULL DEFAULT 0")


def _ticket_moves(connection: sqlite3.Connection) -> None:
    # Le journal des activités de la console (activity.py) : un changement de
    # statut n'était écrit nulle part — la ligne du ticket ne garde que le
    # statut d'aujourd'hui, `transitions` ne suit que les tickets qui portent
    # un « On ». Une ligne par changement, écrite par `tickets.update` dans la
    # transaction même qui le fait ; rien n'est reconstitué pour le passé.
    connection.execute(
        """
        CREATE TABLE ticket_moves (
            id      INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket  TEXT NOT NULL,
            at      TEXT NOT NULL,
            old     TEXT NOT NULL DEFAULT '',
            new     TEXT NOT NULL DEFAULT ''
        )
        """
    )
    connection.execute("CREATE INDEX ticket_moves_by_at ON ticket_moves (at)")


def _replies_are_capped(connection: sqlite3.Connection) -> None:
    # What holds a conversation to `reply_max_per_day` — see replies.py. One row
    # an answer, dropped once out of the window, and one a ticket stopped on it,
    # kept until somebody lifts it: `after` is the last comment there was then,
    # so that only what is written since can lift it. Counted here rather than
    # read off the history, whose lines are about outcomes, not about a limit.
    connection.execute("CREATE TABLE reply_log (ticket TEXT NOT NULL, at TEXT NOT NULL)")
    connection.execute("CREATE INDEX reply_log_by_ticket ON reply_log (ticket, at)")
    connection.execute(
        "CREATE TABLE reply_stops (ticket TEXT PRIMARY KEY, at TEXT NOT NULL,"
        " after INTEGER NOT NULL DEFAULT 0)"
    )


def _tickets_have_an_effort(connection: sqlite3.Connection) -> None:
    # `claude --effort`, on the ticket and on each run of it: "" passes none,
    # as every ticket before this column did. See effort.py.
    connection.execute("ALTER TABLE tickets ADD COLUMN effort TEXT NOT NULL DEFAULT ''")
    connection.execute("ALTER TABLE runs ADD COLUMN effort TEXT NOT NULL DEFAULT ''")


def _workflows(connection: sqlite3.Connection) -> None:
    # See workflows.py: the workflows, their executions on a frozen copy of the
    # graph, and where each node of an execution stands.
    connection.execute(
        "CREATE TABLE workflows (id TEXT PRIMARY KEY, name TEXT NOT NULL,"
        " project TEXT NOT NULL, graph TEXT NOT NULL, created_at TEXT NOT NULL,"
        " edited_at TEXT NOT NULL)"
    )
    connection.execute(
        "CREATE TABLE workflow_runs (id TEXT PRIMARY KEY, workflow TEXT NOT NULL,"
        " name TEXT NOT NULL, project TEXT NOT NULL, graph TEXT NOT NULL,"
        " status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',"
        " detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,"
        " ended_at TEXT NOT NULL DEFAULT '')"
    )
    connection.execute("CREATE INDEX workflow_runs_by_status ON workflow_runs (status)")
    connection.execute(
        "CREATE TABLE workflow_steps (run TEXT NOT NULL, node TEXT NOT NULL,"
        " status TEXT NOT NULL DEFAULT 'pending', ticket TEXT NOT NULL DEFAULT '',"
        " made INTEGER NOT NULL DEFAULT 0, output TEXT NOT NULL DEFAULT '',"
        " reason TEXT NOT NULL DEFAULT '', tries INTEGER NOT NULL DEFAULT 0,"
        " retry_at REAL NOT NULL DEFAULT 0, PRIMARY KEY (run, node))"
    )


def _workflows_are_launched_from_somewhere(connection: sqlite3.Connection) -> None:
    # What launched an execution — a schedule, or a ticket with what it hands
    # the first node — and the execution an occurrence of a schedule made.
    for column in ("schedule", "ticket", "given"):
        connection.execute(
            f"ALTER TABLE workflow_runs ADD COLUMN {column} TEXT NOT NULL DEFAULT ''"
        )
    connection.execute("ALTER TABLE occurrences ADD COLUMN run TEXT NOT NULL DEFAULT ''")


MIGRATIONS: tuple[Migration, ...] = (
    _runs_and_steps,
    _steps_name_their_tool,
    _history,
    _claims,
    _rebases,
    _conversations,
    _waits,
    _sync,
    _images,
    _runs_say_their_model,
    _runs_say_the_model_they_ran,
    _ideas,
    _mcp,
    _ideas_say_who_wrote_them,
    _held,
    _project_settings,
    _red_bases,
    _stops_have_a_cause,
    _write_ups,
    _mends,
    _ideas_have_a_category,
    _notifications,
    _ci,
    _ideas_have_a_score,
    _chats,
    _transitions,
    _idea_passes,
    _spending,
    _stamps_print_the_file,
    _occurrences,
    _phases,
    _indexes_for_what_is_asked,
    _sync_conflicts_by_page,
    _billing_holds,
    _digests,
    _runs_say_their_subtype,
    _reworks,
    _kind_switches,
    _accounts,
    _push_subscriptions,
    _hooks,
    _pr_reviews,
    _pages_in_two_parts,
    _tickets,
    _tickets_have_a_role_and_a_goal,
    _tickets_have_attempts,
    _board_pages,
    _markdown_board_is_gone,
    _detached_sessions,
    _memories,
    _library,
    _notion_is_gone,
    _skills,
    _tickets_have_a_result,
    _schedules_to_review,
    _projectless,
    _one_ticket_per_due_moment,
    _network_retries,
    _tickets_have_a_validation,
    _runs_branch_off,
    _tickets_have_a_public_id,
    _projects_can_be_shelved,
    _tickets_wait,
    _reviewed_heads,
    _browser_holds,
    _machine_openings,
    _ticket_moves,
    _chats_can_be_renamed_by_hand,
    _replies_are_capped,
    _tickets_have_an_effort,
    _workflows,
    _workflows_are_launched_from_somewhere,
)

# Any way a read or a write of the database can fail. A note the runner keeps
# for itself is never a reason to fail a run; those that used to swallow an
# OSError on their JSON file swallow these.
ERRORS = (sqlite3.Error, DatabaseError)


def version(connection: sqlite3.Connection) -> int:
    return int(connection.execute("PRAGMA user_version").fetchone()[0])


def name(migration: Migration) -> str:
    """What a migration is known by in the file: its function's name, without the underscore."""
    return migration.__name__.lstrip("_")


def applied(connection: sqlite3.Connection) -> list[str] | None:
    """The migrations the file says it has been through, in the order it went
    through them — None for a file from before they were named."""
    if not connection.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations'"
    ).fetchone():
        return None
    return [row[0] for row in connection.execute("SELECT name FROM migrations ORDER BY rowid")]


def _refuse_newer(connection: sqlite3.Connection, names: list[str]) -> None:
    """Raise TooNew when the file has been through what this code does not know."""
    found = version(connection)
    if found > len(names):
        raise TooNew(
            f"{path_of(connection)} is at schema version {found}, and this Ponos "
            f"only knows up to {len(names)} — it was written by a newer version. "
            "Update Ponos (ponos update) rather than let an older one write into it"
        )
    done = applied(connection)
    if done is None:
        return
    unknown = [migration for migration in done if migration not in names]
    if unknown:
        raise TooNew(
            f"{path_of(connection)} has been through {', '.join(unknown)}, which this "
            "Ponos does not know — it was written by a newer version, or by another "
            "branch's code. Update Ponos (ponos update) rather than let this one write into it"
        )
    if found > len(done):
        raise TooNew(
            f"{path_of(connection)} is at schema version {found} but names only {len(done)} "
            "of its migrations — the others were applied by a Ponos that does not name "
            "them, a newer version or an older branch's. Update Ponos (ponos update) "
            "rather than let this one guess which they were"
        )


def backups(location: Path) -> list[tuple[int, Path]]:
    """The copies taken of `location` before a migration, newest version first."""
    found = []
    for copy in location.parent.glob(f"{location.name}.v*.bak"):
        number = copy.name[len(location.name) + 2 : -len(".bak")]
        if number.isdigit():
            found.append((int(number), copy))
    return sorted(found, reverse=True)


def _back_up(connection: sqlite3.Connection) -> None:
    """Copy the file as it is to `<name>.v<version>.bak`, and keep the last few.

    Written beside it under another name and then renamed, so that a copy is
    whole or absent, and two processes starting together cannot interleave.
    """
    found, location = version(connection), Path(path_of(connection))
    if not found or not location.is_absolute():
        return
    copy = location.with_name(f"{location.name}.v{found}.bak")
    writing = copy.with_name(f"{copy.name}.{os.getpid()}")
    try:
        os.close(os.open(writing, os.O_CREAT | os.O_RDWR | os.O_TRUNC, 0o600))
        target = sqlite3.connect(writing)
        try:
            connection.backup(target)
        finally:
            target.close()
        os.replace(writing, copy)
    except (OSError, sqlite3.Error) as error:
        writing.unlink(missing_ok=True)
        raise DatabaseError(
            f"cannot copy {location} to {copy} before migrating it: {error}"
        ) from error
    for _, old in backups(location)[BACKUPS_KEPT:]:
        old.unlink(missing_ok=True)


def migrate(connection: sqlite3.Connection, migrations: Sequence[Migration] = MIGRATIONS) -> int:
    """Apply every migration the file has not been through, and return its version.

    Raises TooNew, before writing anything, when the file has been through a
    migration this code does not know. Copies the file first when there is
    one to apply — see `_back_up`.
    """
    names = [name(migration) for migration in migrations]
    _refuse_newer(connection, names)
    done = applied(connection)
    missing = names[version(connection) :] if done is None else set(names) - set(done)
    if missing:
        _back_up(connection)
    if applied(connection) is None:
        connection.execute("BEGIN IMMEDIATE")
        try:
            # Read again under the write lock, as below.
            _refuse_newer(connection, names)
            if applied(connection) is None:
                connection.execute(
                    "CREATE TABLE migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT '')"
                )
                connection.executemany(
                    "INSERT INTO migrations (name) VALUES (?)",
                    [(done,) for done in names[: version(connection)]],
                )
            connection.execute("COMMIT")
        except BaseException:
            connection.execute("ROLLBACK")
            raise
    for migration, called in zip(migrations, names, strict=True):
        if called in (applied(connection) or []):
            continue
        connection.execute("BEGIN IMMEDIATE")
        try:
            # Read again under the write lock: another process may have applied
            # this one while we were waiting for it.
            _refuse_newer(connection, names)
            done = applied(connection) or []
            if called in done:
                connection.execute("COMMIT")
                continue
            migration(connection)
            connection.execute(
                "INSERT INTO migrations (name, at) VALUES (?, ?)",
                (called, time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime())),
            )
            connection.execute(f"PRAGMA user_version = {len(done) + 1}")
            connection.execute("COMMIT")
        except BaseException:
            connection.execute("ROLLBACK")
            raise
    return version(connection)


def disorder(connection: sqlite3.Connection, migrations: Sequence[Migration] = MIGRATIONS) -> str:
    """How the migrations the file went through differ from this code's list — or nothing.

    A file brought up to date has them all, but not always in this order: one
    migrated by a branch whose list was not yet rebased went through them in
    that branch's, and was then given the missing ones. The order alone is no
    harm; whether the tables are the code's is `drift`'s to say.
    """
    names = [name(migration) for migration in migrations]
    done = applied(connection) or []
    missing = [migration for migration in names if migration not in done]
    unknown = [migration for migration in done if migration not in names]
    if missing or unknown:
        said = [f"missing {', '.join(missing)}"] if missing else []
        said += [f"unknown to this code: {', '.join(unknown)}"] if unknown else []
        return "; ".join(said)
    for position, (expected, found) in enumerate(zip(names, done, strict=True), start=1):
        if expected != found:
            return (
                f"applied in another order than this code's — {found} as number {position}, "
                f"where this code has {expected}: migrated by another branch's code"
            )
    return ""


class Drift(NamedTuple):
    """What the file's schema lacks of the code's, and the statements that add it.

    `repair` is empty when a column differs: only what is missing whole can be
    made again without touching a row.
    """

    said: tuple[str, ...] = ()
    repair: tuple[str, ...] = ()


def _columns(connection: sqlite3.Connection, table: str) -> dict[str, tuple[Any, ...]]:
    """Each column's type, NOT NULL, default and rank in the key — not its place in the table."""
    rows = connection.execute("SELECT * FROM pragma_table_info(?)", (table,))
    return {row[1]: tuple(row[2:]) for row in rows}


def _made(connection: sqlite3.Connection, kind: str) -> dict[str, str]:
    """The statement behind each table or index, on one line; SQLite's own have none."""
    rows = connection.execute(
        "SELECT name, sql FROM sqlite_master WHERE type = ? AND sql IS NOT NULL"
        " AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
        (kind,),
    )
    return {row[0]: " ".join(row[1].split()) for row in rows}


def drift(connection: sqlite3.Connection, migrations: Sequence[Migration] = MIGRATIONS) -> Drift:
    """How the file's tables differ from those `migrations` make on an empty file.

    A table or an index the code does not know is left out: nothing reads it.
    """
    said, repair, altered = [], [], False
    expected = sqlite3.connect(":memory:", isolation_level=None)
    try:
        migrate(expected, migrations)
        tables, held = _made(expected, "table"), _made(connection, "table")
        for table, statement in tables.items():
            if table not in held:
                said.append(f"table {table} is missing")
                repair.append(statement)
                continue
            wanted, found = _columns(expected, table), _columns(connection, table)
            differing = [
                f"column {table}.{column} is missing" for column in wanted if column not in found
            ]
            differing += [
                f"column {table}.{column} is not this code's"
                for column, declared in found.items()
                if wanted.get(column) != declared
            ]
            altered = altered or bool(differing)
            said += differing
        indexes, present = _made(expected, "index"), _made(connection, "index")
        for index, statement in indexes.items():
            if index not in present:
                said.append(f"index {index} is missing")
                repair.append(statement)
            elif present[index] != statement:
                altered = True
                said.append(f"index {index} is not this code's")
    finally:
        expected.close()
    return Drift(tuple(said), () if altered else tuple(repair))


def path_of(connection: sqlite3.Connection) -> str:
    row = connection.execute("PRAGMA database_list").fetchone()
    return row[2] if row and row[2] else "the database"


def _switch_to_wal(connection: sqlite3.Connection) -> None:
    """Put the file in WAL mode, waiting out another process doing the same.

    Leaving the rollback journal takes the file to itself, and SQLite answers
    "database is locked" at once rather than through the busy handler when a
    second process is reading it in the old mode — which is just what the
    timer and the console do when they start together on a new file. So the
    wait the busy timeout gives every other statement is given here by hand.
    """
    deadline = time.monotonic() + BUSY_TIMEOUT_MS / 1000
    while True:
        try:
            connection.execute("PRAGMA journal_mode = WAL")
            return
        except sqlite3.OperationalError as error:
            if "locked" not in str(error) or time.monotonic() > deadline:
                raise
            time.sleep(0.01)


def _installations(location: Path) -> bool:
    """Whether a checkout's code is about to open the installation's own database.

    The installation's, whatever `XDG_STATE_HOME` says: a launcher that sets it
    to ~/.local/state, or a session importing this module, reaches the same
    file as the timer and the console, which `refuse_real_state` alone did not
    keep a branch's migrations out of.
    """
    if checkout() is None:
        return False
    installed = Path.home() / ".local" / "state" / "ponos" / "ponos.db"
    return location.resolve() == installed.resolve()


def _branch_refused(location: Path, doing: str) -> str:
    return (
        f"ponos runs from the repository {checkout()}, not from its installation, "
        f"and would {doing}: {location} is the installation's database, which only "
        "the installed code migrates — set XDG_STATE_HOME=$(mktemp -d) for a state of its own"
    )


def _refuse_branch_migration(
    connection: sqlite3.Connection, location: Path, migrations: Sequence[Migration]
) -> None:
    """Raise DatabaseError when a checkout would migrate the installation's database.

    The real `ponos.db` was migrated by a branch's code once more, a launcher
    having pointed `XDG_STATE_HOME` at it: no other version could open it
    afterwards. Reading it is no harm, so a file the installation has brought
    to this code's schema is opened as it is; only a migration is refused.
    """
    names = [name(migration) for migration in migrations]
    _refuse_newer(connection, names)
    done = applied(connection)
    pending = (
        names[version(connection) :]
        if done is None
        else [migration for migration in names if migration not in done]
    )
    if pending:
        raise DatabaseError(_branch_refused(location, f"apply {', '.join(pending)} to it"))


def open_at(location: Path, migrations: Sequence[Migration] = MIGRATIONS) -> sqlite3.Connection:
    """A new connection to `location`, set up and migrated. Prefer `connect()`.

    The file is created private before SQLite opens it: SQLite gives its `-wal`
    and `-shm` companions the database's own mode, so they are private too.
    """
    guarded = _installations(location)
    if guarded and not location.exists():
        raise DatabaseError(_branch_refused(location, "create it"))
    location.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.close(os.open(location, os.O_CREAT | os.O_RDWR, 0o600))
        # Autocommit at the driver's level: transactions are begun by hand, so
        # that `BEGIN IMMEDIATE` is what actually starts one.
        connection = sqlite3.connect(
            location, timeout=BUSY_TIMEOUT_MS / 1000, isolation_level=None, check_same_thread=False
        )
    except (OSError, sqlite3.Error) as error:
        raise DatabaseError(f"cannot open {location}: {error}") from error
    try:
        connection.execute(f"PRAGMA busy_timeout = {BUSY_TIMEOUT_MS}")
        if guarded:
            _refuse_branch_migration(connection, location, migrations)
        _switch_to_wal(connection)
        connection.execute("PRAGMA synchronous = NORMAL")
        connection.execute("PRAGMA foreign_keys = ON")
        migrate(connection, migrations)
    except DatabaseError:
        connection.close()
        raise
    except sqlite3.Error as error:
        connection.close()
        raise DatabaseError(f"cannot open {location}: {error}") from error
    return connection


_connections: dict[Path, sqlite3.Connection] = {}
_locks: dict[Path, threading.RLock] = {}
_opening = threading.Lock()


def connect(location: Path | None = None) -> sqlite3.Connection:
    """This process's connection to the database, opened and migrated the first time.

    Keyed by path, so that a test — or anything else that moves
    `XDG_STATE_HOME` — gets the file it points at, not the one opened first.
    `location` names another file than the state directory's, for a test.
    """
    if location is None:
        try:
            refuse_real_state()
        except RealStateRefused as error:
            raise DatabaseError(str(error)) from error
        location = path()
    with _opening:
        connection = _connections.get(location)
        if connection is None:
            connection = open_at(location)
            _connections[location] = connection
            _locks[location] = threading.RLock()
        return connection


@contextmanager
def transaction(
    immediate: bool = True, location: Path | None = None
) -> Iterator[sqlite3.Connection]:
    """One transaction on this process's connection, committed if the block returns.

    `immediate` takes the write lock up front, so a transaction that reads and
    then writes cannot be refused half-way by the other process; a read-only
    block passes False and waits for nobody.
    """
    location = location or path()
    connection = connect(location)
    with _locks[location]:
        connection.execute("BEGIN IMMEDIATE" if immediate else "BEGIN")
        try:
            yield connection
        except BaseException:
            connection.execute("ROLLBACK")
            raise
        connection.execute("COMMIT")


def close() -> None:
    """Close every connection this process holds — for tests, and a clean exit.

    Each under its own lock: the connection is shared between threads, and one
    closed under a transaction still running in another thread — a watch waking
    up — crashes the whole process in SQLite, not with an exception. The locks
    are taken once `_opening` is let go, since a thread in a transaction may
    itself be waiting for it in `connect`.
    """
    with _opening:
        held = [(connection, _locks[location]) for location, connection in _connections.items()]
        _connections.clear()
        _locks.clear()
    for connection, lock in held:
        with lock:
            connection.close()


def compact(location: Path | None = None) -> int:
    """Give the disk back what deleted rows left free, and empty the `-wal`.

    The file never shrinks by itself (`auto_vacuum` is off, and turning it on
    would itself take a VACUUM), so the retention's DELETEs only leave free
    pages. VACUUM rewrites the whole file, which is why it waits until a
    quarter of it is free rather than running every day. The checkpoint after
    it is what folds the `-wal` back in and truncates it; a reader of the other
    process can make it give up, which the next day's tidy makes good.
    Returns the bytes given back.
    """
    location = location or path()
    connection = connect(location)
    with _locks[location]:
        before = sum(sizes(location))
        pages, free = (
            int(connection.execute(f"PRAGMA {name}").fetchone()[0])
            for name in ("page_count", "freelist_count")
        )
        if pages and free / pages >= VACUUM_SHARE:
            connection.execute("VACUUM")
        connection.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
        return max(0, before - sum(sizes(location)))


def sizes(location: Path | None = None) -> tuple[int, int]:
    """Bytes the database takes on disk: the file, and its `-wal` beside it."""
    location = location or path()
    return _bytes(location), _bytes(Path(f"{location}-wal"))


def _bytes(location: Path) -> int:
    try:
        return location.stat().st_size
    except OSError:
        return 0


def check() -> tuple[Path, int, str]:
    """Open the database and say where it is, at which version, and how its
    migrations differ from the code's — for `doctor`."""
    connection = connect()
    return path(), version(connection), disorder(connection)
