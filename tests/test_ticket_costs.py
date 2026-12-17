"""`scripts/ticket_costs.py`: the figure the site quotes, read off a `ponos.db`."""

from __future__ import annotations

import importlib.util
import sqlite3
import tempfile
from datetime import date
from pathlib import Path
from types import ModuleType

from support import ROOT, case


def _script() -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        "ticket_costs_script", ROOT / "scripts" / "ticket_costs.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _board(location: Path, runs: list[tuple[str, str, float | None]]) -> None:
    """A journal of (ticket, ended_at, cost) — the columns `journal.ended` reads, and no more."""
    connection = sqlite3.connect(location)
    connection.execute(
        "CREATE TABLE runs (id INTEGER PRIMARY KEY, ticket TEXT, project TEXT DEFAULT '',"
        " kind TEXT DEFAULT 'code', subtype TEXT DEFAULT '', model TEXT DEFAULT '',"
        " reported TEXT DEFAULT '', started_at TEXT, ended_at TEXT, cost_usd REAL)"
    )
    connection.executemany(
        "INSERT INTO runs (ticket, started_at, ended_at, cost_usd) VALUES (?, ?, ?, ?)",
        [(ticket, ended, ended, cost) for ticket, ended, cost in runs],
    )
    connection.commit()
    connection.close()


@case
def a_ticket_is_its_runs_added_up_and_the_cut_leaves_out_what_came_after() -> None:
    """The site's median is the console's tickets: one bill a ticket, a free one left out."""
    script = _script()
    with tempfile.TemporaryDirectory() as scratch:
        location = Path(scratch) / "ponos.db"
        _board(
            location,
            [
                ("a", "2026-10-05T10:00:00+00:00", 1.0),
                ("a", "2026-10-06T10:00:00+00:00", 2.0),  # taken again: one bill of 3
                ("b", "2026-10-07T10:00:00+00:00", 1.0),
                ("c", "2026-10-08T10:00:00+00:00", 5.0),
                ("d", "2026-10-09T10:00:00+00:00", None),  # no cost reported: not free
                ("e", "2026-12-17T00:00:00+00:00", 100.0),  # on the cut: after it
            ],
        )
        found = script.summary(script.runs(location, date(2026, 12, 17)))
        everything = script.summary(script.runs(location))
    assert found is not None and everything is not None
    assert found["tickets"] == 3 and found["median"] == 3.0
    assert (found["cheapest"], found["dearest"], found["total"]) == (1.0, 5.0, 9.0)
    assert (found["first"], found["last"]) == ("2026-10-05", "2026-10-09")
    assert everything["tickets"] == 4 and everything["dearest"] == 100.0
