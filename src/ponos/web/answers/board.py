"""The board: its tickets, their columns, and what moving one answers."""

from __future__ import annotations

from typing import Literal

from .base import ColumnKey, Shape, omitted
from .projects import Picture
from .workflows import TicketWorkflowRun


class Words(Shape):
    en: str
    fr: str


class Block(Shape):
    """Why a ticket stopped, as `blocks.py` describes it — its words in both languages."""

    code: str
    family: Literal["merge", "session", "infrastructure", "question", "access"]
    """The family the cause belongs to, drawn with its icon."""
    who: Literal["ponos", "user", "external"]
    """Who has to move: Ponos, you, or something outside both."""
    action: Literal["retry", "answer", "clean", "base-ci", "open-pr"]
    """What a stopped card offers: run it again, answer, clean, the base's CI, the pull request."""
    policy: str
    """What the runner may do on its own: `retry:n`, `wait-base`, `wait-billing` or `ask`."""
    fix: bool
    """Whether « Rebase, resolve and fix » is offered for it — see `blocks.FIXABLE`."""
    label: Words
    help: Words


class Check(Shape):
    name: str
    bucket: str
    link: str


class Ci(Shape):
    """A pull request's checks as the runner last read them: stored, never fetched with the
    board."""

    state: Literal["pending", "passed", "failed"]
    label: str
    """The board's word for it (« en cours », « réussi », « erreur »)."""
    checks: list[Check]
    """`gh pr checks` buckets: pass, fail, pending, skipping, cancel."""
    link: str
    """GitHub's page listing the checks."""
    retries: int
    """How many times Ponos put the ticket back in ready for this CI or a conflict."""
    limit: int
    """`review.ci_retries`: how many it may."""


class Held(Shape):
    reason: str
    detail: str


class Phase(Shape):
    """What a ticket in progress is going through, as the runner last wrote it — see
    `state.enter`."""

    key: Literal[
        "starting", "session", "rebase", "review", "local-ci", "checks", "repair", "resolve"
    ]
    detail: str
    """The base for a rebase or a resolution, the model of a self-review, the command for the
    local CI, the pull request for its checks or their repair."""
    since: str
    """When it began, ISO 8601 in UTC."""


class WorkTime(Shape):
    """`worktime` on a ticket: how long Ponos worked on it — see `worktime.py`."""

    work: float
    """Seconds of work, as of the moment the ticket was read."""
    paused: float
    """Seconds waited on a question, a block or credit."""
    sessions: int
    running: bool
    """Whether a session is working on it now: the clock goes."""
    pause: Literal["", "question", "blocked", "credit"]
    """Why the clock is stopped, if it is: `question`, `blocked` or `credit`."""


class Estimate(Shape):
    """What a ticket is likely to cost and take, from the tickets like it that ran — see
    `estimates.py`."""

    cost: float
    """The median cost, in dollars."""
    cost_high: float
    """The 80th centile of the cost: one ticket in five went past it."""
    seconds: float
    """The median duration."""
    seconds_high: float
    """The 80th centile of the duration."""
    tickets: int
    """How many tickets it stands on: never fewer than `estimates.LEAST`."""
    basis: Literal["subtype", "project", "type"]
    """What they share with this one: project, type, sub-type and model; project and type; the
    type alone."""


class Estimated(Shape):
    estimate: Estimate | None
    """Null without enough tickets to compare with."""


class Awaited(Shape):
    """A ticket another one comes after (« Après »), and where it stands — see `dependencies.py`."""

    id: str
    public_id: str
    """`PON-36`, empty for a ticket numbered by nobody."""
    title: str
    column: ColumnKey


class Ticket(Shape):
    id: str
    short: str
    public_id: str
    """The id said out loud, `PON-142` — empty for a ticket numbered by nobody."""
    title: str
    url: str
    status: str
    column: ColumnKey
    project: str
    project_id: str = omitted()
    """The project's page id, empty for a ticket without one."""
    project_icon: Picture = omitted()
    """The project's icon, as `Project.icon` is: emoji, image or empty."""
    goal: str = omitted()
    """The name of the goal it serves, empty for a ticket that serves none — see `goals.py`."""
    goal_id: str = omitted()
    """That goal's page id, empty with it."""
    kind: str
    """The project's kind of work, `code` or `document`."""
    type: str
    """The ticket's own type, as the board spells it: Code, Writing, External action…"""
    priority: int | None
    """A score from 0 to 100, an empty cell read as 50; null on a board without the column."""
    model: str
    model_label: str = omitted()
    """`model` as `provider/model` — claude/haiku, deepseek/r1 — said by `models.label`."""
    effort: str = omitted()
    """How hard its next session thinks — `low` to `max` — empty for Claude Code's default."""
    progress: str
    runner: str
    pull_request: str
    session: str
    session_link: str
    cost: float | None
    duration: float | None
    scheduled: str
    after: list[Awaited] = omitted()
    """The tickets it waits for, in their order, each with its column: finished when done or
    validated. A ticket named that is not there any more is left out."""
    created: str
    edited: str
    """The page's `last_edited_time`: when a done ticket closed, where the runner's history does
    not say."""
    sync: Literal["pending", "failed", "conflict"] = omitted()
    """A move that has not reached the board: on its way, refused, or not made
    because the ticket had been changed meanwhile — see `web/board.py`."""
    sync_error: str = omitted()
    """Why, when it is not on its way."""
    sync_status: str = omitted()
    """The status the move was to."""
    held: Held = omitted()
    """On a ready card only: why it is still there — see `held` in `web/board.py`."""
    block: Block | None = omitted()
    """On a blocked or failed card only: why it stopped — see `blocks.py`."""
    ci: Ci | None = omitted()
    """In review with a pull request that has checks only: where they stand — see `ci.py`."""
    phase: Phase | None = omitted()
    """In progress only: what it is going through now, and since when — null when the runner
    wrote nothing about it."""
    subtype: str = omitted()
    """A code ticket's sub-type, by its key — `bug`, `docs` — or empty: see `subtypes.py`."""
    worktime: WorkTime | None = omitted()
    """How long Ponos worked on it, the clock stopped while it waited — null when no run was made:
    see `worktime.py`."""
    estimate: Estimate | None = omitted()
    """On a ready or draft ticket only: what it is likely to cost and take — null without enough
    history."""
    excerpt: str = omitted()
    """The first lines of its result, in plain words — empty before one: see results.py."""


class Origin(Shape):
    """The schedule that made a ticket — see `lineage.origin`."""

    id: str
    name: str
    exists: bool
    """False once the schedule was deleted: its name is then all that is left."""


class ModelInUse(Shape):
    label: str
    full: str
    default: bool
    ran: bool
    """Whether a session has run on it; false while it is only the one a first session would take."""


class Earlier(Shape):
    """What the last pass wrote on a card that has left the column it was written for."""

    said: str
    at: str
    """When that pass ended, as the journal has it — empty when it has no run."""


class TicketDetail(Ticket):
    """A ticket, with the page under it: the brief, the report, the notes between."""

    content: str
    """The page's blocks, flattened the way the runner reads them."""
    mission: str
    """The page's first part, the one a session is told — see ticket_page.py."""
    result: str
    """What the ticket delivers — the post, the report, the summary of a change: its
    last version, empty before a session rendered one. See results.py."""
    results: list[ResultVersion]
    """Every version of the result, the newest first."""
    journal: str
    """« What was done »: the last session's report, then the history — empty before any session."""
    branch: str = omitted()
    """The branch its work was left on, found by the ticket's short id; left out for a ticket that never ran, or whose clone is not on this disk."""
    model_in_use: ModelInUse = omitted()
    """The model it runs on: the last session's own word, then the column, then the defaults."""
    schedule: Origin = omitted()
    """The schedule it was born of, left out for a ticket no schedule made."""
    workflow_runs: list[TicketWorkflowRun] = omitted()
    """The executions launched from it, the latest first — left out when there is none."""
    on: str = omitted()
    """The prompt run at every change of the ticket's status, empty for none."""
    validation: str = omitted()
    """Its own Force validated: empty to inherit the project's or the global one, `forced`, or
    `free` (waits for the review whatever they say)."""
    validation_inherited: str = omitted()
    """What it inherits: `project` or `global` when that validates it without a review, empty when
    it waits for one."""
    previews: list[PreviewShot] = omitted()
    """The before/after captures of its pages, empty when none were taken."""
    earlier: Earlier = omitted()
    """On a ready or draft ticket only: the line its card no longer draws — see `_notes`."""


class Subtype(Shape):
    """One sub-type of a code ticket, whole, as the board sends the table of them."""

    key: str
    option: str
    """How the board writes it: « Amélioration », « Sécurité »."""
    label: str
    """The developers' word — « Feature », « Security » — shown as it is in
    every language: a sub-type is never translated, see `SUBTYPES` in subtypes.py."""
    commit: str
    """The prefix of its commits: `fix`, `feat`…"""
    changelog: str
    """Its CHANGELOG section, empty for none."""


class Column(Shape):
    key: ColumnKey
    name: str


class Choice(Shape):
    value: str
    label: str


class GoalChoice(Choice):
    projects: list[str]
    """The page ids of the projects the goal is for: the form puts the chosen project's first."""


class TicketChoices(Shape):
    type: list[Choice] = omitted()
    model: list[Choice] = omitted()
    effort: list[Choice] = omitted()
    subtype: list[Choice] = omitted()
    goal: list[GoalChoice] = omitted()
    """The goals a new ticket may serve: only on a board with the column, and goals still worked
    toward to point at."""


class Board(Shape):
    tickets: list[Ticket]
    validates: bool = omitted(alias="validate")
    """Whether this board has a `validated` column the runner would honour."""
    cancel: bool = omitted()
    """Whether this board has a `cancelled` column to give a ticket up in."""
    columns: list[Column]
    choices: TicketChoices = omitted()
    """What a new ticket may be given beside its title, for the columns this
    board has: a column it lacks is not a key here."""
    priority: bool = omitted()
    """Whether this board has a priority column to write a score in."""
    plan: bool = omitted()
    """Whether this board has a « Plan d'abord » checkbox to tick on a new ticket."""
    subtypes: list[Subtype] = omitted()
    """The sub-types of a code ticket, in the order they are offered."""
    model: str = omitted()
    """What a ticket with no model of its own runs on: `runner.model`, empty for Claude Code's
    own."""
    places: int = omitted()
    """How many tickets the runner takes at once: `runner.max_concurrent`, what the
    column of work in flight is counted against."""
    version: int = omitted()
    """Which board the stream sent, for the changes that follow it."""
    hidden: dict[str, int] = omitted()
    """How many tickets of each closed column `GET /api/board` left out — only its latest are
    answered; `?closed=all` answers them all."""


class Changed(Shape):
    after: str
    ticket: Ticket


class BoardChanges(Shape):
    """What moved on the board since version `base`, as the stream sends it."""

    base: int
    version: int
    changed: list[Changed]
    """Changed or new, each with the ticket it now follows (`""`: the first)."""
    removed: list[str]


class Transition(Shape):
    """One change of status met on a ticket that carries an « On » prompt, and what running it
    did."""

    id: int
    old: str
    new: str
    depth: int
    """How many generations of tickets created by an execution it is below a person's."""
    state: str
    """`pending`, `running`, `ok`, `failed` or `skipped`."""
    seen_at: str
    started_at: str
    ended_at: str
    cost_usd: float | None
    seconds: float | None
    session: str
    result: str
    """What the session said, or why it did not run."""


class Transitions(Shape):
    transitions: list[Transition]


class TicketCreated(Shape):
    """A ticket written on the board: its page, and the title it was given."""

    id: str
    title: str


class TicketOn(Shape):
    id: str
    on: str
    """The prompt now run at every change of status, empty once removed."""


class ResultVersion(Shape):
    """One version of a ticket's result — see results.py."""

    version: int
    text: str
    source: str
    """Who wrote it: `session`, `edit` (a hand in the console), `migration`."""
    author: str
    """The account that retouched it, empty for a session."""
    at: str


class TicketResult(Shape):
    id: str
    result: str
    """The result as it now stands: its last version."""
    results: list[ResultVersion]
    """Every version, the newest first."""


class TicketPriority(Shape):
    id: str
    priority: int
    """The score it now has, from 0 to 100."""


class TicketModel(Shape):
    id: str
    model: str
    """Empty when the runner's model is the one it runs on."""
    model_label: str


class TicketEffort(Shape):
    id: str
    effort: str
    """Empty when Claude Code's default is what it runs at."""


class TicketValidation(Shape):
    id: str
    validation: str
    """The ticket's own Force validated: "" to inherit, "forced" or "free"."""


class TicketScheduled(Shape):
    id: str
    scheduled: str
    """The moment it is held back until, ISO 8601 with its offset; empty for « now »."""


class TicketAfter(Shape):
    id: str
    after: list[str]
    """The ids of the tickets it now waits for; empty for none."""
    named: list[str]
    """The same, said out loud: `PON-36`, or the title of a ticket numbered by nobody."""


class Moved(Shape):
    """A move queued for the board: the status it goes to."""

    id: str
    status: str
    """The status as the board spells it."""
    sync: Literal["pending"] = omitted()
    """On its way to the board, and not there yet: see `web/board.py`."""


class PreviewShot(Shape):
    """One capture kept for a ticket: which side of the change, which page, which file."""

    side: Literal["before", "after"]
    page: str
    file: str
    """Its name, served by `GET /api/tickets/<id>/previews/<file>`."""
