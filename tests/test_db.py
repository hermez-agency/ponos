"""`db.py`: the local database."""

from __future__ import annotations

import contextlib
import io
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path

from support import ROOT, case

from ponos import board_journal, conversation, credits, db, ideas, journal, notifications, state
from ponos import config as C

# -- the local database ------------------------------------------------------


@case
def a_new_database_is_brought_to_the_current_schema(state_home: Path) -> None:
    try:
        location, found, disorder = db.check()
        assert location == state_home / "ponos.db"
        assert found == len(db.MIGRATIONS) >= 1
        assert disorder == ""
        connection = db.connect()
        assert connection.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert connection.execute("PRAGMA busy_timeout").fetchone()[0] == db.BUSY_TIMEOUT_MS
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        assert {"runs", "steps"} <= tables, tables
        assert location.stat().st_mode & 0o777 == 0o600
        with db.transaction() as writing:
            run = writing.execute(
                "INSERT INTO runs (ticket, started_at) VALUES ('abc', '2026-10-02T10:00:00+00:00')"
            ).lastrowid
            writing.execute(
                "INSERT INTO steps (run, position, at, kind) VALUES (?, 1, '2026-10-02T10:00:01+00:00', 'text')",
                (run,),
            )
        with db.transaction(immediate=False) as reading:
            assert reading.execute("SELECT status FROM runs").fetchone()[0] is None, (
                "running: no status yet"
            )
        assert db.connect() is connection, "one connection per process"
    finally:
        db.close()


@case
def a_database_one_migration_behind_is_brought_up_to_date() -> None:
    """Faked with one more migration than the code has."""
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    db.open_at(location).close()

    def notes(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE notes (text TEXT)")

    upgraded = db.open_at(location, (*db.MIGRATIONS, notes))
    try:
        assert db.version(upgraded) == len(db.MIGRATIONS) + 1
        upgraded.execute("INSERT INTO notes VALUES ('kept')")
    finally:
        upgraded.close()
    again = db.open_at(location, (*db.MIGRATIONS, notes))
    try:
        assert again.execute("SELECT text FROM notes").fetchall() == [("kept",)], (
            "applied once, not twice"
        )
    finally:
        again.close()


@case
def a_migration_keeps_a_copy_of_the_file_as_it_was_before_it() -> None:
    """The copy the version of before can open again — and only the last few."""
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    db.open_at(location, db.MIGRATIONS[:5]).close()
    assert db.backups(location) == [], "a new file has nothing to copy"
    db.open_at(location, db.MIGRATIONS[:5]).close()
    assert db.backups(location) == [], "nothing to apply, nothing copied"
    upgraded = db.open_at(location)
    upgraded.execute("INSERT INTO runs (ticket, started_at) VALUES ('after', 'now')")
    upgraded.close()
    copy = location.with_name("ponos.db.v5.bak")
    assert db.backups(location) == [(5, copy)]
    assert copy.stat().st_mode & 0o777 == 0o600
    raw = sqlite3.connect(copy)
    try:
        assert raw.execute("PRAGMA user_version").fetchone()[0] == 5
        assert not raw.execute("SELECT 1 FROM runs").fetchall(), "as it was, not as it became"
    finally:
        raw.close()
    old = db.open_at(copy, db.MIGRATIONS[:5])
    try:
        assert db.version(old) == 5, "the code of before opens it"
    finally:
        old.close()
    assert not list(location.parent.glob("*.bak.*")), "no copy left half-written"

    def notes(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE notes (text TEXT)")

    def more(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE more (text TEXT)")

    def again(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE again (text TEXT)")

    every = (*db.MIGRATIONS, notes, more, again)
    for count in range(1, 4):
        db.open_at(location, every[: len(db.MIGRATIONS) + count]).close()
    kept = [number for number, _ in db.backups(location)]
    newest = len(db.MIGRATIONS) + 2
    assert kept == list(range(newest, newest - db.BACKUPS_KEPT, -1)), kept
    assert not copy.exists(), "the oldest went"


@case
def a_migration_that_fails_leaves_the_file_as_it_was() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    db.open_at(location).close()

    def broken(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE half (x)")
        raise RuntimeError("halfway")

    try:
        db.open_at(location, (*db.MIGRATIONS, broken))
    except RuntimeError:
        pass
    else:
        raise AssertionError("the failure must reach the caller")
    connection = db.open_at(location)
    try:
        assert db.version(connection) == len(db.MIGRATIONS)
        assert not connection.execute("SELECT 1 FROM sqlite_master WHERE name = 'half'").fetchall()
    finally:
        connection.close()


@case
def two_processes_opening_a_new_database_together_both_get_it() -> None:
    """The timer and the console start at once: one migrates, the other finds it done."""
    home = tempfile.mkdtemp()
    script = (
        "import sys; sys.path.insert(0, sys.argv[1]);"
        "from ponos import db;"
        "conn = db.connect();"
        "[conn.execute(\"INSERT INTO runs (ticket, started_at) VALUES ('t', 'now')\") for _ in range(50)];"
        "print(db.version(conn))"
    )
    environment = {**os.environ, "XDG_STATE_HOME": home}
    processes = [
        subprocess.Popen(
            [sys.executable, "-c", script, str(ROOT / "src")],
            env=environment,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        for _ in range(4)
    ]
    for process in processes:
        out, err = process.communicate(timeout=60)
        assert process.returncode == 0, err
        assert out.strip() == str(len(db.MIGRATIONS)), out
    connection = db.open_at(Path(home) / "ponos" / "ponos.db")
    try:
        assert connection.execute("SELECT count(*) FROM runs").fetchone()[0] == 200
    finally:
        connection.close()


@case
def json_files_left_beside_the_database_are_read_by_nobody(state_home: Path) -> None:
    """`ponos.db` is the only memory: the JSON files that came before it are not read in.

    Every installation went through the migrations that imported them; a file
    still lying there is left as it is, neither read nor renamed.
    """
    state_home.mkdir(parents=True, exist_ok=True)
    left = {
        "history.jsonl": json.dumps({"at": "2026-09-28T09:00:00+00:00", "status": "done"}) + "\n",
        "claims.json": json.dumps({"a" * 32: "Ready"}),
        "conversations.json": json.dumps({"pages": {"e" * 32: "2026-09-30"}, "cursor": 3}),
    }
    for name, content in left.items():
        (state_home / name).write_text(content, encoding="utf-8")
    try:
        assert state.history() == [] and state.claims() == {} and board_journal.journal() == []
        assert conversation.Threads().recent() == [] and credits.held() == 0.0
        for name, content in left.items():
            assert (state_home / name).read_text(encoding="utf-8") == content, name
        assert sorted(path.name for path in state_home.iterdir() if ".imported" in path.name) == []
    finally:
        db.close()


@case
def a_database_newer_than_the_code_is_refused_untouched() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    newer = len(db.MIGRATIONS) + 3
    raw = sqlite3.connect(location)
    raw.execute(f"PRAGMA user_version = {newer}")
    raw.close()
    try:
        db.open_at(location)
    except db.TooNew as error:
        message = str(error)
        assert f"version {newer}" in message and f"up to {len(db.MIGRATIONS)}" in message, message
        assert "ponos update" in message
    else:
        raise AssertionError("a newer file must be refused")
    raw = sqlite3.connect(location)
    try:
        assert raw.execute("PRAGMA user_version").fetchone()[0] == newer
        assert not raw.execute("SELECT 1 FROM sqlite_master").fetchall(), "nothing created"
    finally:
        raw.close()


@case
def status_and_history_say_a_newer_database_in_a_line_rather_than_a_trace(state_home: Path) -> None:
    from ponos.__main__ import main

    state_home.mkdir(parents=True, exist_ok=True)
    raw = sqlite3.connect(state_home / "ponos.db")
    raw.execute(f"PRAGMA user_version = {len(db.MIGRATIONS) + 2}")
    raw.close()
    (state_home / "config.toml").write_text("", encoding="utf-8")
    # No systemctl on the PATH: the services are not this case's subject.
    environment = {"PONOS_CONFIG": str(state_home / "config.toml"), "PATH": ""}
    saved = {name: os.environ.get(name) for name in environment}
    os.environ.update(environment)
    try:
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            assert main(["status"]) == 1
        text = out.getvalue()
        assert "Services" in text and "Recent tickets" in text, text
        assert "newer version" in text and "ponos update" in text, text
        assert "Traceback" not in text + err.getvalue()
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            assert main(["history"]) == 1
        assert err.getvalue().startswith("error: "), err.getvalue()
        assert "ponos update" in err.getvalue() and "Traceback" not in err.getvalue()
    finally:
        for name, value in saved.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value
        db.close()


def _columns(connection: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}


def _migrated_by_a_branch(location: Path) -> None:
    """A file migrated by a branch whose last two migrations were in the other
    order — `_write_ups` before `_stops_have_a_cause`, as on 12/10/2026. Those
    that main has after them since, the branch did not have yet."""
    names = [db.name(migration) for migration in db.MIGRATIONS]
    first, second = names.index("stops_have_a_cause"), names.index("write_ups")
    assert second == first + 1, "the two this test swaps"
    branch = (*db.MIGRATIONS[:first], db.MIGRATIONS[second])
    db.open_at(location, branch).close()


@case
def a_database_migrated_by_a_branch_in_another_order_is_finished_by_main() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    _migrated_by_a_branch(location)
    connection = db.open_at(location)
    try:
        assert db.version(connection) == len(db.MIGRATIONS)
        tables = {
            row[0]
            for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        assert {"write_ups", "mends", "history", "runs", "migrations"} <= tables, tables
        assert "code" in _columns(connection, "history") and "code" in _columns(connection, "runs")
        done = db.applied(connection)
        assert done is not None
        assert sorted(done) == sorted(db.name(migration) for migration in db.MIGRATIONS), done
        first = done.index("write_ups")
        assert done[first : first + 2] == ["write_ups", "stops_have_a_cause"], (
            "the one applied under another rank is not again"
        )
    finally:
        connection.close()
    again = db.open_at(location)
    try:
        assert db.version(again) == len(db.MIGRATIONS), "nothing left, nothing replayed"
    finally:
        again.close()


def _migrated_with_occurrences_first(location: Path) -> None:
    """The installation's file as it was found on 21/12/2026: a branch cut before
    `_spending` had applied its `_occurrences` as the 28th."""
    names = [db.name(migration) for migration in db.MIGRATIONS]
    first = names.index("spending")
    branch = (*db.MIGRATIONS[:first], db.MIGRATIONS[names.index("occurrences")])
    db.open_at(location, branch).close()


def _without_mends(location: Path) -> None:
    """The other half of the same file: `mends` counted as applied, when the
    branch that wrote it had called its table `repairs`."""
    with contextlib.closing(db.open_at(location)) as connection:
        connection.execute("ALTER TABLE mends RENAME TO repairs")


@case
def migrations_applied_in_another_order_leave_the_schema_the_code_expects() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    _migrated_with_occurrences_first(location)
    with contextlib.closing(db.open_at(location)) as connection:
        said = db.disorder(connection)
        assert "occurrences as number 28, where this code has spending" in said, said
        assert db.drift(connection) == db.Drift(), "another order, the same tables"


@case
def a_table_missing_under_a_migration_said_applied_is_seen_and_can_be_made() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    _without_mends(location)
    with contextlib.closing(db.open_at(location)) as connection:
        assert db.disorder(connection) == "", "the names alone say nothing of it"
        found = db.drift(connection)
        assert found.said == ("table mends is missing",), "`repairs`, in excess, is no harm"
        for statement in found.repair:
            connection.execute(statement)
        assert db.drift(connection) == db.Drift()


@case
def a_column_that_differs_is_said_without_a_repair_to_run() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    with contextlib.closing(db.open_at(location)) as connection:
        connection.execute("ALTER TABLE spending RENAME COLUMN cost_usd TO cost")
        connection.execute("DROP INDEX occurrences_by_schedule")
        found = db.drift(connection)
        assert found.said == (
            "column spending.cost_usd is missing",
            "column spending.cost is not this code's",
            "index occurrences_by_schedule is missing",
        ), found.said
        assert found.repair == (), "a table half known is not rewritten by a command"


@case
def every_table_and_index_can_be_made_again_from_what_drift_gives() -> None:
    with contextlib.closing(sqlite3.connect(":memory:", isolation_level=None)) as empty:
        for statement in db.drift(empty).repair:
            empty.execute(statement)
        assert db.drift(empty) == db.Drift()


@case
def a_database_from_before_the_names_is_given_them_by_its_version() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    old = db.open_at(location, db.MIGRATIONS[:5])
    old.execute("DROP TABLE migrations")
    old.close()
    connection = db.open_at(location)
    try:
        names = [db.name(migration) for migration in db.MIGRATIONS]
        assert db.applied(connection) == names
        rows = connection.execute("SELECT name, at FROM migrations ORDER BY rowid").fetchall()
        assert all(at == "" for _, at in rows[:5]), "filled in: nobody wrote the moment down"
        assert all(at for _, at in rows[5:]), "applied now, and said when"
        assert db.disorder(connection) == ""
    finally:
        connection.close()


@case
def a_database_that_went_through_a_migration_this_code_does_not_know_is_refused_untouched() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"

    def notes(connection: sqlite3.Connection) -> None:
        connection.execute("CREATE TABLE notes (text TEXT)")

    # Another branch's: in the middle of the list, at the rank main has one more.
    db.open_at(location, (*db.MIGRATIONS[:-1], notes)).close()
    raw = sqlite3.connect(location)
    before = raw.execute("SELECT name FROM sqlite_master ORDER BY name").fetchall()
    raw.close()
    try:
        db.open_at(location)
    except db.TooNew as error:
        assert "notes" in str(error) and "ponos update" in str(error), str(error)
    else:
        raise AssertionError("a migration nobody here knows must stop the file being written")
    raw = sqlite3.connect(location)
    try:
        assert raw.execute("SELECT name FROM sqlite_master ORDER BY name").fetchall() == before
        assert raw.execute("PRAGMA user_version").fetchone()[0] == len(db.MIGRATIONS)
    finally:
        raw.close()


@case
def a_checkout_does_not_write_the_real_state_unless_told_to(state_home: Path) -> None:
    if C.checkout() is None:
        return  # a copy without its .git: an installation, which this is not about
    assert C.checkout() == ROOT
    previous = os.environ.pop("XDG_STATE_HOME", None)
    try:
        try:
            C.refuse_real_state()
        except C.RealStateRefused as error:
            assert "XDG_STATE_HOME" in str(error), str(error)
        else:
            raise AssertionError("a checkout without XDG_STATE_HOME must be refused")
        try:
            db.connect()
        except db.DatabaseError as error:
            assert "XDG_STATE_HOME" in str(error), str(error)
        else:
            raise AssertionError("nor open the real database")
    finally:
        if previous is not None:
            os.environ["XDG_STATE_HOME"] = previous
    home = Path(tempfile.mkdtemp())
    environment = {key: value for key, value in os.environ.items() if key != "XDG_STATE_HOME"}
    environment.update(HOME=str(home), PYTHONPATH=str(ROOT / "src"))
    done = subprocess.run(
        [sys.executable, "-m", "ponos", "history"],
        env=environment,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 2 and "XDG_STATE_HOME=$(mktemp -d)" in done.stderr, done.stderr
    assert not (home / ".local" / "state").exists(), "nothing written"
    C.refuse_real_state()


@case
def what_the_console_asks_of_runs_ideas_history_and_the_bell_is_searched_on_an_index(
    state_home: Path,
) -> None:
    # The statements as the code emits them, values in, each planned by
    # SQLite: a SCAN of one of these tables is a read of all of it.
    try:
        ticket = "3ed451680af48134a677f7f1e9024ae5"
        journal.Run.start(ticket=ticket, title="Plan").end("done", "")
        journal.Run.start(ticket="e9024ae5".rjust(32, "0"), title="Same tail").end("done", "")
        batch, _ = ideas.record("p", "haiku", None, [{"kind": "ticket", "title": "Une idée"}])
        state.record({"id": ticket, "status": "blocked", "code": "session.question"})
        connection = db.connect()
        asked: list[str] = []
        connection.set_trace_callback(asked.append)
        try:
            assert [run["title"] for run in journal.runs(ticket)] == ["Plan"]
            assert list(journal.spans(ticket)) == [ticket]
            ideas.listed("p", ("proposed", "kept"))
            ideas.unscored("p")
            ideas.forget("q")
            assert state.causes(ticket) == {ticket: "session.question"}
            notifications.add("blocked", ticket, "Plan")
        finally:
            connection.set_trace_callback(None)
        # The bell's own purge and unread count go by `read_at`, which none of
        # these indexes lead with: what it asks of a ticket is what is checked.
        reads = [
            statement
            for statement in asked
            if statement.lstrip().upper().startswith(("SELECT", "DELETE"))
            and (
                any(f" {table} " in statement for table in ("runs", "ideas", "history"))
                or "FROM notifications WHERE ticket" in statement
            )
        ]
        assert len(reads) == 7, reads
        for statement in reads:
            plan = [row[3] for row in connection.execute("EXPLAIN QUERY PLAN " + statement)]
            scans = [
                step
                for step in plan
                if step.startswith("SCAN")
                and step.split()[1] in ("runs", "ideas", "history", "notifications")
            ]
            assert not scans, (statement, plan)
        ideas.record("p", "haiku", None, [])
        plan = [
            row[3]
            for row in connection.execute(
                "EXPLAIN QUERY PLAN SELECT id FROM ideas WHERE batch = ? ORDER BY id", (batch,)
            )
        ]
        assert any("USING" in step and "INDEX ideas_by_batch" in step for step in plan), plan
        # The short form typed on `ponos logs` is the latest ticket it ends, and
        # no longer every ticket that happens to share its eight characters.
        assert [run["title"] for run in journal.runs("e9024ae5")] == ["Same tail"]
    finally:
        db.close()


@case
def a_checkout_does_not_migrate_the_installations_database_from_a_direct_import(
    state_home: Path,
) -> None:
    if C.checkout() is None:
        return  # a copy without its .git: an installation, which this is not about
    home = Path(tempfile.mkdtemp())
    real = home / ".local" / "state" / "ponos" / "ponos.db"
    real.parent.mkdir(parents=True)
    behind = sqlite3.connect(real, isolation_level=None)
    db.migrate(behind, db.MIGRATIONS[:-1])
    behind.close()
    previous = os.environ["HOME"], os.environ["XDG_STATE_HOME"]
    # What a launcher does that means the installation's state: the variable
    # alone no longer lets a branch's migrations into it.
    os.environ.update(HOME=str(home), XDG_STATE_HOME=str(home / ".local" / "state"))
    try:
        openings: tuple[Callable[[], sqlite3.Connection], ...] = (
            lambda: db.open_at(real),
            db.connect,
        )
        for opening in openings:
            try:
                opening().close()
            except db.DatabaseError as error:
                assert "installation" in str(error), str(error)
            else:
                raise AssertionError("a checkout must not migrate the installation's database")
        with contextlib.closing(sqlite3.connect(f"file:{real}?mode=ro", uri=True)) as left:
            assert db.version(left) == len(db.MIGRATIONS) - 1, "left untouched"
        fresh = home / "elsewhere" / ".local" / "state" / "ponos" / "ponos.db"
        os.environ["HOME"] = str(home / "elsewhere")
        try:
            db.open_at(fresh).close()
        except db.DatabaseError:
            pass
        else:
            raise AssertionError("nor create one")
        assert not fresh.exists(), "nothing written"
        os.environ["HOME"] = str(home)
        current = sqlite3.connect(real, isolation_level=None)
        db.migrate(current)
        current.close()
        db.open_at(real).close()  # brought up to date by the installation: opened as it is
    finally:
        db.close()
        os.environ["HOME"], os.environ["XDG_STATE_HOME"] = previous


@case
def the_tables_of_the_former_board_service_go_with_a_copy_taken_first() -> None:
    """The last migration drops what only the former board service read, and its two files."""
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    before = db.MIGRATIONS[: db.MIGRATIONS.index(db._notion_is_gone)]
    raw = db.open_at(location, before)
    try:
        raw.executemany(
            "INSERT INTO tickets (id, title, notion, block, created_at, edited_at) "
            "VALUES (?, ?, ?, ?, 'now', 'now')",
            [
                ("a1", "first", "aaaa-1111", ""),
                ("b2", "second", "", "notion.write-failed"),
            ],
        )
        raw.execute("INSERT INTO ticket_after (ticket, after) VALUES ('b2', 'aaaa-1111')")
        raw.execute("INSERT INTO mirror_queue (ticket, what, at) VALUES ('a1', 'status', 'now')")
        raw.executemany(
            "INSERT INTO ticket_comments (ticket, discussion, author, text, at) "
            "VALUES ('a1', 'd1', ?, ?, 'now')",
            [("salva", "pourquoi ?"), ("ponos", "parce que.")],
        )
        raw.execute(
            "INSERT INTO conversation_threads (discussion, session, answered) "
            "VALUES ('d1', 's-1', '2')"
        )
    finally:
        raw.close()
    for leftover in ("notion-identity.json", "notion-pages.json"):
        (location.parent / leftover).write_text("{}")
    migrated = db.open_at(location)
    try:
        tables = {
            row[0]
            for row in migrated.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        gone = {"mirror_queue", "page_formats", "conversation_pages", "conversation_threads"}
        assert not (gone | {"conversation_scan"}) & tables, tables
        assert migrated.execute(
            "SELECT text, session FROM ticket_comments ORDER BY id"
        ).fetchall() == [
            ("pourquoi ?", ""),
            ("parce que.", "s-1"),
        ], "the session of a thread, on its last answer"
        assert "notion" not in _columns(migrated, "tickets")
        assert migrated.execute("SELECT after FROM ticket_after").fetchall() == [("a1",)], (
            "named by its id now"
        )
        assert migrated.execute("SELECT block FROM tickets WHERE id = 'b2'").fetchone() == (
            "board.write-failed",
        )
    finally:
        migrated.close()
    assert not list(location.parent.glob("notion-*.json"))
    assert [number for number, _ in db.backups(location)] == [len(before)], "copied first"


@case
def the_ready_tickets_whose_moment_has_not_come_are_moved_to_waiting() -> None:
    """`_tickets_wait`: a date ahead, or a ticket « Après » neither done nor validated."""
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    before = db.open_at(location, db.MIGRATIONS[: db.MIGRATIONS.index(db._tickets_wait)])
    try:
        rows = [
            ("dated", "ready", "2999-01-01T09:00+00:00"),
            ("past", "ready", "2020-01-01T09:00+00:00"),
            ("plain", "ready", ""),
            ("after", "ready", ""),
            ("finished", "ready", ""),
            ("drafted", "draft", "2999-01-01T09:00+00:00"),
            ("first", "progress", ""),
            ("second", "validated", ""),
        ]
        for key, status, scheduled in rows:
            before.execute(
                "INSERT INTO tickets (id, status, scheduled, created_at, edited_at) "
                "VALUES (?, ?, ?, '2026-11-01', '2026-11-01')",
                (key, status, scheduled),
            )
        before.execute("INSERT INTO ticket_after (ticket, after) VALUES ('after', 'first')")
        before.execute("INSERT INTO ticket_after (ticket, after) VALUES ('finished', 'second')")
        before.commit()
    finally:
        before.close()
    after = db.open_at(location)
    try:
        found = dict(after.execute("SELECT id, status FROM tickets"))
    finally:
        after.close()
    assert found == {
        "dated": "waiting",
        "past": "ready",
        "plain": "ready",
        "after": "waiting",
        "finished": "ready",
        "drafted": "draft",
        "first": "progress",
        "second": "validated",
    }, found


@case
def closing_waits_for_a_transaction_another_thread_is_in(state_home: Path) -> None:
    import threading

    inside, release, closed = threading.Event(), threading.Event(), threading.Event()

    def reader() -> None:
        with db.transaction(immediate=False) as connection:
            inside.set()
            release.wait(5)
            connection.execute("SELECT 1").fetchall()

    thread = threading.Thread(target=reader)
    thread.start()
    assert inside.wait(5)

    def close() -> None:
        db.close()
        closed.set()

    closer = threading.Thread(target=close)
    closer.start()
    assert not closed.wait(0.3), "closed under the other thread's transaction"
    release.set()
    thread.join(5)
    closer.join(5)
    assert closed.is_set(), "closed once the transaction is over"
