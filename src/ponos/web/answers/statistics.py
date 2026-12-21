"""The statistics."""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from .base import ColumnKey, Shape, omitted
from .board import Block, Subtype

# -- statistics ----------------------------------------------------------------


class StatisticsDay(Shape):
    """One day of the statistics page. `open` is what was still open that evening, `cost` what was
    spent since the period began."""

    day: str
    created: int
    closed: int
    open: int
    cost: float


class Totals(Shape):
    open: int
    closed: int
    created: int
    cost: float


class StatusCount(Shape):
    key: ColumnKey
    count: int


class ProjectCount(Shape):
    name: str
    count: int


class Dated(Shape):
    history: int
    edited: int


class Week(Shape):
    week: str
    counts: dict[str, int]


class BlockCount(Block):
    count: int


class Blocks(Shape):
    total: int
    weeks: list[Week]
    causes: list[BlockCount]


class SubtypeCount(Subtype):
    count: int
    cost: float | None
    duration: float | None


class Subtypes(Shape):
    total: int
    weeks: list[Week]
    subtypes: list[SubtypeCount]


class VersionCount(Shape):
    version: str
    """« Opus 5.6 » — see `models.version_label`; "" when no model was recorded."""
    runs: int
    cost: float | None
    """The median cost of one run; null when none reported one."""
    duration: float | None
    """The median duration of one run, in minutes."""
    tickets: int
    retaken: int
    """Of those tickets, the ones where a run of this version was followed by another."""
    blocked: int
    """Of those tickets, the ones where a run of this version ended blocked or failed."""


class MadeCell(Shape):
    """One count of tickets created: a type and a sub-type key, "" for none of them."""

    kind: str
    subtype: str
    project: str
    count: int


class MadeBucket(MadeCell):
    bucket: str


class Made(Shape):
    """The tickets created, as cells: by day or by week (named by its Monday), and for the period
    before."""

    unit: Literal["day", "week"]
    buckets: list[str]
    cells: list[MadeBucket]
    before: list[MadeCell]


class Statistics(Shape):
    """The statistics of one period — `web/statistics.py`."""

    start: str = Field(alias="from")
    to: str
    totals: Totals
    days: list[StatisticsDay]
    statuses: list[StatusCount]
    """The tickets created in the period, by the column they are in now."""
    projects: list[ProjectCount]
    """The same tickets, by project; "" for a ticket with none."""
    dated: Dated
    """How many closings the runner's history dated, and how many the page's last edit had to."""
    average: float | None
    """What a ticket closed in the period cost in all; null when none was."""
    blocks: Blocks = omitted()
    """The stops of the period: by week (named by its Monday), and by cause, the commonest first."""
    subtypes: Subtypes = omitted()
    """The code tickets closed in the period: by week and by sub-type, with what one of each
    took."""
    versions: list[VersionCount] = omitted()
    """The runs ended in the period, by model version, the most used first."""
    made: Made = omitted()
    """The tickets created in the period, by bucket, type, sub-type and project — see
    `lib/made.ts`."""
