#!/usr/bin/env python3
"""What a ticket costs in Claude, read off a `ponos.db` — the figure the site quotes.

    python3 scripts/ticket_costs.py --until 2026-12-17      # the site's figure
    python3 scripts/ticket_costs.py --db path/to/ponos.db   # someone else's board

The home page's « What it costs » gives a median and a range taken from our own
tickets. A number on a public page that nobody can find again is an advert, so
it is printed by this script, from the file the console reads, and the page says
the date and the method beside it.

**The console's own definition, not one of ours.** A ticket is what
`estimates.tickets` makes of the journal: its runs added up — one stopped on a
question and taken again is one bill —, and a ticket none of whose runs reported
a cost left out rather than counted free. The query is `journal.ended`'s,
cut at `--until`; the file is opened read-only, never through `db.connect`, which
would migrate it.

**The middle, and both tails.** The median is what a ticket usually costs; the
10th and 90th centiles are the range, the one ticket in ten past either end being
left out of it rather than hidden — the cheapest and dearest are printed too.

**What the CLI reports, at API prices.** That is what `cost_usd` holds: on a
subscription it is what the same sessions would have cost through an API key,
not what was charged.
"""

from __future__ import annotations

import argparse
import sqlite3
import statistics
import sys
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from ponos import db, estimates  # noqa: E402

# journal.ended's query: the same columns, in the same order.
_QUERY = (
    "SELECT ticket, project, kind, subtype, COALESCE(NULLIF(reported, ''), model, ''),"
    " started_at, ended_at, cost_usd FROM runs WHERE ended_at IS NOT NULL ORDER BY id"
)
_KEYS = ("ticket", "project", "kind", "subtype", "model", "started_at", "ended_at", "cost_usd")


def _moment(text: object) -> datetime | None:
    try:
        moment = datetime.fromisoformat(str(text))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def runs(location: Path, until: date | None = None) -> list[dict[str, Any]]:
    """The ended runs of the file at `location`, those ended before `until` (UTC midnight)."""
    connection = sqlite3.connect(f"file:{location}?mode=ro", uri=True)
    try:
        rows = connection.execute(_QUERY).fetchall()
    finally:
        connection.close()
    found = [dict(zip(_KEYS, row, strict=True)) for row in rows]
    if until is None:
        return found
    cut = datetime(until.year, until.month, until.day, tzinfo=UTC)
    return [run for run in found if (ended := _moment(run["ended_at"])) and ended < cut]


def summary(ended: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The figures the site quotes, for these runs — None when fewer than two tickets were paid for."""
    costs = sorted(one.cost for one in estimates.tickets(ended))
    if len(costs) < 2:
        return None
    tenths = statistics.quantiles(costs, n=10, method="inclusive")
    starts = sorted(m for run in ended if (m := _moment(run["started_at"])))
    return {
        "tickets": len(costs),
        "first": starts[0].date().isoformat() if starts else "",
        "last": max(m for run in ended if (m := _moment(run["ended_at"]))).date().isoformat(),
        "median": round(statistics.median(costs), 2),
        "p10": round(tenths[0], 2),
        "p90": round(tenths[-1], 2),
        "cheapest": round(costs[0], 2),
        "dearest": round(costs[-1], 2),
        "total": round(sum(costs), 2),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--db", type=Path, default=None, help="the ponos.db to read (yours)")
    parser.add_argument(
        "--until",
        type=date.fromisoformat,
        default=None,
        help="leave out runs ended on or after this day (UTC)",
    )
    arguments = parser.parse_args(argv)
    location = arguments.db or db.path()
    if not location.is_file():
        print(f"no database at {location}", file=sys.stderr)
        return 1
    found = summary(runs(location, arguments.until))
    if found is None:
        print("fewer than two tickets reported a cost", file=sys.stderr)
        return 1
    print(f"tickets   {found['tickets']}  (runs from {found['first']} to {found['last']})")
    print(f"median    ${found['median']:.2f}")
    print(f"range     ${found['p10']:.2f} – ${found['p90']:.2f}  (10th – 90th centile)")
    print(f"extremes  ${found['cheapest']:.2f} – ${found['dearest']:.2f}")
    print(f"total     ${found['total']:.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
