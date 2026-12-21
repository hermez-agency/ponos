"""The installation's health."""

from __future__ import annotations

from typing import Literal

from .base import Shape

# -- the installation's health -------------------------------------------------


class HealthFix(Shape):
    """A fix Ponos can make itself — always asked for before it is made."""

    action: str
    label: str
    confirm: str
    missing: str
    target: str


class HealthNote(Shape):
    name: str
    said: list[str]


class HealthCheck(Shape):
    """One check of `health.py`: a sentence with `{{name}}` holes, and the params that fill them."""

    code: str
    group: Literal["board", "github", "claude", "projects", "machine", "settings"]
    state: Literal["ok", "warn", "error", "info"]
    """`info` is a setting said rather than judged: `ponos doctor`'s grey line, left off the band."""
    title: str
    said: str
    params: dict[str, str]
    cause: str
    steps: list[str]
    url: str
    evidence: str
    """What a tool printed, quoted — never translated."""
    notes: list[HealthNote]
    """What each name in a list is worth: “Agent” and the sentences about it."""
    fix: HealthFix | None


class HealthReport(Shape):
    """What is wrong with the installation, checked now — the band over the dashboard."""

    checks: list[HealthCheck]
    problems: int
    checked_at: str


class HealthFixed(HealthReport):
    """The report again, once a fix was made."""

    done: str
    """What the fix did."""
