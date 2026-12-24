"""The ticket as `ponos.db` keeps it: a row, and its comments.

`ticket.py` is a page read the way a run reads it; this is the ticket itself.
The runner, the console, the MCP and the CLI reach it through `ledger.py`, a
`store.Store` that serves the tickets from these tables.

**The three parts of a ticket are three columns.** `mission` is what you write,
`result` what the ticket delivers — the last version of `ticket_results`, see
results.py — and `journal` what Ponos rewrites at the end of every session;
they are not one Markdown body cut at headings, because each is rewritten
without ever having to read the others back.

**The id is a UUID, dashes removed.** Every other table of this file names a
ticket that way (`runs.ticket`, `history.ticket`…).
"""

from __future__ import annotations

import sqlite3
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from . import db, projectless, public_ids
from .config import STATUS

STATUSES = tuple(STATUS.values())

# The columns `update` may set, and the kind each one holds. `id` and the two
# dates are the table's own.
_TEXT = (
    "title",
    "project",
    "status",
    "kind",
    "subtype",
    "mission",
    "result",
    "journal",
    "pull_request",
    "session",
    "agent",
    "model",
    "effort",
    "progress",
    "block",
    "ci",
    "on_change",
    "due",
    "scheduled",
    "role",
    "goal",
    "twin",
    "validation",
)
_NUMBERS = ("priority", "cost", "duration", "attempts")
_FLAGS = ("waiting", "plan_first")


@dataclass
class Record:
    id: str
    title: str = ""
    project: str = ""
    status: str = "draft"
    priority: int = 50
    kind: str = ""
    subtype: str = ""
    mission: str = ""
    result: str = ""
    journal: str = ""
    pull_request: str = ""
    session: str = ""
    agent: str = ""
    model: str = ""
    effort: str = ""
    progress: str = ""
    block: str = ""
    ci: str = ""
    on_change: str = ""
    cost: float = 0.0
    duration: float = 0.0
    due: str = ""
    scheduled: str = ""
    role: str = ""
    goal: str = ""
    waiting: bool = False
    plan_first: bool = False
    attempts: int = 1
    twin: str = ""
    # "" inherits the project's or the file's Force validated, "forced" and "free" overrule them.
    validation: str = ""
    # The id said out loud — `PON-142` — see public_ids.py. Written once, with
    # the ticket; 0 only for a record built by hand, never for one read back.
    prefix: str = ""
    number: int = 0
    created_at: str = ""
    edited_at: str = ""
    after: list[str] = field(default_factory=list)

    @property
    def public_id(self) -> str:
        return f"{self.prefix}-{self.number}" if self.number else ""


@dataclass
class Version:
    """One version of a ticket's result — see results.py."""

    version: int
    text: str
    source: str = "session"
    author: str = ""
    note: str = ""
    at: str = ""


@dataclass
class Remark:
    """One comment on a ticket — the shape of `store.Comment`, with a row's id."""

    id: int
    ticket: str
    text: str
    at: str = ""
    author: str = ""
    discussion: str = ""


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _key(ticket: str) -> str:
    return ticket.replace("-", "")


def _record(connection: sqlite3.Connection, row: sqlite3.Row | tuple[Any, ...]) -> Record:
    names = [
        column[0] for column in connection.execute("SELECT * FROM tickets LIMIT 0").description
    ]
    values = dict(zip(names, row, strict=True))
    values["waiting"] = bool(values["waiting"])
    values["plan_first"] = bool(values["plan_first"])
    record = Record(**values)
    record.after = [
        after
        for (after,) in connection.execute(
            "SELECT after FROM ticket_after WHERE ticket = ? ORDER BY after", (record.id,)
        )
    ]
    return record


def create(title: str, *, id: str = "", after: list[str] | None = None, **values: Any) -> Record:
    """Write a new ticket.

    `id` is given when the ticket already has one somewhere else; without one,
    a new one is drawn. Raises `ValueError` on a status or a column that does
    not exist, and on an id already taken.
    """
    ticket = _key(id) or uuid.uuid4().hex
    row = {"id": ticket, "title": title, **values}
    # No ticket without a project: « Sans projet » is the project of those that
    # name none — see projectless.py.
    row["project"] = row.get("project") or projectless.ID
    _check(row)
    now = _now()
    row.setdefault("created_at", now)
    row.setdefault("edited_at", now)
    for flag in _FLAGS:
        if flag in row:
            row[flag] = int(bool(row[flag]))
    with db.transaction() as connection:
        # The number is taken in the transaction that writes the ticket: the
        # write lock is what makes two simultaneous creations draw two numbers.
        row["prefix"], row["number"] = public_ids.take(connection, row["project"])
        columns = ", ".join(row)
        marks = ", ".join("?" for _ in row)
        try:
            connection.execute(
                f"INSERT INTO tickets ({columns}) VALUES ({marks})", tuple(row.values())
            )
        except sqlite3.IntegrityError as error:
            raise ValueError(f"ticket {ticket} already exists") from error
        wanted = sorted({_key(earlier) for earlier in after or []})
        _refuse_cycle(connection, ticket, wanted)
        for earlier in wanted:
            connection.execute(
                "INSERT OR IGNORE INTO ticket_after (ticket, after) VALUES (?, ?)",
                (ticket, earlier),
            )
    found = get(ticket)
    assert found is not None
    return found


def cycle(connection: sqlite3.Connection, ticket: str, wanted: list[str]) -> list[str]:
    """The loop `ticket` would close by coming after `wanted` — its ids, from it back to it — or [].

    Followed through `ticket_after` as it stands, depth first: the first way
    back to `ticket` found is the one said, which is enough to see what to undo.
    """
    ticket = _key(ticket)
    came_from: dict[str, str] = {}
    stack: list[str] = []
    for item in wanted:
        key = _key(item)
        if key not in came_from:
            came_from[key] = ticket
            stack.append(key)
    while stack:
        node = stack.pop()
        if node == ticket:
            path = [ticket]
            step = came_from[ticket]
            while step != ticket:
                path.append(step)
                step = came_from[step]
            path.append(ticket)
            # Walked backwards: from the ticket, through what it would wait for.
            return [path[0], *reversed(path[1:-1]), path[-1]]
        for (following,) in connection.execute(
            "SELECT after FROM ticket_after WHERE ticket = ?", (node,)
        ):
            if following not in came_from:
                came_from[following] = node
                stack.append(following)
    return []


def _refuse_cycle(connection: sqlite3.Connection, ticket: str, wanted: list[str]) -> None:
    """`ValueError`, saying the loop by the tickets' public ids, when `wanted` would close one."""
    loop = cycle(connection, ticket, wanted)
    if not loop:
        return
    names = []
    for key in loop:
        row = connection.execute(
            "SELECT prefix, number, title FROM tickets WHERE id = ?", (key,)
        ).fetchone()
        if row and row[1]:
            names.append(f"{row[0]}-{row[1]}")
        else:
            names.append(str(row[2]) if row and row[2] else key[:8])
    if len(loop) == 2:
        raise ValueError(f"{names[0]} cannot wait for itself")
    raise ValueError(
        f"circular dependency: {' → '.join(names)} — "
        f"{names[0]} would wait, through {', '.join(names[1:-1])}, for itself"
    )


def check_after(ticket: str, wanted: list[str]) -> None:
    """`ValueError` when `ticket` coming after `wanted` would close a loop — before anything is written."""
    with db.transaction(immediate=False) as connection:
        _refuse_cycle(connection, _key(ticket), sorted({_key(item) for item in wanted}))


def _check(values: dict[str, Any]) -> None:
    allowed = {*_TEXT, *_NUMBERS, *_FLAGS, "id", "created_at", "edited_at"}
    unknown = sorted(set(values) - allowed)
    if unknown:
        raise ValueError(f"no such ticket column: {', '.join(unknown)}")
    if "status" in values and values["status"] not in STATUSES:
        raise ValueError(f"no such status: {values['status']!r}")


def get(ticket: str) -> Record | None:
    with db.transaction(immediate=False) as connection:
        row = connection.execute("SELECT * FROM tickets WHERE id = ?", (_key(ticket),)).fetchone()
        return _record(connection, row) if row else None


def resolve(reference: str) -> Record | None:
    """The one ticket a reference names, in any of its forms — or None.

    The public id (`PON-142`, whatever its case), the id of thirty-two
    characters with or without dashes, the eight last characters that used to be
    the short id, and a ticket's URL ending with any of them.
    """
    text = reference.strip().rstrip("/").rsplit("/", 1)[-1].split("?", 1)[0].strip()
    if not text:
        return None
    if (public := public_ids.parse(text)) is not None:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT * FROM tickets WHERE prefix = ? AND number = ?", public
            ).fetchone()
            return _record(connection, row) if row else None
    bare = _key(text).lower()
    if len(bare) == 32:
        return get(bare)
    if len(bare) >= 8 and all(char in "0123456789abcdef" for char in bare):
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT * FROM tickets WHERE id LIKE ?", (f"%{bare}",)
            ).fetchall()
            return _record(connection, rows[0]) if len(rows) == 1 else None
    return None


def of_page(page: str) -> Record | None:
    """The ticket a page id names, or None for a page that is not a ticket."""
    return get(page)


def listing(*, status: str = "", project: str = "") -> list[Record]:
    """The tickets in a status and/or a project: highest priority first, oldest first among equals."""
    where, args = [], []
    if status:
        where.append("status = ?")
        args.append(status)
    if project:
        where.append("project = ?")
        args.append(_key(project))
    clause = f" WHERE {' AND '.join(where)}" if where else ""
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            f"SELECT * FROM tickets{clause} ORDER BY priority DESC, created_at, id", args
        ).fetchall()
        return [_record(connection, row) for row in rows]


def update(ticket: str, **values: Any) -> Record | None:
    """Change columns of a ticket; None when the ticket does not exist.

    A change that sets nothing new leaves `edited_at` as it was.
    """
    ticket = _key(ticket)
    after = values.pop("after", None)
    _check(values)
    for flag in _FLAGS:
        if flag in values:
            values[flag] = int(bool(values[flag]))
    with db.transaction() as connection:
        row = connection.execute("SELECT * FROM tickets WHERE id = ?", (ticket,)).fetchone()
        if row is None:
            return None
        before = _record(connection, row)
        moved = {
            name: value
            for name, value in values.items()
            if getattr(before, name) != (bool(value) if name in _FLAGS else value)
        }
        if after is not None:
            wanted = sorted({_key(item) for item in after})
            if wanted != before.after:
                _refuse_cycle(connection, ticket, wanted)
                connection.execute("DELETE FROM ticket_after WHERE ticket = ?", (ticket,))
                connection.executemany(
                    "INSERT INTO ticket_after (ticket, after) VALUES (?, ?)",
                    [(ticket, item) for item in wanted],
                )
                moved["after"] = wanted
        if "status" in moved:
            connection.execute(
                "INSERT INTO ticket_moves (ticket, at, old, new) VALUES (?, ?, ?, ?)",
                (ticket, _now(), before.status, moved["status"]),
            )
        if moved:
            sets = ", ".join(f"{name} = ?" for name in moved if name != "after")
            if sets:
                connection.execute(
                    f"UPDATE tickets SET {sets}, edited_at = ? WHERE id = ?",
                    (*[v for n, v in moved.items() if n != "after"], _now(), ticket),
                )
            else:
                connection.execute(
                    "UPDATE tickets SET edited_at = ? WHERE id = ?", (_now(), ticket)
                )
    return get(ticket)


def delete(ticket: str) -> bool:
    ticket = _key(ticket)
    with db.transaction() as connection:
        connection.execute("DELETE FROM ticket_results WHERE ticket = ?", (ticket,))
        return connection.execute("DELETE FROM tickets WHERE id = ?", (ticket,)).rowcount > 0


def comment(ticket: str, text: str, *, author: str = "", discussion: str = "") -> Remark:
    """Add a comment to a ticket; raises `ValueError` on a ticket that is not here."""
    ticket = _key(ticket)
    at = _now()
    with db.transaction() as connection:
        if not connection.execute("SELECT 1 FROM tickets WHERE id = ?", (ticket,)).fetchone():
            raise ValueError(f"no such ticket: {ticket}")
        number = connection.execute(
            "INSERT INTO ticket_comments (ticket, discussion, author, text, at) VALUES (?, ?, ?, ?, ?)",
            (ticket, discussion, author, text, at),
        ).lastrowid
        assert number is not None
    return Remark(number, ticket, text, at, author, discussion)


def comments(ticket: str) -> list[Remark]:
    with db.transaction(immediate=False) as connection:
        return [
            Remark(*row)
            for row in connection.execute(
                "SELECT id, ticket, text, at, author, discussion FROM ticket_comments "
                "WHERE ticket = ? ORDER BY id",
                (_key(ticket),),
            )
        ]


def set_result(
    ticket: str, text: str, *, source: str = "session", author: str = "", note: str = ""
) -> Version | None:
    """Keep a new version of a ticket's result, and make it the ticket's.

    Never overwrites: the earlier versions stay in `ticket_results`. A text
    the same as the last version is not kept twice — None then, and None for
    a ticket that is not here.
    """
    ticket = _key(ticket)
    text = text.strip()
    with db.transaction() as connection:
        row = connection.execute("SELECT result FROM tickets WHERE id = ?", (ticket,)).fetchone()
        if row is None:
            return None
        last = connection.execute(
            "SELECT MAX(version) FROM ticket_results WHERE ticket = ?", (ticket,)
        ).fetchone()[0]
        if row[0] == text and (last or not text):
            return None
        version = int(last or 0) + 1
        at = _now()
        connection.execute(
            "INSERT INTO ticket_results (ticket, version, text, source, author, note, at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (ticket, version, text, source, author, note, at),
        )
        connection.execute(
            "UPDATE tickets SET result = ?, edited_at = ? WHERE id = ?", (text, at, ticket)
        )
    return Version(version, text, source, author, note, at)


def results(ticket: str) -> list[Version]:
    """Every version of a ticket's result, the newest first."""
    with db.transaction(immediate=False) as connection:
        return [
            Version(*row)
            for row in connection.execute(
                "SELECT version, text, source, author, note, at FROM ticket_results "
                "WHERE ticket = ? ORDER BY version DESC",
                (_key(ticket),),
            )
        ]
