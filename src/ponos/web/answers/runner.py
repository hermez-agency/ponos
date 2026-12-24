"""The runner: its places, its upgrade, its runs, logs and activity."""

from __future__ import annotations

from typing import Any, Literal

from .base import Shape, UpgradePhase, omitted
from .board import Words
from .conversation import ChatDefaults

# -- the runner ----------------------------------------------------------------


class Running(Shape):
    """A session in flight: the ticket it belongs to (its short id), and its log."""

    source: str
    log: str


class RunningCommit(Shape):
    """The commit the console runs: its full hash, its date, its subject."""

    commit: str
    date: str
    subject: str


class UpgradeProgress(Shape):
    """An update's progress, as the stream carries it."""

    phase: UpgradePhase
    detail: str
    """What it waits for while `waiting`; the version being installed while `installing`."""
    error: str
    target: str
    """The version being installed, or the one the console came back on."""
    log: list[str]
    log_path: str


class Upgrade(UpgradeProgress):
    """What the version at the top right knows: whether a newer one waits, and where to read about
    it."""

    available: bool
    current: str
    """The installed commit and the newest one, both short."""
    latest: str
    tag: str
    """The release the newest one is, on the release channel."""
    behind: int
    """How many commits behind the newest one, and their subjects, newest first."""
    commits: list[str]
    notes: str
    """The release notes, or the commits in between."""
    automatic: bool
    """Whether the console can install it itself; `manual` says why not."""
    manual: str
    command: str
    """What to type instead."""


class Place(Shape):
    """One of the daemon's places, and what holds it."""

    ticket: str
    title: str
    project: str
    kind: str
    """`ticket`, `publication`, `replies` or `session` — a session nobody carries on."""
    since: float


class ProjectPlaces(Shape):
    name: str
    busy: int
    limit: int


class Waiting(Shape):
    """A ticket of the queue, and why it waits."""

    ticket: str
    title: str
    project: str
    why: str
    """`places`, `project`, `after`, `date`, `credits`, `reserve` or `paused`."""
    detail: str


class Places(Shape):
    """The daemon's places — taken, free, per project — and its queue."""

    width: int
    per_project: int
    free: int
    busy: list[Place]
    projects: list[ProjectPlaces]
    queue: list[Waiting]


class Launched(Shape):
    """What « Run now » came to: `started`, `full` (no place free) or `refused`."""

    status: str
    message: str


class RunnerPause(Shape):
    """Ponos paused as a whole — see pause.py."""

    since: str
    """When it was paused, ISO 8601 with its offset."""
    by: str
    """Who paused it: an account's name, `terminal`, an MCP client — or ""."""
    until: str
    """When it resumes on its own, ISO 8601 with its offset; "" for a resume by hand."""
    mode: str
    """`drain`: the sessions in flight go on to their end; `now`: they were paused too."""
    stopped: list[str]
    """The tickets the pause stopped in flight, put back in Ready by the resume."""


class DesktopBlocked(Shape):
    """A blocked ticket, as the desktop app's menu lists it."""

    id: str
    public_id: str
    title: str
    why: Words
    """The block's label — empty words when the runner wrote no cause."""


class Desktop(Shape):
    """What the desktop app's icon says — see `web/desktop.py`."""

    state: Literal["stopped", "blocked", "working", "idle"]
    """The most pressing first: the daemon not running, a ticket blocked, one in progress."""
    daemon: str
    """`running`, or why it is not — `RunnerState.daemon`'s word."""
    running: int
    """How many tickets are in progress."""
    blocked: list[DesktopBlocked]


class Halt(Shape):
    """Whether Ponos is paused, and how many ready tickets wait for it."""

    pause: RunnerPause | None
    ready: int


class RunnerState(Shape):
    daemon: str
    """`running`, or why it is not: `stopped`, `disabled`, `failed`, `not installed`…"""
    running: bool
    """Whether anything is in flight: a place taken, or a session written down."""
    places: Places
    sessions: list[Running]
    """The sessions in flight, read from their logs by the server."""
    credits: float
    """When the credits come back, in seconds since the epoch — 0 while there are some."""
    credits_at: str
    """The same moment, as a clock reads it."""
    budget: float
    """`budget.daily_usd` once it is spent — 0 while there is room, or no limit."""
    budget_spent: float
    """What the sessions have cost since midnight."""
    pause: RunnerPause | None
    """Ponos paused as a whole, or None while it works."""
    workspace_root: str
    interval_seconds: int
    model: str
    permission_mode: str
    claude: bool
    version: str
    """The release number and the commit it runs, `0.1.0+1a2b3c4` — or the number alone."""
    commit: RunningCommit = omitted()
    """The commit `version` names, for its tooltip — empty outside a git checkout."""
    update: str
    upgrade: Upgrade = omitted()
    """The update the version offers, and how far one is — see `web/upgrade.py`."""
    spend: float
    handled: int
    chat: ChatDefaults
    commands: list[str]
    busy: bool


class Step(Shape):
    """A line of a session: the tool it used, and what it used it on — or, `said`, what the agent
    wrote."""

    label: str
    detail: str
    said: bool = omitted()
    position: int = omitted()
    """Where the step stands in its run, and when — only on a step read from the journal."""
    at: str = omitted()
    forkable: bool = omitted()
    """Whether a new session can start from this step — see `forks.py`."""


class Run(Shape):
    """One run of a ticket, as the local journal keeps it — see `journal.py`."""

    id: int
    ticket: str
    title: str
    kind: str
    project: str
    agent: str
    session: str
    log: str
    started_at: str
    ended_at: str | None
    """Null while the run is going on — or when it was killed before it could say."""
    status: str | None
    """`done`, `blocked`, `failed`, `waiting` or `validated`."""
    reason: str
    cost_usd: float | None
    steps: int
    model: str = omitted()
    """What the run was asked to run on, and what its session said it ran on."""
    effort: str = omitted()
    """The `--effort` its session was started with, empty when none was."""
    reported: str = omitted()
    model_label: str = omitted()
    """Whichever of the two is known, with its version — « Opus 5.6 » — or as
    `provider/model` when it names none."""
    parent: int | None = omitted()
    """The run this one started again from, at its step `parent_position` — see `forks.py`."""
    parent_position: int | None = omitted()


class Runs(Shape):
    runs: list[Run]


class Forked(Shape):
    """A new session asked for, from one step of a run: the ticket goes back to ready."""

    ticket: str
    run: int
    position: int
    status: str
    """The status the ticket goes to, as the board spells it."""


class RunSteps(Shape):
    """A page of a run's steps. `more`: there are older ones than the first here."""

    run: int
    count: int
    steps: list[Step]
    more: bool
    ended: bool


class LogEntry(Shape):
    """One session log on disk, as `/api/logs` lists it."""

    name: str
    ticket: str
    at: float
    size: int


class Logs(Shape):
    logs: list[LogEntry]


class LogSteps(Shape):
    """One session log, read as steps."""

    name: str
    count: int
    steps: list[Step]


class History(Shape):
    """The last lines of `ponos history`, newest first.

    Each is the entry a pass recorded — a run, a merge, a ticket a schedule made
    — and its keys are its kind's: `at`, `id` and `status` on every one.
    """

    entries: list[dict[str, Any]]


class ActivityEvent(Shape):
    """One thing that happened, as the journal of activities tells it.

    `type` says what; `actor` who ("runner" for Ponos itself, a name for a
    person, "" when nobody is named); `detail` the few facts the sentence is
    made of — a status's `from` and `to`, a session's `seconds`, `cost` and
    `reason`, a pull request's `url`, a vault entry's `name`. Never a value of
    the vault. `ticket` is the ticket's id, `public_id` the one said out loud.
    """

    id: str
    at: str
    type: str
    ticket: str
    public_id: str
    title: str
    project: str
    actor: str
    detail: dict[str, Any]


class Activity(Shape):
    """One page of the journal of activities, the most recent first."""

    events: list[ActivityEvent]
    total: int
    page: int
    per_page: int


class ServiceLog(Shape):
    """The end of `ponos.log`, masked: what `ponos logs --service` prints."""

    path: str
    lines: list[str]
