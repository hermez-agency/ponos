"""The scheduler's place, claims, sessions, logs and history, under ~/.local/state/ponos.

The scheduler's place is what keeps two processes from starting tickets side
by side: the daemon holds it for as long as it lives, and a `ponos run` that
finds it taken asks the daemon to look rather than starting a second one.

The claims are the other half of that: the column each in-flight ticket was
taken from, so that a run which dies mid-ticket is recovered as what it was
rather than as work to redo. They, the replay counts and the history live in
`ponos.db` (see `db.py`); the lock and the session logs stay files.
"""

from __future__ import annotations

import fcntl
import json
import logging
import os
import time
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import db, disk
from .config import state_dir

logger = logging.getLogger(__name__)


def logs_dir() -> Path:
    """Where session transcripts go — readable by this account and nobody else.

    A transcript is everything a session read and wrote: the brief, the code,
    whatever a command printed, a secret included if one was in the way.
    """
    return disk.private_dir(state_dir() / "logs")


class Busy(Exception):
    """Somebody else already holds what was asked for: the scheduler's place, or an install."""


def _held_file(name: str, label: str) -> Iterator[None]:
    """Hold `name` under the state directory for as long as the block lasts, or raise Busy.

    The file is never deleted, and that is the point. Unlinking it on release
    opened a window for two holders at once: one that had opened the old file
    and was waiting to lock it would lock a file no longer on disk, while the
    next one created a fresh file and locked that. One path, one inode, for good.

    And the file is opened without being emptied: `open("w")` truncated it
    before the lock was even asked for, so a process turned away as busy had
    just erased the PID of the one that turned it away. It is emptied and
    written only once the lock is ours.
    """
    disk.private_dir(state_dir())
    path = state_dir() / name
    handle = open(path, "a+", encoding="utf-8", opener=disk.opener())  # noqa: SIM115
    try:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError as error:
        handle.close()
        raise Busy(f"{label} ({path})") from error
    handle.seek(0)
    handle.truncate()
    handle.write(f"{os.getpid()} {datetime.now(UTC).isoformat()}\n")
    handle.flush()
    try:
        yield
    finally:
        # Emptied rather than removed: the next reader finds nobody named,
        # which is what `scheduler` says anyway once the flock is gone.
        try:
            handle.seek(0)
            handle.truncate()
        except OSError:
            pass
        fcntl.flock(handle, fcntl.LOCK_UN)
        handle.close()


SCHEDULER = "scheduler.lock"


@contextmanager
def scheduling() -> Iterator[None]:
    """Be the one process on this machine that starts tickets — the daemon, or a lone `run`.

    Not a lock against a second *run*: `ponos run` meeting it asks the holder
    to look at the board now (see daemon.py) rather than being turned away. It
    is what stops two schedulers from claiming the same ticket and from
    counting the same places twice — and what a holder that dies drops at once,
    the kernel being the one that keeps it.
    """
    yield from _held_file(SCHEDULER, "a scheduler is already running")


@contextmanager
def installing() -> Iterator[None]:
    """Hold the installation while a version is put in place, or raise Busy.

    The daemon's own update and the console's button would otherwise copy and
    switch the same directories at the same time.
    """
    yield from _held_file("install.lock", "an update is already being installed")


def scheduler() -> dict[str, Any]:
    """Who holds the scheduler's place: `{pid, since}`, or {} when nobody does.

    The file is not the lock: the flock on it is, and the kernel drops it with
    the process that took it. A scheduler killed mid-way leaves the file on
    disk, holding nobody — for two hours on 7 September 2026, `status` read
    such a leftover as a run in progress. Asking the flock is asking the
    kernel, which does not keep stale files.
    """
    try:
        handle = (state_dir() / SCHEDULER).open("r+")
    except OSError:
        return {}
    with handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            said = handle.read().split()
            try:
                return {"pid": int(said[0]), "since": said[1] if len(said) > 1 else ""}
            except (IndexError, ValueError):
                return {"pid": 0, "since": ""}
        fcntl.flock(handle, fcntl.LOCK_UN)
    return {}


# -- the sessions in flight, for whoever schedules after this process ---------


def track_session(session_id: str, ticket: str, handle: dict[str, Any], job: str = "") -> None:
    """Write down a session the moment it is started — see adoption.py.

    `job` is what continuing its ticket after a restart takes, as JSON; "" for
    a session nobody continues (a reply, a classification): it is only seen
    to its end then, so that it is reaped and the place it holds is counted.
    """
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO sessions (session, ticket, handle, job, started)"
                " VALUES (?, ?, ?, ?, ?)",
                (
                    session_id,
                    ticket.replace("-", ""),
                    json.dumps(handle),
                    job,
                    datetime.now(UTC).isoformat(timespec="seconds"),
                ),
            )
    except db.ERRORS:
        pass


def untrack_session(session_id: str) -> None:
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM sessions WHERE session = ?", (session_id,))
    except db.ERRORS:
        pass


def sessions() -> list[dict[str, Any]]:
    """The sessions written down and not yet seen to their end, oldest first."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT session, ticket, handle, job, started FROM sessions ORDER BY started"
            ).fetchall()
    except db.ERRORS:
        return []
    found = []
    for session, ticket, handle, job, started in rows:
        try:
            value = json.loads(handle)
        except json.JSONDecodeError:
            continue
        found.append(
            {
                "session": str(session),
                "ticket": str(ticket),
                "handle": value,
                "job": str(job),
                "started": str(started),
            }
        )
    return found


def going() -> set[str]:
    """The tickets that are work in flight here — a session followed, written down, or a claim.

    What `clean`, the daily tidy and the doctor leave alone: the daemon never
    lets go of its place, so "no run in progress" is no longer something they
    can wait for. What is not one of these is nobody's.
    """
    from . import stopping

    found = {*stopping.live(), *claims(), *(row["ticket"] for row in sessions())}
    return {ticket.replace("-", "") for ticket in found}


def keep_places(snapshot: dict[str, Any]) -> None:
    """What the scheduler says of its places and its queue, for `status` and the console."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO places (id, snapshot, at) VALUES (1, ?, ?)",
                (json.dumps(snapshot), datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def places() -> dict[str, Any]:
    """The last snapshot `keep_places` wrote, with when — {} when there is none."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute("SELECT snapshot, at FROM places WHERE id = 1").fetchone()
    except db.ERRORS:
        return {}
    if not row:
        return {}
    try:
        snapshot = json.loads(row[0])
    except json.JSONDecodeError:
        return {}
    return {**snapshot, "at": str(row[1])} if isinstance(snapshot, dict) else {}


def claim(ticket_id: str, status: str) -> None:
    """Remember which column a ticket was taken from.

    Claiming is done by moving a ticket to "in progress", which is what stops a
    second run from taking it — and which also erases where it came from. For a
    ticket taken from the ready column that costs nothing: `sweep` puts it back
    there, and being worked twice is what "ready" means. For one taken from the
    validated column it costs everything: re-doing the work of a ticket somebody
    had already accepted is not recovery, it is a second ticket.

    Local, and that is enough: `sweep` only ever recovers tickets this host
    claimed itself, so the note only has to survive on the machine that wrote
    it. One row, in one transaction: two publications of one pass write their
    claims side by side, and neither can lose the other's — nor can a crash
    leave half a claim. Anything unreadable is no note at all, and the old
    behaviour resumes.
    """
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO claims (ticket, status) VALUES (?, ?)", (ticket_id, status)
            )
    except db.ERRORS:
        # A note nobody could write is a note nobody reads: the ticket goes back
        # to ready on a crash, exactly as it did before this existed.
        pass


def release(ticket_id: str) -> None:
    """Forget a claim: the ticket has left "in progress" under its own steam."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM claims WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def claims() -> dict[str, str]:
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT ticket, status FROM claims").fetchall()
    except db.ERRORS:
        return {}
    return {str(ticket): str(status) for ticket, status in rows}


def enter(ticket_id: str, phase: str, detail: str = "") -> None:
    """Write down what a ticket in progress is going through now, and since when.

    A ticket in progress is not always in a session: it is replayed onto its
    base, its CI is run here or waited for on GitHub, a session is sent after a
    red check. None of that writes a log, so the console, which reads the logs
    for what is happening, had nothing to say for an hour but « starting… ».
    One row a ticket, replaced at every phase — the console reads it beside the
    board, as it reads `ci`.
    """
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO phases (ticket, phase, detail, since) VALUES (?, ?, ?, ?)",
                (ticket_id, phase, detail, datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def leave(ticket_id: str) -> None:
    """The ticket has left "in progress": no phase of it is current any more."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM phases WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def phases() -> dict[str, tuple[str, str, str]]:
    """What `enter` last wrote, by ticket: the phase, its detail, and since when."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT ticket, phase, detail, since FROM phases").fetchall()
    except db.ERRORS:
        return {}
    return {
        str(ticket): (str(phase), str(detail), str(since)) for ticket, phase, detail, since in rows
    }


def hold(reasons: dict[str, tuple[str, str]]) -> None:
    """Write down why each of these ready tickets was left in its column.

    The whole set, replacing the last one: it is what the pass's latest reading
    of the board decided, and a ticket it has since taken has no reason left.
    An empty set is the pass ending. Never a reason to fail one — the console
    then says what it can tell without it.
    """
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM held")
            connection.executemany(
                "INSERT INTO held (ticket, reason, detail) VALUES (?, ?, ?)",
                [(ticket, reason, detail) for ticket, (reason, detail) in reasons.items()],
            )
    except db.ERRORS:
        pass


def held() -> dict[str, tuple[str, str]]:
    """What `hold` last wrote: the ticket, and why it waits — see `Board.explain`."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT ticket, reason, detail FROM held").fetchall()
    except db.ERRORS:
        return {}
    return {str(ticket): (str(reason), str(detail)) for ticket, reason, detail in rows}


def rebases(ticket_id: str) -> int:
    """How many times a validated ticket's branch has been replayed to be merged.

    Counted because a base branch can move faster than a replay: a repository
    that takes a merge every ten minutes would otherwise have the runner
    replaying the same pull request all afternoon. Local, like the claims — it
    is the machine doing the replaying that has to know when to stop.
    """
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT count FROM rebases WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return 0
    return int(row[0]) if row else 0


def rebased(ticket_id: str) -> int:
    """One more replay for that ticket; how many that makes."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT INTO rebases (ticket, count) VALUES (?, 1)"
                " ON CONFLICT (ticket) DO UPDATE SET count = count + 1",
                (ticket_id,),
            )
            row = connection.execute(
                "SELECT count FROM rebases WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return 1  # a count nobody could keep is a limit that does not hold, not a crash
    return int(row[0])


def forget_rebases(ticket_id: str) -> None:
    """The ticket has left the validated column: its count starts again from zero."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM rebases WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def wait_for_base(ticket_id: str, base: str, url: str, names: list[str]) -> None:
    """A validated ticket set aside because its base is red, and not it.

    Local, like the replay counts: it is the machine that set the ticket aside
    that looks again, at the top of each pass, whether the base is green.
    """
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO base_waits (ticket, base, url, names) VALUES (?, ?, ?, ?)",
                (ticket_id, base, url, "\n".join(names)),
            )
    except db.ERRORS:
        pass


def waiting_for_base(ticket_id: str) -> tuple[str, str, list[str]] | None:
    """The base, the pull request and the red checks a ticket waits on, or nothing."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT base, url, names FROM base_waits WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return None
    return (
        (str(row[0]), str(row[1]), [name for name in str(row[2]).split("\n") if name])
        if row
        else None
    )


def forget_base_wait(ticket_id: str) -> None:
    """The base is green again, or the ticket left the validated column."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM base_waits WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def hold_billing(account: str, name: str, reason: str) -> bool:
    """An account whose GitHub Actions billing refuses its jobs. Whether it is news.

    True only for the first ticket to find it: the one that says it out loud.
    The others of the same account, in this pass or the next, find it held.
    """
    try:
        with db.transaction() as connection:
            added = connection.execute(
                "INSERT OR IGNORE INTO billing_holds (account, name, reason, since, probed) "
                "VALUES (?, ?, ?, ?, ?)",
                (
                    account,
                    name,
                    reason,
                    datetime.now(UTC).isoformat(timespec="seconds"),
                    time.time(),
                ),
            )
            return bool(added.rowcount)
    except db.ERRORS:
        return False


def billing_holds() -> list[dict[str, Any]]:
    """The accounts held by their billing, oldest first."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT account, name, reason, since, probed FROM billing_holds ORDER BY since"
            ).fetchall()
    except db.ERRORS:
        return []
    return [
        {"account": row[0], "name": row[1], "reason": row[2], "since": row[3], "probed": row[4]}
        for row in rows
    ]


def billing_hold(account: str) -> dict[str, Any] | None:
    """The hold on that account, or nothing when its CI runs."""
    return next((one for one in billing_holds() if one["account"] == account), None)


def billing_probed(account: str, moment: float) -> None:
    """The refused jobs of that account were just asked to run again."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "UPDATE billing_holds SET probed = ? WHERE account = ?", (moment, account)
            )
    except db.ERRORS:
        pass


def lift_billing(account: str) -> None:
    """The account's jobs start again: nothing of it waits any more."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM billing_holds WHERE account = ?", (account,))
    except db.ERRORS:
        pass


def wait_for_billing(ticket_id: str, account: str) -> None:
    """A validated ticket whose merge waits on its account's billing."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO billing_waits (ticket, account, at) VALUES (?, ?, ?)",
                (ticket_id, account, time.time()),
            )
    except db.ERRORS:
        pass


def waiting_for_billing(ticket_id: str) -> str:
    """The account a ticket waits on, or nothing."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT account FROM billing_waits WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return ""
    return str(row[0]) if row else ""


def forget_billing_wait(ticket_id: str) -> None:
    """Its merge no longer waits on the billing: it ran, or it landed."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM billing_waits WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def settle_billing(validated: set[str], older_than: float) -> None:
    """Let go of the waits of tickets no longer validated, and of holds nothing waits on.

    A ticket moved out by hand waits on nothing; an account none of whose
    merges waits is no longer worth a warning. A wait younger than
    `older_than` is kept: the ticket is being moved to validated as it is read.
    """
    try:
        with db.transaction() as connection:
            for (ticket,) in connection.execute(
                "SELECT ticket FROM billing_waits WHERE at < ?", (older_than,)
            ).fetchall():
                if ticket not in validated:
                    connection.execute("DELETE FROM billing_waits WHERE ticket = ?", (ticket,))
            connection.execute(
                "DELETE FROM billing_holds WHERE account NOT IN (SELECT account FROM billing_waits)"
            )
    except db.ERRORS:
        pass


def repair_of(repository: str, base: str) -> str:
    """The ticket opened to repair that base, or nothing."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT ticket FROM base_repairs WHERE repository = ? AND base = ?",
                (repository, base),
            ).fetchone()
    except db.ERRORS:
        return ""
    return str(row[0]) if row else ""


def is_repair(ticket_id: str) -> bool:
    """Was this ticket opened by the runner to repair a red base?"""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT 1 FROM base_repairs WHERE REPLACE(ticket, '-', '') = ?",
                (ticket_id.replace("-", ""),),
            ).fetchone()
    except db.ERRORS:
        return False
    return row is not None


def repairing(repository: str, base: str, ticket_id: str) -> None:
    """Remember the ticket that repairs that base, so that a second is never opened."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO base_repairs (repository, base, ticket) VALUES (?, ?, ?)",
                (repository, base, ticket_id),
            )
    except db.ERRORS:
        pass


def written_up(ticket_id: str) -> bool:
    """Has this ticket's session already been asked for the report it did not write?

    Once a ticket, and never again — see `Execution._write_up`. A table that
    cannot be read answers yes: a second relaunch is a session nobody budgeted,
    a missing one only a ticket blocked a little sooner.
    """
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT 1 FROM write_ups WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return True
    return row is not None


def wrote_up(ticket_id: str) -> None:
    """That ticket's session has been asked for its report: it will not be again."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR IGNORE INTO write_ups (ticket, at) VALUES (?, ?)",
                (ticket_id, datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def to_review(schedule_id: str) -> None:
    """A schedule an MCP client wrote: it waits for a person to read it, then turn it on."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR IGNORE INTO schedules_to_review (schedule, at) VALUES (?, ?)",
                (schedule_id.replace("-", ""), datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def reviewed(schedule_id: str) -> None:
    """That schedule was turned on, or deleted: it is no longer "to review"."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "DELETE FROM schedules_to_review WHERE schedule = ?",
                (schedule_id.replace("-", ""),),
            )
    except db.ERRORS:
        pass


def schedules_to_review() -> set[str]:
    """The schedules an MCP client wrote and nobody has turned on yet."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT schedule FROM schedules_to_review").fetchall()
    except db.ERRORS:
        return set()
    return {row[0] for row in rows}


def switched_kind(ticket_id: str) -> bool:
    """Has this ticket already been made code by the runner, on a session's word?

    Once a ticket — see `Execution._switch_to_code`. A table that cannot be read
    answers yes, as `written_up` does: a switch refused is a ticket blocked on
    its own sentence, a switch repeated is a ticket that can go round forever.
    """
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT 1 FROM kind_switches WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return True
    return row is not None


def switch_kind(ticket_id: str) -> None:
    """That ticket has been made code: a session's `KIND: code` is not read again."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR IGNORE INTO kind_switches (ticket, at) VALUES (?, ?)",
                (ticket_id, datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def network_attempts(ticket_id: str) -> int:
    """How many times a cut network or API has put this ticket back in line."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT attempts FROM network_retries WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return 0
    return int(row[0]) if row else 0


def network_retried(ticket_id: str) -> int:
    """One more retry spent on this ticket: the count it stands at."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT INTO network_retries (ticket, attempts) VALUES (?, 1)"
                " ON CONFLICT(ticket) DO UPDATE SET attempts = attempts + 1",
                (ticket_id,),
            )
    except db.ERRORS:
        return network_attempts(ticket_id)
    return network_attempts(ticket_id)


def forget_network_retries(ticket_id: str) -> None:
    """A session that was not cut: the next cut starts counting from zero."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM network_retries WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def mended(ticket_id: str, head: str) -> bool:
    """Has a session already been sent after the red checks of the ticket's branch at `head`?

    Once a ticket and a head commit, and never again — see `Delivery._mend`.
    A table that cannot be read answers yes, for the reason `written_up` does:
    a second session nobody budgeted costs more than a ticket blocked sooner.
    """
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT 1 FROM mends WHERE ticket = ? AND head = ?", (ticket_id, head)
            ).fetchone()
    except db.ERRORS:
        return True
    return row is not None


def mending(ticket_id: str, head: str) -> None:
    """A session is sent after the red checks of that branch at `head`: not again."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR IGNORE INTO mends (ticket, head, at) VALUES (?, ?, ?)",
                (ticket_id, head, datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def forget_mending(ticket_id: str, head: str) -> None:
    """That repair never ran (no credit left): it may be asked for again."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM mends WHERE ticket = ? AND head = ?", (ticket_id, head))
    except db.ERRORS:
        pass


def reviewed_head(ticket_id: str) -> str:
    """The commit the ticket's pull request was at when it went to review, or "".

    What a validation is a validation *of*: a push that lands after it was read
    is a commit nobody read. Nothing recorded (a ticket that reached review
    before this was kept, a table that cannot be read) is no reason to refuse.
    """
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT head FROM reviewed_heads WHERE ticket = ?", (ticket_id,)
            ).fetchone()
    except db.ERRORS:
        return ""
    return str(row[0]) if row else ""


def reviewing(ticket_id: str, head: str) -> None:
    """The ticket goes to review (or the runner pushed to it) with its branch at `head`."""
    if not head:
        return
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO reviewed_heads (ticket, head, at) VALUES (?, ?, ?)",
                (ticket_id, head, datetime.now(UTC).isoformat(timespec="seconds")),
            )
    except db.ERRORS:
        pass


def ci_rows() -> dict[str, dict[str, Any]]:
    """{ticket id without dashes: what the runner last read of its pull request's checks}.

    What a card is drawn with: read with the list, from here, so that opening
    the board never asks GitHub anything. Empty when the database cannot be
    read — a card without its badge is still a card.
    """
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT ticket, url, head, state, checks, since, asked FROM ci"
            ).fetchall()
    except db.ERRORS:
        return {}
    found: dict[str, dict[str, Any]] = {}
    for ticket, url, head, status, checks, since, asked in rows:
        try:
            listed = json.loads(checks)
        except json.JSONDecodeError:
            listed = []
        found[str(ticket).replace("-", "")] = {
            "url": str(url),
            "head": str(head),
            "state": str(status),
            "checks": listed if isinstance(listed, list) else [],
            "since": float(since),
            "asked": float(asked),
        }
    return found


def keep_ci(ticket_id: str, row: dict[str, Any]) -> None:
    """Write what was read of that ticket's checks, in place of what was there."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO ci (ticket, url, head, state, checks, since, asked) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    ticket_id,
                    row["url"],
                    row["head"],
                    row["state"],
                    json.dumps(row["checks"], ensure_ascii=False),
                    row["since"],
                    row["asked"],
                ),
            )
    except db.ERRORS:
        pass


def drop_ci(ticket_ids: Iterable[str]) -> None:
    """Stop following those tickets: they have left review."""
    try:
        with db.transaction() as connection:
            connection.executemany(
                "DELETE FROM ci WHERE ticket = ?", [(one,) for one in ticket_ids]
            )
    except db.ERRORS:
        pass


def reworks() -> dict[str, tuple[int, bool]]:
    """{ticket id: (how many times its CI was handed back to a session, base red said)}.

    Empty when the database cannot be read: a counter lost is a ticket sent back
    once more, which the limit of the config then stops.
    """
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT ticket, count, base_said FROM reworks").fetchall()
    except db.ERRORS:
        return {}
    return {str(ticket).replace("-", ""): (int(count), bool(said)) for ticket, count, said in rows}


def keep_rework(ticket_id: str, count: int, base_said: bool) -> None:
    """Write the counter of that ticket; zero and nothing said is no row at all."""
    try:
        with db.transaction() as connection:
            if count <= 0 and not base_said:
                connection.execute("DELETE FROM reworks WHERE ticket = ?", (ticket_id,))
            else:
                connection.execute(
                    "INSERT OR REPLACE INTO reworks (ticket, count, base_said) VALUES (?, ?, ?)",
                    (ticket_id, count, int(base_said)),
                )
    except db.ERRORS:
        pass


def review_row(ticket_id: str) -> dict[str, Any] | None:
    """What was read of that ticket's pull request reviews, or None before the first reading."""
    try:
        with db.transaction(immediate=False) as connection:
            found = connection.execute(
                "SELECT url, review_id, comment_id, asked, pending, brief FROM pr_reviews "
                "WHERE ticket = ?",
                (ticket_id,),
            ).fetchone()
    except db.ERRORS:
        return None
    if not found:
        return None
    try:
        pending = json.loads(found[4])
    except ValueError:
        pending = []
    return {
        "url": str(found[0]),
        "review_id": int(found[1]),
        "comment_id": int(found[2]),
        "asked": float(found[3]),
        "pending": pending if isinstance(pending, list) else [],
        "brief": str(found[5]),
    }


def keep_review(ticket_id: str, row: dict[str, Any]) -> None:
    """Write what was read of that ticket's reviews."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT OR REPLACE INTO pr_reviews "
                "(ticket, url, review_id, comment_id, asked, pending, brief) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    ticket_id,
                    row["url"],
                    row["review_id"],
                    row["comment_id"],
                    row["asked"],
                    json.dumps(row["pending"]),
                    row["brief"],
                ),
            )
    except db.ERRORS:
        pass


def drop_review(ticket_id: str) -> None:
    """Forget that ticket's reviews: its pull request is merged."""
    try:
        with db.transaction() as connection:
            connection.execute("DELETE FROM pr_reviews WHERE ticket = ?", (ticket_id,))
    except db.ERRORS:
        pass


def _number(value: object) -> float | None:
    try:
        return None if value is None or value == "" else float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None


def record(entry: dict[str, Any]) -> None:
    """One line of history: the whole entry, and beside it what one sorts and sums on."""
    entry = {"at": datetime.now(UTC).isoformat(timespec="seconds"), **entry}
    with db.transaction() as connection:
        connection.execute(
            "INSERT INTO history"
            " (at, ticket, status, kind, project, seconds, cost_usd, code, entry)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                str(entry.get("at") or ""),
                str(entry.get("id") or ""),
                str(entry.get("status") or ""),
                str(entry.get("kind") or ""),
                str(entry.get("project") or ""),
                _number(entry.get("seconds")),
                _number(entry.get("cost_usd")),
                str(entry.get("code") or ""),
                json.dumps(entry, ensure_ascii=False),
            ),
        )


def record_all(entries: Iterable[dict[str, Any] | None]) -> list[dict[str, Any]]:
    """Record every entry there is, and hand them back as a list.

    A `None` is skipped rather than written: it is what a publication that had
    nothing to do returns, and a history line saying nothing is noise.
    """
    kept = [entry for entry in entries if entry]
    for entry in kept:
        record(entry)
    return kept


def occurred(
    schedule: str,
    outcome: str,
    *,
    ticket: str = "",
    title: str = "",
    reason: str = "",
    run: str = "",
) -> None:
    """One occurrence of a schedule: `born`, `launched`, `skipped` or `failed`.

    Never a reason to fail a pass: the ticket is made whether or not this
    line is kept, and a console that cannot say where a ticket came from is
    better than a schedule that stops making them.
    """
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT INTO occurrences (schedule, at, outcome, ticket, title, reason, run)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    schedule.replace("-", ""),
                    datetime.now(UTC).isoformat(timespec="seconds"),
                    outcome,
                    ticket.replace("-", ""),
                    title,
                    reason,
                    run,
                ),
            )
    except db.ERRORS:
        pass


def take_slot(schedule: str, due: datetime) -> bool:
    """Take the occurrence of a schedule that falls due at `due`: true for the one pass that gets it.

    The key is the schedule and its due moment, so two passes that read the same
    late `Next` at once — the daemon and `ponos run`, the console and `--run` —
    cannot both make its ticket, and neither can a restart that replays it. A
    database that cannot be written answers no: a ticket skipped is cheaper than
    two sessions for the same post.
    """
    try:
        with db.transaction() as connection:
            taken = connection.execute(
                "INSERT OR IGNORE INTO schedule_slots (schedule, due, at) VALUES (?, ?, ?)",
                (
                    schedule.replace("-", ""),
                    due.astimezone(UTC).isoformat(timespec="seconds"),
                    datetime.now(UTC).isoformat(timespec="seconds"),
                ),
            )
            return taken.rowcount == 1
    except db.ERRORS:
        logger.exception("the occurrence of %s could not be taken", schedule)
        return False


def made_since(schedule: str, since: datetime) -> bool:
    """Has a ticket been made for this schedule at or after `since`, closed or not?"""
    try:
        with db.transaction(immediate=False) as connection:
            return (
                connection.execute(
                    "SELECT 1 FROM occurrences WHERE schedule = ?"
                    " AND outcome IN ('born', 'launched') AND at >= ? LIMIT 1",
                    (
                        schedule.replace("-", ""),
                        since.astimezone(UTC).isoformat(timespec="seconds"),
                    ),
                ).fetchone()
                is not None
            )
    except db.ERRORS:
        return False


def schedule_of(ticket: str) -> str:
    """The schedule a ticket was born from, as a page id — "" for one written by hand."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT schedule FROM occurrences WHERE ticket = ? ORDER BY id DESC LIMIT 1",
                (ticket.replace("-", ""),),
            ).fetchone()
    except db.ERRORS:
        return ""
    return str(row[0]) if row else ""


def occurrences(schedule: str) -> list[dict[str, Any]]:
    """Every occurrence of a schedule kept, the latest first."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT at, outcome, ticket, title, reason, run FROM occurrences"
                " WHERE schedule = ? ORDER BY id DESC",
                (schedule.replace("-", ""),),
            ).fetchall()
    except db.ERRORS:
        return []
    return [
        {
            "at": at,
            "outcome": outcome,
            "ticket": ticket,
            "title": title,
            "reason": reason,
            "run": run,
        }
        for at, outcome, ticket, title, reason, run in rows
    ]


def born_of(ticket: str) -> str:
    """The schedule that made a ticket, by its page id, "" when no occurrence names it."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT schedule FROM occurrences WHERE ticket = ? ORDER BY id DESC LIMIT 1",
                (ticket.replace("-", ""),),
            ).fetchone()
    except db.ERRORS:
        return ""
    return str(row[0]) if row else ""


def spend(cost_usd: float, ticket: str = "") -> None:
    """What one session cost, written down the moment it ends.

    Every session the runner starts comes through here — see `Base._paid` —
    whatever becomes of its ticket after: one that names or classifies it, one
    that repairs its CI, one whose report the board never took. The history keeps
    a line per ticket and could not say all of that; this is what the day's
    limit adds up. Nothing to write when the CLI reports no cost. On a
    subscription it reports one all the same, which is not what is billed.

    A write that fails is no longer passed over: swallowed, it left the limit
    adding up a cheaper day than the one paid for, and nobody the wiser. The
    trace goes to ponos.log, and the line to `spending.owed` beside the
    database — a file, because the database is what just refused — which
    `spent_today` counts as it is and `settle_spending` writes down at the next pass
    that can.
    """
    if not cost_usd:
        return
    settle_spending()
    row = (datetime.now(UTC).isoformat(timespec="seconds"), ticket, float(cost_usd))
    try:
        _write_spending([row])
    except db.ERRORS:
        logger.exception(
            "    ! the %.2f $ a session of %s cost could not be written down — kept in %s",
            row[2],
            ticket or "no ticket",
            _owed_path(),
        )
        _owe(row)


def settle_spending() -> list[tuple[str, str, float]]:
    """Write down what `spend` could not, and hand back what is still owed.

    Under a lock on the file, so that two sessions ending together neither
    write a line twice nor lose one written while the other was settling. The
    file is emptied, never removed: whoever waits on its lock holds this inode.
    """
    path = _owed_path()
    try:
        handle = open(path, "r+", encoding="utf-8")  # noqa: SIM115
    except FileNotFoundError:
        return []
    except OSError:
        logger.exception("    ! cannot read %s: the sessions it holds are not counted", path)
        return []
    try:
        with handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            rows = _owed_rows(handle.read())
            if not rows:
                return []
            try:
                _write_spending(rows)
            except db.ERRORS:
                logger.exception(
                    "    ! %d session cost(s) still not written down — kept in %s", len(rows), path
                )
                return rows
            handle.seek(0)
            handle.truncate()
            return []
    except OSError:
        logger.exception("    ! cannot settle %s: the sessions it holds stay owed", path)
        return []


def _owed_path() -> Path:
    return state_dir() / "spending.owed"


def _owed_rows(text: str) -> list[tuple[str, str, float]]:
    rows = []
    for line in text.splitlines():
        try:
            at, ticket, cost = json.loads(line)
            rows.append((str(at), str(ticket), float(cost)))
        except (ValueError, TypeError):
            continue
    return rows


def _owe(row: tuple[str, str, float]) -> None:
    """Add `row` to `spending.owed`, under the lock `settle_spending` takes."""
    path = _owed_path()
    try:
        disk.private_dir(path.parent)
        with open(path, "a+", encoding="utf-8", opener=disk.opener()) as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            handle.write(json.dumps(row) + "\n")
    except OSError:
        logger.exception("    ! cannot keep %s either: this session's cost is lost", path)


def _write_spending(rows: list[tuple[str, str, float]]) -> None:
    with db.transaction() as connection:
        connection.executemany("INSERT INTO spending (at, ticket, cost_usd) VALUES (?, ?, ?)", rows)


def spent_today() -> float:
    """What the sessions have cost since local midnight — see `spend`.

    A session is written down when it ends, so one still in flight is not in
    the figure yet: the daily limit is read where a session is about to
    *start*, and one that began under it is left to finish. What could not be
    written down yet is counted all the same, from `spending.owed`.
    """
    midnight = datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
    since = midnight.astimezone(UTC).isoformat(timespec="seconds")
    owed = sum(cost for at, _, cost in settle_spending() if at >= since)
    try:
        with db.transaction(immediate=False) as connection:
            (total,) = connection.execute(
                "SELECT COALESCE(SUM(cost_usd), 0) FROM spending WHERE at >= ?", (since,)
            ).fetchone()
    except db.ERRORS:
        logger.exception(
            "    ! what was spent today cannot be read: the limit counts only what is owed"
        )
        return owed
    return float(total or 0.0) + owed


def spending_between(since: datetime, until: datetime) -> list[tuple[datetime, float]]:
    """`(when, cost)` of every session written down from `since` up to `until`."""
    bounds = [moment.astimezone(UTC).isoformat(timespec="seconds") for moment in (since, until)]
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT at, cost_usd FROM spending WHERE at >= ? AND at < ?", bounds
        ).fetchall()
    return [(datetime.fromisoformat(str(at)), float(cost)) for at, cost in rows]


def spent_by_project(since: datetime) -> list[tuple[str, int, float]]:
    """What the sessions ended since `since` cost, project by project, the dearest first.

    `(project, sessions, cost)`; a session of no project is filed under "".
    """
    stamp = since.astimezone(UTC).isoformat(timespec="seconds")
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT project, COUNT(*), COALESCE(SUM(cost_usd), 0) FROM history"
            " WHERE at >= ? GROUP BY project ORDER BY 3 DESC, 1",
            (stamp,),
        ).fetchall()
    return [(str(project or ""), int(count), float(total or 0.0)) for project, count, total in rows]


def between(start: datetime, end: datetime) -> list[dict[str, Any]]:
    """The history lines written from `start` up to, not including, `end`, oldest first."""
    first = start.astimezone(UTC).isoformat(timespec="seconds")
    last = end.astimezone(UTC).isoformat(timespec="seconds")
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT entry FROM history WHERE at >= ? AND at < ? ORDER BY id", (first, last)
        ).fetchall()
    entries = []
    for (raw,) in rows:
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if isinstance(entry, dict):
            entries.append(entry)
    return entries


def claim_digest(period: str) -> bool:
    """Take the digest of a period: True for the one pass that did, False for the rest."""
    with db.transaction() as connection:
        taken = connection.execute(
            "INSERT OR IGNORE INTO digests (period, at) VALUES (?, ?)",
            (period, datetime.now(UTC).isoformat(timespec="seconds")),
        )
    return taken.rowcount > 0


def release_digest(period: str) -> None:
    """Give a period's digest back, because no channel took it: the next pass tries again."""
    with db.transaction() as connection:
        connection.execute("DELETE FROM digests WHERE period = ?", (period,))


def causes(ticket: str = "") -> dict[str, str]:
    """{ticket id without dashes: the cause it last stopped on}, from the history.

    What a card falls back on when the board has no « Blocage » column to read
    it from. Empty when the database cannot be read: a card without its badge
    is still a card. One ticket's only when `ticket` is given, asked of the
    index on the lines that carry a code rather than read off the whole
    history — under either form of its id, as a line may have kept the dashes.
    """
    query = "SELECT ticket, code FROM history WHERE code != ''"
    values: tuple[str, ...] = ()
    if ticket:
        key = ticket.replace("-", "")
        query += " AND ticket IN (?, ?)"
        values = (key, f"{key[:8]}-{key[8:12]}-{key[12:16]}-{key[16:20]}-{key[20:]}")
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(query + " ORDER BY id", values).fetchall()
    except db.ERRORS:
        return {}
    return {str(ticket).replace("-", ""): str(code) for ticket, code in rows}


def totals() -> tuple[int, float]:
    """`(handled, spend)`: every outcome the history holds, and what they cost.

    Asked of the columns, never of the lines: the header reads it after every
    turn of the chat, and decoding the whole history for a count and a sum
    cost tens of milliseconds a time — and capped both at the lines decoded.
    """
    with db.transaction(immediate=False) as connection:
        (handled, spend) = connection.execute(
            "SELECT COUNT(*), COALESCE(SUM(cost_usd), 0) FROM history"
        ).fetchone()
    return int(handled), float(spend)


def history(limit: int = 20) -> list[dict[str, Any]]:
    """The last `limit` entries, oldest first."""
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT entry FROM history ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    entries = []
    for (raw,) in reversed(rows):
        try:
            entries.append(json.loads(raw))
        except json.JSONDecodeError:
            continue
    return entries


def outcomes() -> list[dict[str, Any]]:
    """Every line of history, oldest first, cut down to what the statistics count.

    Read off the columns rather than decoded line by line: the statistics
    want the whole history at every call, and `json.loads` on each of
    thousands of lines is most of what reading it costs. The two keys with no
    column of their own are asked of the line only where they can matter — a
    merge on a line that ended done, a reason on a stop that has no code — and
    only of a line that parses: a broken one still counts by its columns.
    """
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT ticket, at, status, kind, cost_usd, seconds, code,"
            " CASE WHEN status = 'done' AND json_valid(entry)"
            " THEN json_extract(entry, '$.merged') END,"
            " CASE WHEN code = '' AND status IN ('blocked', 'failed') AND json_valid(entry)"
            " THEN json_extract(entry, '$.reason') END"
            " FROM history ORDER BY id"
        ).fetchall()
    keys = ("id", "at", "status", "kind", "cost_usd", "seconds", "code", "merged", "reason")
    return [dict(zip(keys, row, strict=True)) for row in rows]


def lines(after: str, before: str) -> list[dict[str, Any]]:
    """The history lines written from `after` (included) to `before` (excluded), oldest first.

    Both are ISO timestamps in UTC, the form `at` is written in, so the window
    is asked of the column's index rather than read off the whole history. A
    line that does not parse still counts by its columns, with `at`, `id`,
    `status`, `project`, `seconds` and `cost_usd` — the spending export lists
    every session, whatever became of its detail.
    """
    with db.transaction(immediate=False) as connection:
        rows = connection.execute(
            "SELECT at, ticket, status, project, seconds, cost_usd, entry FROM history"
            " WHERE at >= ? AND at < ? ORDER BY id",
            (after, before),
        ).fetchall()
    found = []
    for at, ticket, status, project, seconds, cost, raw in rows:
        entry: dict[str, Any] = {
            "at": at,
            "id": ticket,
            "status": status,
            "project": project,
            "seconds": seconds,
            "cost_usd": cost,
        }
        try:
            decoded = json.loads(raw)
        except json.JSONDecodeError:
            decoded = {}
        found.append({**entry, **decoded} if isinstance(decoded, dict) else entry)
    return found


def prune_logs(days: int) -> int:
    """Drop session logs older than `days`. Zero keeps everything.

    A session log is a few hundred kilobytes and one is written per ticket; at
    a ten-second cadence that adds up quietly. The comment keeps the
    summary either way, and the transcript lives in ~/.claude/projects.
    """
    if days <= 0:
        return 0
    cutoff = time.time() - days * 86400
    removed = 0
    for path in logs_dir().glob("*"):
        try:
            if path.is_file() and path.stat().st_mtime < cutoff:
                path.unlink()
                removed += 1
        except OSError:
            continue
    return removed


def prune_records(days: int) -> int:
    """Drop what `ponos.db` keeps row by row past `days`, as `prune_logs` does
    the files. Zero keeps everything. Returns how many rows went.

    The steps of a run copy its log line by line, so they go when the log
    would: the run itself stays — its outcome, its cost and its cause are what
    the history and the statistics count. The sync journal, the MCP calls and
    the transitions that are over are a trail, read for the last few entries;
    a transition still to run, or running, is work and is kept whatever its age.
    """
    if days <= 0:
        return 0
    cutoff = datetime.fromtimestamp(time.time() - days * 86400, UTC).isoformat(timespec="seconds")
    with db.transaction() as connection:
        removed = sum(
            connection.execute(statement, (cutoff,)).rowcount
            for statement in (
                "DELETE FROM steps WHERE run IN"
                " (SELECT id FROM runs WHERE COALESCE(ended_at, started_at) < ?)",
                "DELETE FROM sync_journal WHERE at < ?",
                "DELETE FROM mcp_calls WHERE at < ?",
                "DELETE FROM transitions WHERE state NOT IN ('pending', 'running')"
                " AND COALESCE(NULLIF(ended_at, ''), seen_at) < ?",
            )
        )
    db.compact()
    return removed


def log_file(short: str) -> Path:
    """One log per session, named by the ticket's short id (see `short_id`)."""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    return logs_dir() / f"{stamp}-{short}.jsonl"
