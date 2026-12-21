"""The bell, the push devices and Orca."""

from __future__ import annotations

from typing import Literal

from .base import Shape

# -- the bell ------------------------------------------------------------------


class Notification(Shape):
    id: int
    kind: Literal["question", "review", "ci", "failed", "blocked"]
    ticket: str
    title: str
    at: str
    read: bool
    count: int
    """How many times the ticket rang for this kind: one line says them all."""


class Bell(Shape):
    """The bell as the stream says it — a state, replayed to every tab that connects."""

    items: list[Notification]
    """One per ticket, by what it rang for last."""
    unread: int
    """Tickets waiting, not notifications."""


class PushDevice(Shape):
    """A browser the bell is pushed to — see `push.py`."""

    endpoint: str
    label: str
    """What the browser said it was when it subscribed: "Android", "iPhone"…"""
    who: str
    """The account that subscribed it, "" for the console's own sign-in."""
    created: str


class Push(Shape):
    """What a browser needs to subscribe to the bell, and who already did."""

    available: bool
    """Whether this installation can send a push at all: `cryptography` is installed."""
    key: str
    """The console's public key, the browser's `applicationServerKey` — "" when not available."""
    devices: list[PushDevice]


class PushSent(Shape):
    status: int
    """What the push service answered: 201 when it took the message, 0 when it did not answer."""


class Orca(Shape):
    """The GNOME screen reader as it really is — see `orca.py`."""

    state: Literal["on", "off", "unavailable"]
    """`unavailable` without GNOME, `gsettings` or `orca`: the page hides its switch."""
    service: str
    """`systemctl --user is-active orca.service`; "" where unavailable."""
    startup: str
    """`systemctl --user is-enabled orca.service`; "" where unavailable."""
    leased: bool
    """Whether a session that drives the desktop is running: Orca is given back when it ends."""
