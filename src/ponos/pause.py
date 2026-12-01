"""Ponos told to stop working, as a whole: a file, so that it outlives the daemon.

A ticket can be paused (`ponos stop`, the console's button) and the daemon can
be switched off (`ponos service off`) — but the second takes the console and the
tailnet down with it, and what people want on the eve of a demo, at the end of
a month's budget or before a week away is the board still there and nothing
moving on it. So the pause is a state of its own, kept in the state directory
rather than in the daemon's memory: a daemon restarted by `ponos service on`,
by an update or by a reboot reads it again and stays paused.

**What it holds back, and what it does not.** Everything that starts a session
or touches a repository's base: the queue, the publications, the merges of the
validated column, the « On » prompts, the answers to comments, a merge forced
at the end of a session, a scheduled search for ideas. Not what only writes on
the board: a recurrence still makes its ticket at its hour — it waits in Ready
for the resume, rather than a week away losing the weekly article — a waiting
ticket whose moment has come still moves to Ready, a merged pull request still
closes its ticket. And not the console's chat, which somebody started by hand.

**Two modes.** `drain` lets the sessions in flight finish and starts nothing
new; `now` pauses each of them too, by the console's own path (`_stop`: the
worktree saved on its branch, the ticket in Paused, a comment). Those tickets
are written down here (`stopped`), and put back in Ready by the resume — and
only those: a ticket somebody paused by hand stays where they put it.

**An end, or none.** `until` is a moment, as `ponos schedule` reads one
(later.py); the daemon resumes on its own once it has passed (`expired`). Read
past its end, a pause is no pause at all (`current`), so that nothing stays
held for the seconds before the daemon notices.

Written by the console, the CLI and the daemon, read by all three: two
processes, one small file, written whole (`disk.write_atomic`). A file nobody
can read is taken for no pause — a runner that stops for good on a torn file
would be worse than one that goes on.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field, replace
from datetime import datetime
from pathlib import Path
from typing import Any

from . import disk, later, timestamps
from .config import state_dir

# Let the sessions in flight finish; or pause them too.
DRAIN = "drain"
NOW = "now"
MODES = (DRAIN, NOW)


@dataclass(frozen=True)
class Pause:
    """Ponos paused: since when, by whom, until when ("" for a resume by hand), and how."""

    since: str
    by: str = ""
    until: str = ""
    mode: str = DRAIN
    stopped: tuple[str, ...] = field(default_factory=tuple)

    def ends(self) -> datetime | None:
        return timestamps.parse(self.until) if self.until else None

    def over(self, now: datetime | None = None) -> bool:
        """Whether its end has passed."""
        end = self.ends()
        return end is not None and end <= (now or datetime.now().astimezone())

    def as_dict(self) -> dict[str, Any]:
        return {**asdict(self), "stopped": list(self.stopped)}


def path() -> Path:
    return state_dir() / "pause.json"


def read() -> Pause | None:
    """The pause written down, over or not; None when there is none (or none readable)."""
    try:
        said = json.loads(path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(said, dict) or not said.get("since"):
        return None
    mode = str(said.get("mode") or DRAIN)
    return Pause(
        since=str(said["since"]),
        by=str(said.get("by") or ""),
        until=str(said.get("until") or ""),
        mode=mode if mode in MODES else DRAIN,
        stopped=tuple(str(one) for one in said.get("stopped") or () if one),
    )


def current(now: datetime | None = None) -> Pause | None:
    """The pause in force: None when there is none, or when its end has passed."""
    held = read()
    return None if held is None or held.over(now) else held


def expired(now: datetime | None = None) -> Pause | None:
    """The pause whose end has passed, still written down: the daemon's to end."""
    held = read()
    return held if held is not None and held.over(now) else None


def _keep(held: Pause) -> None:
    target = path()
    target.parent.mkdir(parents=True, exist_ok=True)
    disk.write_atomic(target, json.dumps(held.as_dict(), ensure_ascii=False))


def until_of(text: str, now: datetime | None = None) -> str:
    """An end as somebody typed it — "+1h", "demain 9h", an ISO date — or "" for none.

    `ValueError`, in words a person can act on, for one nobody can read or one
    already past — `later.written`'s refusals.
    """
    return later.written(text, now)


def begin(mode: str, until: str = "", by: str = "", now: datetime | None = None) -> Pause:
    """Pause Ponos, or change the pause in force: its mode and its end, the rest kept.

    `until` is read as `until_of` reads it. Pausing again an hour later is
    changing the end, not starting another pause: `since` and the tickets
    already stopped are kept.
    """
    if mode not in MODES:
        raise ValueError(f"unknown mode “{mode}” — {' or '.join(MODES)}")
    moment = (now or datetime.now()).astimezone()
    end = until_of(until, moment)
    held = current(moment)
    fresh = (
        replace(held, mode=mode, until=end, by=by or held.by)
        if held is not None
        else Pause(since=moment.isoformat(timespec="seconds"), by=by, until=end, mode=mode)
    )
    _keep(fresh)
    return fresh


def stopped(tickets: list[str]) -> None:
    """Tickets the pause stopped in flight: put back in Ready by the resume."""
    held = read()
    if held is None or not tickets:
        return
    known = list(held.stopped)
    known += [ticket for ticket in tickets if ticket not in known]
    _keep(replace(held, stopped=tuple(known)))


def end() -> Pause | None:
    """Take the pause away; what it was, or None when there was none to take."""
    held = read()
    try:
        path().unlink()
    except FileNotFoundError:
        return None
    except OSError:
        return None
    return held
