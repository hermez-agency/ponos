"""What the spending limits should be, read off what was really spent.

No limit is what a fresh installation has, and a loop that paid for a session
after another went unnoticed for want of one. Saying "set a limit" is no help
to somebody who does not know what a day costs them, so a figure is proposed:
the highest ordinary day of the last thirty, with some headroom.

"Ordinary" is the point. The day a loop ran away is the very day a limit is
there to stop, so it cannot be what the limit is measured on: days far above
the others are set aside first, by Tukey's fence (a quarter of the days would
have to be runaways to move it). Days nothing was spent are not counted
either — a day Ponos was off says nothing about a working one — and today is
left out, being unfinished.

The amounts are the ones the CLI reports, which on a subscription are not
what is billed: see `state.spend`.
"""

from __future__ import annotations

import math
import statistics
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta

from . import state

WINDOW_DAYS = 30
# Fewer days with spending than this, and no figure is better than a guess.
MIN_DAYS = 5
# The headroom over the highest ordinary day, and what the figure is rounded up to.
MARGIN = 1.2
STEP_USD = 5
# The share of the daily limit past which you are told it is coming.
NEAR = 0.8


@dataclass(frozen=True)
class Proposal:
    daily_usd: float
    days: int
    """The ordinary days counted."""
    discarded: int
    """The days set aside, above `fence`."""
    highest: float
    """The highest ordinary day."""
    fence: float


def from_days(totals: list[float]) -> Proposal | None:
    """The limit to propose for days that cost `totals`, or None for too few of them."""
    spent = [total for total in totals if total > 0]
    if len(spent) < MIN_DAYS:
        return None
    first, _, third = statistics.quantiles(spent, n=4, method="inclusive")
    # Never below twice the third quartile: days all alike leave no spread, and
    # a day a dollar above the others is not a runaway.
    fence = max(third + 1.5 * (third - first), 2 * third)
    ordinary = [total for total in spent if total <= fence]
    highest = max(ordinary)
    # Rounded to the cent first: 100 × 1.2 must not climb a step on its last bit.
    daily = math.ceil(round(highest * MARGIN, 2) / STEP_USD) * STEP_USD
    return Proposal(float(daily), len(ordinary), len(spent) - len(ordinary), highest, fence)


def proposal(now: datetime | None = None) -> Proposal | None:
    """`from_days` over the `WINDOW_DAYS` local days before today."""
    midnight = (now or datetime.now()).astimezone().replace(hour=0, minute=0, second=0)
    since = midnight - timedelta(days=WINDOW_DAYS)
    days: defaultdict[object, float] = defaultdict(float)
    for at, cost in state.spending_between(since, midnight):
        days[at.astimezone().date()] += cost
    return from_days(list(days.values()))
