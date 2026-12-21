"""The goals."""

from __future__ import annotations

from .base import Shape, omitted

# -- goals ---------------------------------------------------------------------


class GoalTicket(Shape):
    id: str
    short: str
    public_id: str = omitted()
    title: str
    column: str
    """The key of the board's column it stands in, as `Goal.tickets` counts it."""


class GoalSchedule(Shape):
    id: str
    name: str
    active: bool


class Goal(Shape):
    """One row of the goals database, and how far its tickets have gone."""

    id: str
    name: str
    url: str
    description: str
    """The row's own columns, as written on the board — empty where it has none."""
    criterion: str
    due: str
    status: str
    active: bool
    """Whether its status says it is still worked toward (`goals.ACTIVE`, or none): only those are
    offered to a ticket that does not already serve it."""
    priority: int | None
    """A score from 0 to 100, a select's word read as its score — none where the cell is empty."""
    projects: list[str]
    """The names of the projects it is for."""
    project_ids: list[str] = omitted()
    """Those projects' page ids, as the form sends them back."""
    tickets: dict[str, int]
    """How many of the tickets pointing at it are in each column, by the column's key — counted
    from the board, not read off a rollup. A column with none is not a key."""
    linked: list[GoalTicket] = omitted()
    """The tickets pointing at it, as the form lists them and its page draws them."""
    recurrences: list[GoalSchedule] = omitted()
    """The schedules whose tickets serve it, as its page lists them."""


class Goals(Shape):
    goals: list[Goal]
    statuses: list[str]
    """The options of the goals' status column, in the database's order."""
    configured: bool
    """Whether the workspace has a goals database at all."""


class GoalNamed(Shape):
    id: str
    name: str


class GoalTicketFailed(Shape):
    id: str
    error: str
    """Why the board refused to point that ticket at the goal, or to release it."""


class GoalSaved(Shape):
    id: str
    written: list[str]
    """The tickets pointed at the goal, or released from it, by this save — none when the form did
    not send its tickets."""
    failed: list[GoalTicketFailed]
    """Those the board refused, each with why: the others were written all the same."""


class GoalCreated(GoalSaved):
    name: str


class TicketProject(Shape):
    id: str
    project: str
    """The project's id, whatever the request named it by."""
    project_name: str
    status: str
    """The ticket's column afterwards: ready when it was asked to run again."""


class TicketGoal(Shape):
    id: str
    goal_id: str
    """Empty when the ticket now serves none."""
