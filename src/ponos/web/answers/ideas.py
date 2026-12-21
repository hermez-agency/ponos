"""The ideas."""

from __future__ import annotations

from typing import Literal

from .base import IdeaStatus, Shape, omitted

# -- ideas ---------------------------------------------------------------------


class IdeaAuthor(Shape):
    """Who wrote an idea, or last changed it: Ponos, or a person by the name and picture they had
    then."""

    kind: Literal["ponos", "human"]
    name: str
    """Empty when the console could not tell who it was talking to."""
    avatar: str


class Edited(Shape):
    name: str
    avatar: str
    at: str


class Idea(Shape):
    """One idea, Ponos's or written by hand, as `/api/ideas` says it."""

    id: int
    scope: Literal["global", "project"]
    project: str
    """The project it was proposed for; empty for the workspace's."""
    kind: Literal["ticket", "project"]
    category: Literal["", "ux", "feature", "security", "technical"]
    """What the idea is about — exactly one of them, or "" for one nobody sorted."""
    score: int | None
    """Relevance out of 100; null for an idea not scored (yet)."""
    score_reason: str
    """The line that says why it has that score."""
    score_error: str
    """Why the last attempt to score it gave nothing; empty when none failed."""
    scoring: bool
    """Whether the light model is scoring it now: the pill says "…"."""
    title: str
    description: str
    where: str
    done: list[str]
    out: list[str]
    status: IdeaStatus
    ticket: str
    """The draft it became once kept."""
    created: str
    """The project it created when it was the idea of one."""
    decided_at: str | None
    created_at: str
    changed_at: str
    """When its status last changed, whichever way."""
    origin: Literal["ponos", "manual"]
    author: IdeaAuthor
    edited: Edited | None
    """The last person who reworded it; null when nobody has."""


class StatusCounts(Shape):
    proposed: int
    kept: int
    discarded: int
    ticket: int


class IdeaList(Shape):
    """Every idea of one scope, and how many are in each status."""

    scope: Literal["global", "project", "all"]
    project: str
    ideas: list[Idea]
    counts: StatusCounts


class Ideas(Shape):
    """The ideas of one scope: the pile, the last decisions, and whether one can be taken back."""

    scope: Literal["global", "project"]
    project: str
    ideas: list[Idea]
    decided: list[Idea]
    undo: Idea | None


class Unscored(Shape):
    """The ideas with no score, and what scoring them may cost at most."""

    count: int
    calls: int
    """One call a scope and twenty ideas, each of them capped."""
    ceiling_usd: float
    model: str
    running: bool
    """Whether a pass is scoring them now."""


class Found(Shape):
    """What asking for a batch brought back."""

    ideas: list[Idea]
    error: str


class Undone(Shape):
    """The last decision taken back: the idea proposed again, and what it had been."""

    idea: Idea
    was: IdeaStatus


class IdeasSettings(Shape):
    """The keys of `[runner]` that say how ideas are found on their own, as the dialog has them."""

    schedule: str
    at: str
    day: str
    every_hours: int
    cron: str
    scope: str
    workspace: bool
    per_batch: int
    skip_above: int
    budget_usd: float
    notify: bool
    model: str


class IdeasProject(Shape):
    """A project in the dialog's list, and whether a pass covers it."""

    id: str
    name: str
    enabled: bool
    own: bool | None
    """The project's own word, None when the file speaks for it."""


class IdeasSkipped(Shape):
    name: str
    reason: str


class IdeasLastPass(Shape):
    at: str
    found: int
    cost_usd: float
    projects: int
    skipped: list[IdeasSkipped]
    error: str


class IdeasPlan(Shape):
    """When ideas are found on their own, for which projects, and how the last pass went."""

    settings: IdeasSettings
    projects: list[IdeasProject]
    problem: str
    """Why the schedule cannot fire; empty when it can, or is off."""
    next: str
    last: IdeasLastPass | None
    running: bool
    timezone: str
    saved: list[str] = omitted()
    """The keys a save wrote, in the answer to one."""
