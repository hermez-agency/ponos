"""What repeats: the schedules and their runs."""

from __future__ import annotations

from typing import Literal

from .base import ColumnKey, Shape, omitted
from .board import Choice
from .statistics import StatusCount
from .workflows import WorkflowRunSummary

# -- schedules -----------------------------------------------------------------


class ScheduleTicketBrief(Shape):
    """One ticket a schedule made, as its row in the list names it."""

    id: str
    public_id: str
    title: str
    column: str
    outcome: Literal["done", "blocked", "failed", "cancelled", "running"]
    """How it ended: done, waiting for an answer, stopped on an error, given up — or not yet."""
    created: str


class Schedule(Shape):
    """One row of the Schedules database: a recipe for a ticket, and how often it is born."""

    id: str
    name: str
    url: str
    cadence: str
    """"Hourly" | "Daily" | "Weekly" | "Monthly", or empty where nobody picked one."""
    at: str
    day: str
    active: bool
    next: str
    """When the next ticket is due, and when the last one was made. Empty for "never yet"."""
    last: str
    ticket: str
    """The ticket the last occurrence made, addressed as the board addresses one."""
    project: str
    """The project's name, when the server already knew it; the page it points at, always."""
    project_id: str
    model: str
    effort: str = omitted()
    """The effort its tickets are born with, empty for the default; never `max`."""
    priority: int | None
    """A score from 0 to 100, null when the schedule says none: its tickets are born at 50."""
    type: str = omitted()
    """What its tickets are born as, by their keys — `code`, `bug` — empty to let them be
    guessed."""
    subtype: str = omitted()
    on: str = omitted()
    """The `On` prompt each ticket is born with, empty for none."""
    validation: str = omitted()
    """Their Force validated: empty inherits the project's, `forced` or `free` decides."""
    goal: str = omitted()
    """The name of the goal its tickets serve, empty for none."""
    goal_id: str = omitted()
    goal_lost: bool = omitted()
    """It points at a goal that is deleted or over: its tickets are born without one."""
    problem: str
    """What stops this schedule being acted on, in the words `doctor` prints."""
    review: bool
    """Written by an MCP client and not yet turned on: the console asks for a read."""
    unreviewed: bool = omitted()
    """Its tickets are validated without waiting for anybody: its own Review, or the project's."""
    latest: ScheduleTicketBrief | None = omitted()
    """The last ticket it made, as the board the console holds says it — absent before one."""
    waiting: ScheduleTicketBrief | None = omitted()
    """One of its tickets blocked on a question for you — absent when none is."""
    month_cost: float = omitted()
    """What the tickets it made this month cost, added up."""
    workflow: str = omitted()
    """The workflow it launches instead of making a ticket; empty, it makes a ticket."""
    workflow_name: str = omitted()
    workflow_lost: bool = omitted()
    """It points at a workflow that is deleted: it launches nothing."""
    last_run: WorkflowRunSummary = omitted()
    """The last execution it launched."""


class ScheduleDetail(Schedule):
    """One schedule opened: the row, and its page body — the brief of every ticket it makes."""

    body: str


class ScheduleSaved(Shape):
    id: str


class ScheduleNamed(Shape):
    """A schedule created, or taken off the board: its row, and what it was called."""

    id: str
    name: str


class ScheduleLaunched(Shape):
    """What a schedule launched by hand made: a ticket, or an execution of its workflow."""

    ticket: str
    """Empty for a workflow."""
    title: str
    run: str = omitted()
    """The execution, for a schedule that launches a workflow."""


class ScheduleChoices(Shape):
    type: list[Choice] = omitted()
    subtype: list[Choice] = omitted()


class IdeasCalendar(Shape):
    """The scheduled search for ideas, as the recurrences' calendar draws it: read only."""

    active: bool
    next: str
    """The next pass, ISO 8601 to the minute; empty when none is due."""
    last: str
    upcoming: list[str]
    """The passes to come, the next ones first."""


class Schedules(Shape):
    enabled: bool
    """`runner.schedule`: off, and nothing is born however the rows are ticked."""
    database: bool
    """Whether the workspace has a Schedules database at all."""
    timezone: str = omitted()
    """The zone the hours are said in (the runner's), for the calendar to lay them out in; empty
    when unknown."""
    schedules: list[Schedule]
    choices: ScheduleChoices = omitted()
    """What the form offers for the type and the sub-type: only the columns the database has."""
    ideas_pass: IdeasCalendar


class ScheduleTicket(Shape):
    """One ticket a schedule made, as its page lists it."""

    id: str
    short: str
    public_id: str = omitted()
    title: str
    url: str
    status: str
    column: ColumnKey
    created: str
    cost: float | None
    duration: float | None
    """In minutes, as on a card."""
    pull_request: str
    linked: Literal["recorded", "title"]
    """How it is known to be this schedule's: by its id, or by its title and its date alone —
    see `web/lineage.py`."""


class ScheduleRun(Shape):
    """One occurrence of a schedule: the ticket it made, or why it made none."""

    at: str
    outcome: Literal["born", "launched", "skipped", "failed"]
    ticket: str
    """The ticket made, "" where none was."""
    title: str
    reason: str
    """Why no ticket was made, in the runner's words."""
    run: str = omitted()
    """The execution it launched, for a schedule that launches a workflow."""
    column: ColumnKey | Literal[""]
    """Where that ticket is now, "" where there is none or it left the board."""
    inferred: bool
    """Said from a ticket born before the runner kept its passes, rather than recorded."""


class ScheduleTotals(Shape):
    tickets: int
    cost: float
    average_cost: float | None
    """Over the tickets that have a cost; null when none has."""
    average_duration: float | None
    """In minutes, over the tickets that have a duration."""
    success: float | None
    """Done over done, failed and cancelled — from 0 to 1, null while none has finished."""


class ScheduleWeek(Shape):
    week: str
    """Its Monday."""
    tickets: int
    done: int
    open: int
    cost: float


class ScheduleActivity(Shape):
    """What one schedule made — `web/lineage.py`."""

    tickets: list[ScheduleTicket]
    """The newest first."""
    runs: list[ScheduleRun]
    """The newest first."""
    statuses: list[StatusCount]
    totals: ScheduleTotals
    weeks: list[ScheduleWeek]
    since: str
    """When the runner began keeping this schedule's passes; "" when it has kept none."""
    matched: int
    """How many tickets were attached by their title alone."""
