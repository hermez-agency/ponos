"""The decisions a ticket waits for."""

from __future__ import annotations

from typing import Literal

from .base import ColumnKey, Shape, omitted
from .board import Check, Moved, PreviewShot

# -- decisions -----------------------------------------------------------------


class Solution(Shape):
    """One thing a card waiting on you offers — see `decisions.py`."""

    key: str
    column: ColumnKey
    """The column the ticket goes to."""
    needs: Literal["", "text", "note", "model", "titles"]
    """What it needs before it can be done: nothing, words, a note, a model, titles."""
    text: str
    """The option's own words, or an instruction ready to edit."""
    number: int
    """The option it is, from 1, for the session's options and points to check."""
    label: str
    """The choice in the runner's words, as the ticket will be told it."""
    tried: int = 0
    """« Rebase, resolve and fix »: how many times it was asked for already, without a merge."""
    spent: bool = False
    """« Rebase, resolve and fix »: tried as often as it may be — offered, and refused."""


class Question(Shape):
    ask: str
    mode: Literal["yes-no", "choice", "free"]
    options: list[str]


class Checks(Shape):
    state: Literal["passed", "failed", "pending", "none", "unknown"]
    link: str
    listed: list[Check]


class ChangedFile(Shape):
    """A file a pull request touches, and by how many lines."""

    path: str
    additions: int
    deletions: int


class Decision(Shape):
    """Why a blocked ticket waits, or what a ticket in review brought back.

    `category` to `model` are a blocked ticket's; `summary` to `caveats`, a
    reviewed one's.
    """

    id: str
    column: Literal["blocked", "review"]
    solutions: list[Solution]
    category: str = omitted()
    declared: bool = omitted()
    """Whether the session named the category, rather than its words giving it away."""
    reported: bool = omitted()
    """Whether a run said anything at all: a ticket set aside by hand did not."""
    reason: str = omitted()
    done: str = omitted()
    detail: str = omitted()
    profile: str = omitted()
    """A browser block's profile — see profiles.py — empty for every other stop."""
    url: str = omitted()
    """The address of the page that stopped a browser block."""
    question: Question | None = omitted()
    model: str = omitted()
    summary: str = omitted()
    facts: str = omitted()
    pull_request: str = omitted()
    checks: Checks = omitted()
    files: list[ChangedFile] = omitted()
    """What the pull request touches, as GitHub says it when the panel opens."""
    previews: list[PreviewShot] = omitted()
    """The before/after captures of the ticket's pages, when it has any."""
    caveats: list[str] = omitted()


class Decided(Moved):
    """What a decision did: the move, and what was said or made on the way."""

    column: ColumnKey
    told: list[str]
    """The lines written on the ticket, after the one that says who relayed them."""
    created: list[str]
    """The tickets it made, by their page ids."""
