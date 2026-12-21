"""The Machine page and the MCP servers — see machine.py."""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from .base import Shape, omitted

# -- the Machine page — see machine.py -------------------------------------------


class MachineProfile(Shape):
    """A browser profile of `[browsers]`, and who holds it."""

    name: str
    identity: str
    holder: Literal["", "session", "person"]
    """"" when nobody holds it."""
    ticket: str
    """The ticket whose session holds it."""
    who: str
    """The person who holds it."""
    since: str


class MachineOpening(Shape):
    """One door opened: who, when, from where."""

    at: str
    who: str
    door: Literal["desktop", "terminal"]
    address: str
    profile: str


class MachineState(Shape):
    """What the Machine page is drawn from."""

    desktop: bool
    """Whether there is a desktop to show: the container's screen, or `[machine] desktop`."""
    terminal: bool
    second_factor: bool
    """Whether a TOTP code is asked before a door opens."""
    reachable: bool
    """Whether this request comes from this machine or the tailnet, where the doors open."""
    address: str
    """The address this request comes from, as the console reads it."""
    profiles: list[MachineProfile]
    openings: list[MachineOpening]
    """The latest openings, newest first."""


class MachinePass(Shape):
    """What a confirmed door gets: the pass its WebSocket carries, good once, for a minute."""

    pass_: str = Field(alias="pass")


class MachineUnblocking(Shape):
    """A ticket being unblocked on the machine: the desktop's pass, and what to get past there."""

    pass_: str = Field(alias="pass")
    profile: str
    """The browser profile opened on the desktop, held by you until « I'm done » or « Cancel »."""
    url: str
    """The page that stopped the session, which the profile was opened at."""
    reason: str
    """Why the session stopped, as it said it."""
    ask: str
    """What it asked of you, if it asked something."""
    minutes: int
    """How long the profile stays yours once the panel is closed: `[machine] unblock_minutes`."""
    keep_seconds: int
    """How often the open panel says so, for the profile to stay yours."""


class McpServer(Shape):
    """One MCP server Claude Code holds, as `claude mcp list` says it."""

    name: str
    target: str
    state: Literal["ok", "auth", "error"]


class McpServers(Shape):
    available: bool
    failed: bool
    servers: list[McpServer]


class McpTest(Shape):
    """The answer of the connection test: `code` says why it failed, the page says what to do."""

    ok: bool
    code: str
    status: int
    seen: str = omitted()
