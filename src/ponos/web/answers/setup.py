"""The first connection."""

from __future__ import annotations

from typing import Literal

from .base import ColumnKey, Shape, omitted
from .conversation import Named


class SetupState(Shape):
    """What the first connection's page needs before it draws a step."""

    claimed: bool
    """Somebody already said how this console is opened: the account step is done."""
    signed_in: bool
    code: bool
    """The first connection comes from outside this machine and has to give the code."""
    code_drawn: bool
    """The console drew a code when it started — without one, outside is refused."""
    container: bool
    version: str


SetupHealth = Literal["ok", "missing", "error"]


class Provisioned(Shape):
    """What a step that builds something did, line by line, and what it could not."""

    steps: list[tuple[str, str]]
    """Each a kind — `created`, `kept` — and the sentence that says it."""
    problem: str


class Claimed(Provisioned):
    """The first connection made: the browser that made it is signed in as `email`."""

    email: str


class Checked(Shape):
    """A check of the first connection: does it work, and who, or why not."""

    ok: bool
    said: str


class ProviderChecked(Checked):
    command: str = omitted()
    """For the CLI only: what to run in a terminal to sign it in."""
    installed: bool = omitted()
    """For the CLI only: is `claude` on the PATH at all."""
    install: str = omitted()
    """For the CLI only: what to run in a terminal to install it."""
    kept: str = omitted()
    """For the CLI only: the provider left in use while nobody is signed in, empty for none."""


class ClaudeLogin(Checked):
    command: str
    """What to run in a terminal to sign it in."""
    installed: bool
    """Is `claude` on the PATH at all — else `install` comes before `command`."""
    install: str
    """What to run in a terminal to install it."""


class SetupProvider(Shape):
    state: SetupHealth
    provider: Literal["cli", "api_key", "openrouter"]
    """The provider in use: the one the file names, else the one it behaved as."""
    stated: str
    """The one the file names, empty for none."""
    account: str
    key: str
    """The key, masked: its first and last letters."""
    route_sessions: bool
    said: str


class SetupModel(Shape):
    state: SetupHealth
    model: str
    auto: bool
    said: str


class SetupBoard(Shape):
    state: SetupHealth
    tickets: int | None
    """Null when the board could not be counted."""
    said: str


class SetupGithub(Shape):
    """Which GitHub account a pull request would be opened as — or why none."""

    state: SetupHealth
    account: str
    via: Literal["token", "app", "GH_TOKEN", "gh"]
    said: str
    command: str
    create_url: str
    """Where GitHub makes a personal access token."""


class SetupProjects(Shape):
    state: SetupHealth
    root: str
    repositories: int
    known: int | None
    """How many projects are on the board, null when they could not be read."""


class SetupContext(Shape):
    """The standing context, which nobody has to write: said, never held against anybody."""

    written: bool


class SetupChannels(Shape):
    state: SetupHealth
    active: list[str]


class SetupEnvironment(Shape):
    state: SetupHealth
    container: bool
    version: str


class Need(Shape):
    """One thing the machine needs, and the command that installs it when it is missing."""

    name: str
    ok: bool
    required: bool
    said: str
    fix: str


class SetupMachine(Shape):
    """git, Claude Code and its sign-in, the disk — what `doctor` checks under Tools."""

    state: SetupHealth
    needs: list[Need]


class SetupSummary(Shape):
    """What the installation amounts to: one entry per thing that has to work."""

    machine: SetupMachine
    provider: SetupProvider
    model: SetupModel
    board: SetupBoard
    github: SetupGithub
    projects: SetupProjects
    context: SetupContext
    channels: SetupChannels
    environment: SetupEnvironment


class Repository(Shape):
    name: str
    path: str
    remote: str


class ProjectChoices(Shape):
    """The repositories this machine already has, and the projects already on the board."""

    root: str
    said: str
    repositories: list[Repository]
    projects: list[Named]


class Demo(Shape):
    """Where the demonstration ticket stands, and — once its run ended badly — why."""

    id: str
    title: str
    url: str
    column: ColumnKey
    status: str
    progress: str
    running: bool
    code: int | None
    """The run's exit code, null while it runs or when it was not started here."""
    said: str
    cause: str
    """The known reason the session cannot start, in English; empty when none is known."""
    command: str
    """What mends `cause`, as it is typed in a terminal; empty when nothing does."""


class Doctor(Shape):
    """`ponos doctor`, as the terminal prints it."""

    code: int
    text: str


class ChannelCheck(Shape):
    name: str
    ok: bool
    said: str


class ChannelsProvisioned(Provisioned):
    channels: list[ChannelCheck]
