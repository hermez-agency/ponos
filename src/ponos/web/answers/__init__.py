"""What the API answers, said once, for the OpenAPI schema the page's types come from.

`frontend/src/lib/types.ts` used to be these shapes copied by hand from the
dictionaries `api.py`, `console.py` and `live.py` build: a key renamed here
broke nothing before the browser. The routes now name the shape they answer
(`response_model=`), FastAPI writes it into `/openapi.json`, and `npm run
types` turns that into `frontend/src/lib/api-types.d.ts` — which the CI
regenerates, and refuses when it differs from the one committed.

These models describe; they do not check. A route answers the dictionary it
built, masked (`routes.answer`), and FastAPI never sees it go: a route that
returns a `Response` is not validated against its `response_model`. What
keeps the two honest is that both are written here, side by side with the
code that builds the answer — and that the page is typed by them.

Three choices, each against the obvious one:

- **Models, not `TypedDict`s.** A `TypedDict` says "a dictionary" better, but
  Pydantic refuses `typing.TypedDict` before Python 3.12, and the one it
  takes instead is a package the core has not asked for.
- **`omitted()` for a key that may be absent.** A field with a default is
  optional, but its default is written into the schema, where
  `openapi-typescript` reads it as "always there". The page has always told a
  key that may be missing from one that may be null: `omitted()` leaves the
  key out of `required` and its default out of the schema.
- **The docstring under a field is its description.** It is what the page
  reads as the comment over the property, as it read the one over each line
  of `types.ts`.

The literal types — the columns, the roles, the kinds of a field — have no
name of their own in the schema: the page takes them from the field they
type (`Ticket["column"]`).
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from .base import ColumnKey, IdeaStatus, Shape, TicketKind, UpgradePhase, omitted

__all__ = [
    "Accepted",
    "Account",
    "Accounts",
    "Activity",
    "ActivityEvent",
    "AguiEvent",
    "Attached",
    "Audit",
    "AuditEntry",
    "Awaited",
    "Bell",
    "Block",
    "BlockCount",
    "Blocks",
    "Board",
    "BoardChanges",
    "Browser",
    "BrowserLive",
    "BrowserOpened",
    "BrowserProfile",
    "BudgetProposal",
    "ByKind",
    "Changed",
    "ChangedFile",
    "ChannelCheck",
    "ChannelsProvisioned",
    "Chat",
    "ChatAnswer",
    "ChatDefaults",
    "ChatDeleted",
    "ChatEvent",
    "ChatModel",
    "ChatModels",
    "ChatQueue",
    "ChatRead",
    "ChatRenamed",
    "ChatSent",
    "ChatSession",
    "ChatSessions",
    "ChatState",
    "ChatStep",
    "ChatStopped",
    "ChatStopping",
    "ChatThread",
    "Check",
    "Checked",
    "Checks",
    "Choice",
    "Ci",
    "Claimed",
    "ClaudeLogin",
    "Cleaned",
    "Column",
    "ColumnKey",
    "CommandAccepted",
    "CommandEnded",
    "CommandLine",
    "CommandStarted",
    "Context",
    "ContextSaved",
    "Dated",
    "Decided",
    "Decision",
    "Deleted",
    "Demo",
    "Desktop",
    "DesktopBlocked",
    "Detached",
    "DiagnosticHost",
    "Dictation",
    "Disk",
    "Docker",
    "Doctor",
    "Earlier",
    "Edited",
    "Entry",
    "Estimate",
    "Estimated",
    "Folder",
    "Forked",
    "Found",
    "Github",
    "GithubApp",
    "GithubDisconnected",
    "GithubInstallation",
    "GithubManifest",
    "GithubToken",
    "GithubTokenCheck",
    "GithubTokenForgotten",
    "GithubTokenSaved",
    "Goal",
    "GoalChoice",
    "GoalCreated",
    "GoalNamed",
    "GoalSaved",
    "GoalSchedule",
    "GoalTicket",
    "GoalTicketFailed",
    "Goals",
    "GuardBlock",
    "GuardRules",
    "Halt",
    "HealthCheck",
    "HealthFix",
    "HealthFixed",
    "HealthNote",
    "HealthReport",
    "Held",
    "History",
    "Idea",
    "IdeaAuthor",
    "IdeaList",
    "IdeaStatus",
    "Ideas",
    "IdeasCalendar",
    "IdeasLastPass",
    "IdeasPlan",
    "IdeasProject",
    "IdeasSettings",
    "IdeasSkipped",
    "Imported",
    "Invitation",
    "Invited",
    "Launched",
    "Library",
    "LibraryFile",
    "LibraryKept",
    "Limits",
    "LogEntry",
    "LogSteps",
    "Logs",
    "MachineOpening",
    "MachinePass",
    "MachineProfile",
    "MachineState",
    "MachineUnblocking",
    "Made",
    "MadeBucket",
    "MadeCell",
    "McpClient",
    "McpOverview",
    "McpServer",
    "McpServers",
    "McpTest",
    "Me",
    "Memories",
    "MemoriesImported",
    "Memory",
    "Message",
    "Missing",
    "ModelInUse",
    "Moved",
    "Named",
    "Need",
    "NoticeEvent",
    "Notification",
    "Ok",
    "OpenRouterModel",
    "OpenRouterModels",
    "Orca",
    "Origin",
    "OwnValidation",
    "Pair",
    "Phase",
    "Picture",
    "Pictures",
    "Place",
    "Places",
    "PreviewShot",
    "Project",
    "ProjectBrief",
    "ProjectBrowser",
    "ProjectCheck",
    "ProjectChoices",
    "ProjectCount",
    "ProjectDeleted",
    "ProjectDetail",
    "ProjectDiagnostic",
    "ProjectGuards",
    "ProjectIdeas",
    "ProjectLocalCi",
    "ProjectNotes",
    "ProjectPath",
    "ProjectPlaces",
    "ProjectPlan",
    "ProjectPrefix",
    "ProjectPreview",
    "ProjectSelfReview",
    "ProjectSettings",
    "ProjectVault",
    "Projects",
    "ProviderChecked",
    "Provisioned",
    "Push",
    "PushDevice",
    "PushSent",
    "Question",
    "Queued",
    "Repository",
    "RepositorySkill",
    "ResultVersion",
    "Role",
    "Run",
    "RunSteps",
    "RunnerPause",
    "RunnerState",
    "Running",
    "RunningCommit",
    "Runs",
    "Saved",
    "Schedule",
    "ScheduleActivity",
    "ScheduleChoices",
    "ScheduleDetail",
    "ScheduleLaunched",
    "ScheduleNamed",
    "ScheduleRun",
    "ScheduleSaved",
    "ScheduleTicket",
    "ScheduleTicketBrief",
    "ScheduleTotals",
    "ScheduleWeek",
    "Schedules",
    "SecretName",
    "SecretsToType",
    "ServiceLog",
    "SessionsEvent",
    "SettingField",
    "SettingFold",
    "SettingGroup",
    "SettingSection",
    "Settings",
    "SetupBoard",
    "SetupChannels",
    "SetupEnvironment",
    "SetupGithub",
    "SetupHealth",
    "SetupMachine",
    "SetupModel",
    "SetupProjects",
    "SetupProvider",
    "SetupState",
    "SetupSummary",
    "Shape",
    "Sizes",
    "Skill",
    "SkillClash",
    "SkillFile",
    "SkillOpened",
    "Skills",
    "Solution",
    "Speaking",
    "SpeechPlan",
    "Statistics",
    "StatisticsDay",
    "StatusCount",
    "StatusCounts",
    "Step",
    "StepEvent",
    "Stream",
    "Subtype",
    "SubtypeCount",
    "Subtypes",
    "SyncEvent",
    "Talk",
    "TalkEvent",
    "Ticket",
    "TicketAfter",
    "TicketChoices",
    "TicketCreated",
    "TicketDetail",
    "TicketGoal",
    "TicketKind",
    "TicketModel",
    "TicketOn",
    "TicketPriority",
    "TicketProject",
    "TicketResult",
    "TicketScheduled",
    "TicketValidation",
    "Totals",
    "Transcribed",
    "TransferCategory",
    "Transition",
    "Transitions",
    "Trigger",
    "TriggerCreated",
    "TriggerPreset",
    "TriggerProject",
    "TriggerRevoked",
    "Triggers",
    "Undone",
    "Unscored",
    "Upgrade",
    "UpgradePhase",
    "UpgradeProgress",
    "Usage",
    "UsageWindow",
    "Validation",
    "ValidationField",
    "Vault",
    "VaultEntry",
    "VaultHistory",
    "VaultKey",
    "VaultLock",
    "VaultMoment",
    "VaultName",
    "Waiting",
    "Week",
    "Words",
    "WorkTime",
    "Worktree",
    "omitted",
]


# -- the board -----------------------------------------------------------------


class Picture(Shape):
    """One of a project's two pictures, as the console draws it.

    `src` is the console's own address for the image, never the board's: the
    server keeps a copy and serves that.
    """

    kind: Literal["image", "emoji", ""]
    src: str = omitted()
    emoji: str = omitted()
    url: str = omitted()
    """The address a pasted picture lives at — somebody else's, so not a secret."""
    pending: bool = omitted()
    """Chosen here, and not yet taken by the board."""
    error: str = omitted()
    """Why the board did not take it — it is tried again at the next reading."""
    conflict: Literal["board", "console", ""] = omitted()
    """Changed on both sides between two readings: which side's picture won."""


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


# -- projects ------------------------------------------------------------------


class Project(Shape):
    id: str
    """Empty for a project the configuration names and the board has never heard of."""
    name: str
    kind: str
    url: str
    repository: str = omitted()
    """What the project page declares, when it declares anything."""
    path: str = omitted()
    description: str = omitted()
    """What it does, in a sentence, and its public address — the page's columns, empty when it has
    none."""
    site: str = omitted()
    configured: str = omitted()
    """The `[projects]` entry of the configuration, where there is one."""
    located: str = omitted()
    """Where the clone really is on this machine — said only by the project's own page, empty when
    there is none."""
    source: Literal["board", "config"] = omitted()
    """Where this row came from: the board, or the file on this machine."""
    cover: Picture = omitted()
    """The banner of its page, and the mark in front of its name. See `Picture`."""
    icon: Picture = omitted()
    builtin: bool = omitted()
    """« Sans projet », where the tickets without a project go: never deleted, never given a
    repository. See `projectless.py`."""
    shelved: bool = omitted()
    """Archived — put away, not deleted: hidden from the lists and the pickers, no ideas and no
    schedule for it, its tickets kept. See `projects.SHELVED`."""


class ProjectCheck(Shape):
    """What a repository and a folder turn out to be, asked while a new project is written."""

    repository: str = omitted()
    """The repository as it will be kept: `https://github.com/owner/name`."""
    cloned: str = omitted()
    """Where this machine already has its clone; empty, it is cloned at the first ticket."""
    repository_error: str = omitted()
    path: str = omitted()
    origin: str = omitted()
    """The folder's `origin` remote — a GitHub address when it is GitHub's."""
    path_error: str = omitted()


class Pictures(Shape):
    """What a picture's change answers: both pictures of the project, as they now are."""

    id: str
    cover: Picture
    icon: Picture


class ProjectDetail(Project):
    """One project, opened: the row, and what is written on its page."""

    content: str
    version: str


class ProjectBrief(Shape):
    """A project's brief as the editor opens it, and what saving it would not keep."""

    content: str
    version: str
    """What `saveProject` is handed back as `base`: refused if the page no longer says it."""
    losses: dict[str, int]
    """What a save would drop of the page, by kind and count — empty: a page is its Markdown."""


class ValidationField(Shape):
    """One switch of the automatic validation, worded as the global card words it."""

    kind: TicketKind
    name: str
    """The global setting's key, `runner.force_validated_code`."""
    label: str
    help: str


class ByKind(Shape):
    """One switch for each type of ticket.

    A diagnostic's is always off: it closes by itself once its fix tickets are
    written, and there is nothing of it to validate.
    """

    code: bool
    publication: bool
    writing: bool
    external: bool
    diagnostic: bool


class Validation(Shape):
    own: bool
    """Whether the project has its own switches; false, the file's apply."""
    values: ByKind
    """What applies to its tickets: its own switches, or the file's."""
    global_: ByKind = Field(alias="global")
    """The file's, whatever the project says."""
    fields: list[ValidationField]


class ProjectIdeas(Shape):
    """Whether ideas are found for a project on a schedule — see idea_schedule.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against the file saying for it."""
    schedule: str
    """`runner.ideas_schedule`, so the page can say that nothing is scheduled at all."""


class ProjectLocalCi(Shape):
    """Whether a project's CI runs on this machine before its pull request — see local_ci.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against `runner.local_ci` saying for it."""
    global_: bool = Field(alias="global")
    """`runner.local_ci`, whatever the project says."""
    command: str
    """What runs its CI; empty, its GitHub workflows through `act` when it is installed."""
    docker: bool
    """Whether Docker answers on this machine."""
    unavailable: str
    """Why it cannot be turned on here, or empty when it can."""


class PreviewShot(Shape):
    """One capture kept for a ticket: which side of the change, which page, which file."""

    side: Literal["before", "after"]
    page: str
    file: str
    """Its name, served by `GET /api/tickets/<id>/previews/<file>`."""


class ProjectPreview(Shape):
    """What is started to photograph a project's pages — see preview.py; empty, nothing is."""

    command: str
    url: str
    pages: list[str]
    chrome: bool
    """Whether a Chrome is installed here to take them."""


class ProjectPlan(Shape):
    """When the project's tickets are ticked « Plan d'abord » by themselves — see planning.py."""

    priority: int | None
    """The lowest priority score planned first; none for no threshold."""
    subtypes: list[str]
    """The sub-types always planned first, by key."""
    column: bool
    """Whether the board has the checkbox to tick."""


class ProjectSelfReview(Shape):
    """Whether a project's branches are reviewed before their pull request — see review.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against `runner.self_review` saying for it."""
    global_: bool = Field(alias="global")
    """`runner.self_review`, whatever the project says."""


class ProjectBrowser(Shape):
    """The browser of a project's external tickets — see browser.py."""

    value: Literal["ponos", "chrome"]
    """What applies to it: its own word, or `[browser] default`."""
    own: bool
    """Whether the project says so itself."""
    global_: Literal["ponos", "chrome"] = Field(alias="global")
    """`[browser] default`, whatever the project says."""
    missing: str
    """Why Ponos's browser cannot start on this machine, "" when it can."""
    project: str
    """The project's name, which its profile is kept under."""
    sites: list[str]
    """The domains its profile holds cookies for: the sites it is signed in to."""


class DiagnosticHost(Shape):
    """A machine a project's diagnostics may open a shell on — see diagnostic.py."""

    address: str
    """`user@host`, a port after a colon at most."""
    entry: str
    """The vault entry that opens it; empty, the keys the machine already has."""
    label: str
    """What the machine is, for the person reading the report."""


class ProjectDiagnostic(Shape):
    """What a project's diagnostics may reach, and where their fix tickets land."""

    mcp: list[str]
    """The admin MCP servers they may ask, by name, read only."""
    hosts: list[DiagnosticHost]
    urls: list[str]
    """The production addresses they may `curl`, GET only."""
    ready: bool
    """Whether their fix tickets go straight to Ready rather than to the drafts."""
    entries: list[str]
    """The names of the vault's entries, to choose a host's from."""


class ProjectPath(Shape):
    """Where a project's repository is, by its own word — see project_settings.py."""

    value: str
    """The path the project holds itself; empty, the page's."""


class ProjectVault(Shape):
    """The keys a project's sessions are given — see vault.py."""

    entries: dict[str, str]
    """The project's own: `VARIABLE` → the item it is read from."""
    provider: str
    """Where an item is read from when it names no other provider."""


class GuardRules(Shape):
    read_only: list[str]
    forbidden: list[str]
    commands: list[str]
    push_default: bool
    force_push: bool
    delete_branch: bool


class GuardBlock(Shape):
    ticket: str
    title: str
    at: str
    text: str


class ProjectGuards(Shape):
    """What a project's sessions may not do, and what was refused lately — see guards.py."""

    rules: GuardRules
    """The file's `[guards]` and the project's own, together."""
    own: bool
    """Whether the project's `.ponos.toml` adds rules of its own."""
    blocks: list[GuardBlock]
    """The latest refusals, newest first."""


class ProjectPrefix(Shape):
    """What the project's tickets are numbered under: `PON` for `PON-142`."""

    value: str
    fixed: bool
    """True for « Sans projet », whose prefix is the same everywhere and is not chosen."""


class ProjectSettings(Shape):
    """What a project decides for itself — see project_settings.py."""

    id: str
    validation: Validation
    ideas: ProjectIdeas
    local_ci: ProjectLocalCi
    self_review: ProjectSelfReview
    setup: str
    """The command run in each fresh worktree before its session; empty, the repository's `.ponos/setup.sh` if any."""
    preview: ProjectPreview
    plan: ProjectPlan
    browser: ProjectBrowser
    diagnostic: ProjectDiagnostic
    path: ProjectPath
    vault: ProjectVault
    guards: ProjectGuards
    prefix: ProjectPrefix


class ProjectNotes(Shape):
    """What a project's sessions learned — see notes.py."""

    id: str
    kept: list[str]
    """The notes every ticket of the project is told."""
    proposed: list[str]
    """What sessions proposed and nobody has kept or thrown away yet."""
    limit: int
    """Characters in one note."""
    capacity: int
    """Characters in the kept ones together."""


class ProjectDeleted(Shape):
    """What deleting a project did, as the server counts it."""

    id: str
    name: str
    url: str
    """Where the page can be restored from; empty when the board has no such address."""
    tickets: int
    blocked: int
    trashed: int


class Projects(Shape):
    projects: list[Project]
    workspace_root: str


class Context(Shape):
    """The standing context: what reaches every ticket before the ticket itself."""

    text: str
    page: str
    """The page it is written on, "" where the workspace has none."""
    editable: bool


class Memory(Shape):
    """One thing Ponos remembers — see memory.py."""

    id: int
    text: str
    kind: str
    """person, preference, project or reference."""
    scope: str
    """"" for every project, else the project's id."""
    scope_name: str
    source: str
    """ticket, chat or manual."""
    source_ref: str
    """The ticket or the conversation it came from; `file:<name>` for an imported file."""
    status: str
    """accepted (sessions read it), proposed (waiting) or refused."""
    created: str
    updated: str


class Memories(Shape):
    memories: list[Memory]
    kinds: list[str]
    auto_accept: bool
    """Whether a proposal is accepted without waiting."""
    importable: int
    """Memory files of the console's assistant not imported yet."""
    limit: int
    """Characters in one memory."""
    capacity: int
    """Characters of memories a prompt carries at most."""


class LibraryFile(Shape):
    """One reference file of the library — see library.py."""

    id: int
    name: str
    description: str
    tags: list[str]
    projects: list[str]
    """The ids of the projects it is for; empty for every project."""
    project_names: list[str]
    kind: str
    """image, video or document."""
    type: str
    size: int
    created: str
    updated: str
    path: str
    """Where a session reads it on this machine."""


class Library(Shape):
    files: list[LibraryFile]
    tags: list[str]
    """Every tag in use."""
    count: int
    """Files in the library, whatever the filters."""
    total: int
    """Bytes the library takes."""
    max_mb: int
    """The most a file may weigh."""


class LibraryKept(Library):
    kept: LibraryFile


class MemoriesImported(Memories):
    imported: int


class SkillFile(Shape):
    path: str
    size: int


class SkillClash(Shape):
    project: str
    project_name: str


class Skill(Shape):
    """A skill Ponos gives its sessions — see skills.py."""

    id: int
    name: str
    description: str
    enabled: bool
    scope: list[str]
    """Project ids; empty for every session."""
    files: int
    """Files beside the SKILL.md."""
    created: str
    updated: str
    scope_names: list[str]
    conflicts: list[SkillClash]
    """Projects in its scope whose repository already holds a skill of that name: theirs wins."""


class RepositorySkill(Shape):
    name: str
    description: str
    project: str
    project_name: str
    repository: str


class Skills(Shape):
    skills: list[Skill]
    repositories: list[RepositorySkill]
    """What the repositories hold, read only."""
    file_limit: int
    """Bytes in one attached file."""


class SkillOpened(Shape):
    id: int
    name: str
    description: str
    enabled: bool
    scope: list[str]
    files: int
    created: str
    updated: str
    markdown: str
    body: str
    attached: list[SkillFile]


class ContextSaved(Shape):
    ok: bool
    text: str
    """What the page now says, trimmed."""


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
    """The ticket a schedule launched by hand was born as."""

    ticket: str
    title: str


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


# -- the conversation ----------------------------------------------------------


class Accepted(Shape):
    max_mb: float
    accepted: list[str]
    ffmpeg: bool


class Dictation(Shape):
    ready: bool
    why: str
    send: bool


class Speaking(Shape):
    ready: bool
    why: str
    """Why the voice cannot be offered (off, or Piper absent); empty when it can."""
    installable: bool = False
    """Piper is the one missing: the `voice` extra can be installed from the console."""


class SpeechPlan(Shape):
    """What of a reply is worth saying aloud, a sentence per item."""

    sentences: list[str]
    language: str


class ChatState(Shape):
    id: str = omitted()
    """The console's own identifier of the open session, not Claude Code's."""
    title: str = omitted()
    model: str = omitted()
    """The model the session was given; empty: the default of the settings."""
    model_in_use: str = omitted()
    """What the next turn runs on: the session's own, else the default."""
    project: str = omitted()
    session_id: str
    turns: int
    resume_command: str
    stopping: bool = omitted()
    """Stop was pressed and the turn in flight has not ended yet."""
    attachments: Accepted = omitted()
    """What a message may carry: the extensions the server keeps, and how heavy."""
    dictation: Dictation = omitted()
    """Whether the microphone can be offered, and why not when it cannot."""
    speech: Speaking = omitted()
    """Whether the voice can be offered (Piper installed, on), and why not when it cannot."""
    queue: list[Queued] = omitted()
    """What was said while a turn ran, in order: sent one by one after it."""
    held: bool = omitted()
    """A turn ended before its time: the queue waits to be sent or thrown away."""
    busy: bool = omitted()
    """A turn of this conversation is in flight."""
    limited: bool = omitted()
    """Messages wait and nothing runs: every place is taken by other conversations."""
    unread: bool = omitted()
    """An answer nobody has read yet."""
    running: int = omitted()
    """How many turns run now, in every conversation."""
    limit: int = omitted()
    """How many may run at once (`Web.chat_max_turns`)."""


class Attached(Shape):
    """A file kept by the server for a message: what the transcript draws it from."""

    id: str
    name: str
    kind: Literal["image", "video", "document"]
    type: str
    size: int


class Queued(Shape):
    """A message sent while the workspace was answering: waiting for its turn."""

    id: str
    text: str
    at: str
    attachments: list[Attached] = omitted()


class Message(Shape):
    role: Literal["you", "workspace", "runner", "error", "command", "stopped"]
    """`stopped`: a turn of the workspace you ended, and what it had said by then.
    `runner`: what Ponos wrote on a ticket, in its discussion."""
    text: str
    at: str = omitted()
    attachments: list[Attached] = omitted()
    id: str = omitted()
    """The id the page gave a message it sent, or the one of a turn's answer."""
    parts: list[dict[str, Any]] = omitted()
    """What a turn of the workspace streamed, as TanStack AI's `UIMessage` parts."""
    seconds: float = omitted()
    cost: float = omitted()
    """In dollars, what the turn cost."""


class Chat(ChatState):
    """The conversation as the page opens it: what was said, and where it stands."""

    messages: list[Message]


class ChatDefaults(Shape):
    """What holds for every conversation: what a message may carry, the voice, the places."""

    attachments: Accepted
    dictation: Dictation
    speech: Speaking
    running: int
    """How many turns run now, in every conversation."""
    limit: int
    """How many may run at once (`Web.chat_max_turns`)."""


class Deleted(Shape):
    id: str


class ChatSession(Shape):
    """One row of the Sessions page: a conversation the console has kept."""

    id: str
    title: str
    model: str
    project: str
    turns: int
    updated: str
    """The last message's date, ISO."""
    busy: bool
    """A turn of it is answering now."""
    waiting: bool
    """A message waits for a place: every turn that may run is running."""
    unread: bool
    """It answered and nobody has read it."""
    matched: Literal["title", "content"] = omitted()
    """With a search: found in the title, or deeper in the transcript."""


class ChatThread(Shape):
    """A conversation as `useChat` hydrates it (TanStack AI's `ChatHydrationResult`).

    The messages are TanStack AI's `UIMessage`s, typed by the package and not
    here; what Ponos adds rides in `metadata.ponos`.
    """

    messages: list[dict[str, Any]]
    activeRun: None  # noqa: N815 — TanStack AI's names
    """Never a run to rejoin: its events come on `/api/events`."""
    interrupts: None


class AguiEvent(Shape):
    """One AG-UI event of a turn of the workspace, for the page's `useChat`."""

    event: dict[str, Any]
    thread: str
    """The conversation the event is about: a page follows one."""


class ChatSessions(Shape):
    sessions: list[ChatSession]


class Named(Shape):
    id: str
    name: str


class OpenRouterModel(Named):
    input: float | None
    """Dollars per million tokens read, None when OpenRouter does not say."""
    output: float | None
    tools: bool
    """Whether it can use tools: Claude Code needs them to work."""


class OpenRouterModels(Shape):
    configured: bool
    models: list[OpenRouterModel]
    error: str


class ChatModels(Shape):
    """What the model picker offers."""

    claude: list[Named]
    openrouter: OpenRouterModels
    recent: list[str]
    """Slugs and names the sessions last ran on, the latest first."""
    default: str
    in_use: str


class Talk(Shape):
    id: str
    mention: str
    messages: list[Message]
    waiting: bool
    """The last word on the page is a question a run asked, still unanswered."""


class Detached(Shape):
    removed: str
    """The file taken off the message, by its identifier."""


class Transcribed(Shape):
    """What a recording said, and the language it was heard in — empty: Whisper's guess."""

    text: str
    language: str


class CommandAccepted(Shape):
    """A command started: what runs, as the stream's `started` says it again."""

    argv: list[str]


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
    reported: str = omitted()
    model_label: str = omitted()
    """Whichever of the two is known, as `provider/model`."""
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


# -- settings ------------------------------------------------------------------


class SettingField(Shape):
    name: str
    kind: Literal["text", "path", "int", "bool", "choice", "events", "lines", "secret"]
    label: str
    help: str
    choices: list[str]
    options: dict[str, str] = omitted()
    """A choice's value and the words it is shown in — the file keeps the value."""
    advanced: bool = omitted()
    """Folded under "advanced settings" until somebody asks for them."""
    fallback: Any
    after: str
    stated: bool
    value: str | float | bool | list[str] | None
    preview: str = omitted()
    variable: str = omitted()
    """A secret's name, in Ponos's vault or the environment — never config.toml."""
    unit: str = omitted()
    """What a number counts — "seconds", "days" — drawn beside its box."""
    placeholder: str = omitted()
    """What an empty box says when there is no default to show."""
    environment: str = omitted()
    """The variable the runner reads this from instead of the file, when it is set."""
    grid: Literal["", "level", "type", "subtype"] = omitted()
    """A cell of the model table: the model of a `level`, where a `type` starts, or how a `subtype`
    moves it."""
    short: str = omitted()
    """The word heading its row or its column in that table."""
    unavailable: str = omitted()
    """Why it cannot be turned on on this machine — Docker missing — or empty when it can."""


class SettingSection(Shape):
    key: str
    title: str
    blurb: str
    pairs: str
    group: str
    """The page this card is on."""
    fold: str
    """The folded block it sits in, if any."""
    layout: str
    """`grid` for the model table; empty for a column of fields."""
    fields: list[SettingField]


class SettingGroup(Shape):
    """One of the six pages of the settings."""

    key: str
    title: str
    blurb: str


class SettingFold(Shape):
    """A folded block at the end of a page — the board's names, for one."""

    key: str
    title: str
    blurb: str


class Entry(Shape):
    name: str
    folder: bool


class Folder(Shape):
    """A folder of the runner's machine, for a path field to pick from."""

    folder: str
    parent: str
    """Empty at the root."""
    entries: list[Entry]
    more: int
    """How many more there were than the list holds."""


class Pair(Shape):
    """One row of a `name = value` table: a project and its path, an owner and its
    GitHub account. Which table it belongs to is the section's `pairs`."""

    name: str
    value: str


class Docker(Shape):
    """Whether Docker is installed on the runner's machine, and whether its daemon answers."""

    available: bool
    installed: bool


class OwnValidation(Shape):
    id: str
    name: str


class UsageWindow(Shape):
    name: Literal["five_hour", "seven_day"]
    percent: float
    resets_at: float
    """When it rolls over, in seconds since the epoch — 0 when it is not said."""


class Usage(Shape):
    """What the subscription said last, beside the line that stops the runner."""

    windows: list[UsageWindow]
    read_at: float
    """When it was read, in seconds since the epoch."""
    last_read: float
    """When it was last read at all — 0 if never; what to say when `windows` is empty."""


class BudgetProposal(Shape):
    daily_usd: float
    days: int
    """The ordinary days counted."""
    discarded: int
    """The days set aside, above `fence`."""
    highest: float
    """The highest ordinary day."""
    fence: float


class Limits(Shape):
    daily_usd: float
    """0 is no limit."""
    per_ticket_usd: float
    proposal: BudgetProposal | None
    """What the last 30 days propose for `daily_usd` — None without enough of them."""


class Settings(Shape):
    path: str
    usable: bool
    problem: str
    groups: list[SettingGroup]
    folds: list[SettingFold]
    sections: list[SettingSection]
    github: list[Pair]
    docker: Docker = omitted()
    """Whether Docker answers here, which the local CI needs."""
    own_validation: list[OwnValidation] = omitted()
    """The projects that decide their automatic validation for themselves."""
    budget: Limits = omitted()
    """The spending limits, and the one proposed."""
    usage: Usage = omitted()
    """The subscription's two windows, as last read — empty `windows` when nobody knows."""


class Saved(Shape):
    saved: list[str]
    after: list[str]


class Sizes(Shape):
    worktrees: int
    logs: int
    scratch: int


class Worktree(Shape):
    name: str
    size: int


class Disk(Shape):
    """The room the runner takes on this machine — see cleanup.py."""

    sizes: Sizes
    worktrees: list[Worktree]
    free_mb: float | None
    disk_mb: float | None
    min_free_disk_mb: float
    short: bool
    stale_worktree_days: int
    total: int
    measured_at: str
    tidied_at: str
    retention_days: int
    logs_max_mb: int
    clean_done_worktrees: bool


class Cleaned(Disk):
    """What a tidy asked from the console removed, and the room left after it."""

    removed: int
    logs: int
    freed: int


class McpClient(Shape):
    id: str
    name: str
    scope: str


class McpOverview(Shape):
    """The addresses the console's MCP server is reached at, and who holds a key — never a key."""

    local: str
    public: str
    """Empty while `web.url` is not set."""
    clients: list[McpClient]


class Trigger(Shape):
    """Un déclencheur entrant, sans sa clé : elle n'est dite qu'à sa création."""

    id: str
    name: str
    preset: str
    project: str
    project_name: str
    kind: str
    subtype: str
    priority: int
    status: str
    title: str
    brief: str
    per_hour: int
    created_at: str
    revoked: bool
    last_at: str
    count: int


class TriggerPreset(Shape):
    key: str
    name: str
    title: str
    brief: str
    kind: str
    subtype: str


class TriggerProject(Shape):
    id: str
    name: str


class Triggers(Shape):
    """Les déclencheurs, les préréglages que le formulaire propose, et les projets."""

    hooks: list[Trigger]
    presets: list[TriggerPreset]
    projects: list[TriggerProject]
    per_hour: int


class TriggerCreated(Shape):
    hook: Trigger
    key: str
    """L'unique fois où la clé est dite."""


class TriggerRevoked(Shape):
    id: str


class VaultEntry(Shape):
    """Une entrée du coffre de Ponos, sans sa valeur : aucune route ne la renvoie."""

    id: str
    name: str
    kind: Literal["token", "login", "note"]
    variables: list[str]
    """Les variables qu'une session reçoit : le nom, ou `<NOM>_USER` et `<NOM>_PASSWORD`."""
    projects: list[str]
    description: str
    expires: str
    created: str
    updated: str
    print: str
    """La fin de la valeur, quatre caractères au plus — rien sous douze."""
    url: str
    """L'adresse du site de l'entrée (http ou https) : où un login se connecte — le navigateur de
    Ponos ne le tape nulle part ailleurs —, où une clé se gère ou se renouvelle."""
    url_variable: str
    """La variable où une session reçoit cette adresse, `<NOM>_URL` — vide sans adresse."""
    last_used: str
    last_ticket: str
    last_project: str


class VaultKey(Shape):
    """Où la clé maîtresse est gardée — jamais la clé."""

    source: Literal["", "keyring", "env", "file"]
    where: str


class Vault(Shape):
    """Le coffre : ses entrées, où est sa clé, et les projets qu'une entrée peut viser."""

    entries: list[VaultEntry]
    key: VaultKey
    projects: list[str]
    reserved: list[str]
    """Les variables qui sont à Ponos (et tout `PONOS_*`) : jamais le nom d'une entrée, que la page refuse pendant la frappe."""
    proven: bool
    """Le coffre est déverrouillé pour ce navigateur : une écriture n'a pas à redemander le mot de passe."""
    relocks_after: int
    """Les secondes sans action après lesquelles il se reverrouille."""


class VaultLock(Shape):
    """Le coffre de ce navigateur, déverrouillé ou non, après `/api/vault/unlock` ou `/lock`."""

    proven: bool
    relocks_after: int


class VaultMoment(Shape):
    action: Literal[
        "created",
        "replaced",
        "projects",
        "described",
        "url",
        "revoked",
        "read",
        "rotated",
        "login",
        "login-failed",
        "login-second-factor",
        "login-refused",
    ]
    by: str
    ticket: str
    project: str
    detail: str
    """Ce que l'adresse est devenue, pour `url` — vide si elle a été retirée."""
    at: str


class VaultHistory(Shape):
    entries: list[VaultMoment]


class BrowserProfile(Shape):
    """One project's profile in Ponos's browser."""

    slug: str
    """The file it is kept under."""
    project: str
    """The project it belongs to, "" when no known project has that name any more."""
    sites: list[str]
    updated: str


class BrowserLive(Shape):
    """A browser running now: a session's, or one opened for a person."""

    id: str
    project: str
    ticket: str
    url: str
    title: str
    at: str
    person: bool
    """Opened from the console, for somebody to drive."""
    waiting: str
    """What it stopped on — a second factor, a CAPTCHA — "" otherwise."""


class Browser(Shape):
    """Ponos's browser: whether it is installed, its profiles, and the browsers running."""

    missing: str
    """Why it cannot start here, "" when it can."""
    install: list[str]
    """The commands that install it into Ponos's Python."""
    profiles: list[BrowserProfile]
    live: list[BrowserLive]


class BrowserOpened(Shape):
    id: str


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


# -- GitHub --------------------------------------------------------------------


class GithubInstallation(Shape):
    """One account a GitHub App is installed on, and what it reaches there."""

    id: int
    account: str
    selection: str
    """`all`, or `selected` when the repositories were picked one by one."""
    repositories: list[str]
    error: str


class GithubApp(Shape):
    """A GitHub App this console created — names and places, never a key."""

    slug: str
    name: str
    owner: str
    url: str
    settings_url: str
    install_url: str
    installations: list[GithubInstallation]
    error: str


class Missing(Shape):
    permission: str
    level: str


class GithubTokenCheck(Shape):
    """What a personal access token was found to be able to do — see `github_token.check`."""

    login: str
    kind: Literal["classic", "fine-grained"]
    repositories: list[str]
    writable: list[str]
    missing: list[Missing]
    warnings: list[str]
    ok: bool


class GithubToken(Shape):
    """The token as the console shows it: where it comes from, never the value."""

    configured: bool
    source: str
    mode: str
    vault: str
    create_url: str
    check: GithubTokenCheck = omitted()
    error: str = omitted()


class Github(Shape):
    """The GitHub Apps this console created, and the token beside them."""

    apps: list[GithubApp]
    token: GithubToken


class GithubManifest(Shape):
    """What the page posts to GitHub to create an app: where, and the manifest."""

    action: str
    manifest: str
    state: str


class GithubTokenSaved(GithubTokenCheck):
    """A pasted token, checked: kept only when a code ticket can work with it."""

    saved: bool


class GithubTokenForgotten(Shape):
    forgotten: bool
    tokens_url: str
    """Where GitHub revokes it: forgetting it here does not."""


class GithubDisconnected(Shape):
    forgotten: str
    """The app's slug."""
    settings_url: str
    """Where GitHub deletes it: forgetting it here does not."""


# -- statistics ----------------------------------------------------------------


class StatisticsDay(Shape):
    """One day of the statistics page. `open` is what was still open that evening, `cost` what was
    spent since the period began."""

    day: str
    created: int
    closed: int
    open: int
    cost: float


class Totals(Shape):
    open: int
    closed: int
    created: int
    cost: float


class StatusCount(Shape):
    key: ColumnKey
    count: int


class ProjectCount(Shape):
    name: str
    count: int


class Dated(Shape):
    history: int
    edited: int


class Week(Shape):
    week: str
    counts: dict[str, int]


class BlockCount(Block):
    count: int


class Blocks(Shape):
    total: int
    weeks: list[Week]
    causes: list[BlockCount]


class SubtypeCount(Subtype):
    count: int
    cost: float | None
    duration: float | None


class Subtypes(Shape):
    total: int
    weeks: list[Week]
    subtypes: list[SubtypeCount]


class MadeCell(Shape):
    """One count of tickets created: a type and a sub-type key, "" for none of them."""

    kind: str
    subtype: str
    project: str
    count: int


class MadeBucket(MadeCell):
    bucket: str


class Made(Shape):
    """The tickets created, as cells: by day or by week (named by its Monday), and for the period
    before."""

    unit: Literal["day", "week"]
    buckets: list[str]
    cells: list[MadeBucket]
    before: list[MadeCell]


class Statistics(Shape):
    """The statistics of one period — `web/statistics.py`."""

    start: str = Field(alias="from")
    to: str
    totals: Totals
    days: list[StatisticsDay]
    statuses: list[StatusCount]
    """The tickets created in the period, by the column they are in now."""
    projects: list[ProjectCount]
    """The same tickets, by project; "" for a ticket with none."""
    dated: Dated
    """How many closings the runner's history dated, and how many the page's last edit had to."""
    average: float | None
    """What a ticket closed in the period cost in all; null when none was."""
    blocks: Blocks = omitted()
    """The stops of the period: by week (named by its Monday), and by cause, the commonest first."""
    subtypes: Subtypes = omitted()
    """The code tickets closed in the period: by week and by sub-type, with what one of each
    took."""
    made: Made = omitted()
    """The tickets created in the period, by bucket, type, sub-type and project — see
    `lib/made.ts`."""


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


# -- signing in, and the first connection --------------------------------------


class Ok(Shape):
    ok: bool


# -- export and import — see transfer.py --------------------------------------------


class TransferCategory(Shape):
    """What one category of an archive holds, and what the import made of it."""

    key: Literal[
        "settings",
        "projects",
        "context",
        "memories",
        "goals",
        "schedules",
        "ideas",
        "skills",
        "tickets",
        "conversations",
    ]
    count: int
    """Items of it in the archive."""
    imported: int
    """Written — or, in a preview, that would be."""
    ignored: int
    """Already here, identical."""
    conflicts: list[str]
    """Already here and different: left as they are when merging, by name."""


class VaultName(Shape):
    """An entry of the vault, by name — its value never leaves the machine."""

    name: str
    kind: str
    variables: list[str]
    projects: list[str]


class SecretName(Shape):
    setting: str
    """The key of `config.toml` it answers, `table.key`."""
    name: str
    """The name it is kept under, in the vault or the environment."""


class SecretsToType(Shape):
    """What has to be typed again after an import: names, never values."""

    vault: list[VaultName]
    own: list[str]
    config: list[SecretName]


class Imported(Shape):
    """An archive read: the preview of an import, or what the import did."""

    applied: bool
    mode: Literal["merge", "replace"]
    format: int
    ponos: str
    """The version that wrote the archive."""
    created: str
    available: list[str]
    """The categories the archive holds."""
    chosen: list[str]
    """The ones imported — or, in a preview, that would be."""
    categories: list[TransferCategory]
    backup: str
    """The copy of `ponos.db` taken before replacing, or empty."""
    secrets: SecretsToType


# -- the people a console is shared with -----------------------------------------

Role = Literal["reader", "member", "admin"]


class Me(Shape):
    """Who this browser is signed in as, and what it may do — see `web/accounts.py`."""

    email: str
    """Empty for the token, which is the machine rather than somebody."""
    name: str
    role: Role
    owner: bool
    """The console's own sign-in, or the token: the first admin, never deleted."""
    shared: bool
    """Somebody besides the console's own sign-in has an account."""


class Account(Shape):
    id: int
    """0 for the console's own sign-in, which is no row of the table."""
    email: str
    name: str
    role: Role
    created: str
    owner: bool


class Invitation(Shape):
    """An invitation nobody has taken yet — never its link, which is seen once."""

    id: int
    role: Role
    by: str
    """The name of who drew it."""
    created: str
    expires: str


class Accounts(Shape):
    accounts: list[Account]
    invitations: list[Invitation]


class Invited(Shape):
    """An invitation drawn: the link to copy, the only time it is given."""

    link: str
    invitation: Invitation


class AuditEntry(Shape):
    at: str
    who: str
    """The name, as it was then; empty for the token."""
    email: str
    action: Literal[
        "created",
        "moved",
        "told",
        "decided",
        "priority",
        "scheduled",
        "after",
        "model",
        "on",
        "goal",
        "launched",
        "result",
        "revise",
        "forked",
    ]
    detail: str
    """The column moved to, the choice made, the priority set, the date set ("now" when removed)."""


class Audit(Shape):
    """What was done to one ticket from the console, by whom, newest first."""

    entries: list[AuditEntry]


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


# -- what the stream carries ---------------------------------------------------


class SessionsEvent(Shape):
    """The sessions running now — a state, replayed to every tab that connects."""

    sessions: list[Running]


class StepEvent(Step):
    source: str
    log: str


class ChatEvent(Shape):
    """What every event of a conversation says first: which one it is about."""

    id: str


class ChatRenamed(ChatEvent):
    stage: Literal["renamed"]


class ChatDeleted(ChatEvent):
    stage: Literal["deleted"]


class ChatRead(ChatEvent):
    stage: Literal["read"]


class ChatModel(ChatEvent):
    stage: Literal["model"]
    model: str = omitted()


class ChatSent(ChatEvent):
    stage: Literal["sent"]
    text: str
    attachments: list[Attached] = omitted()
    session_id: str


class ChatQueue(ChatEvent):
    stage: Literal["queue"]
    queue: list[Queued]
    held: bool
    limited: bool


class ChatStep(Step, ChatEvent):
    stage: Literal["step"]


class ChatStopping(ChatEvent):
    stage: Literal["stopping"]


class ChatStopped(ChatEvent):
    stage: Literal["stopped"]
    text: str
    seconds: float = omitted()
    session_id: str = omitted()


class ChatAnswer(ChatEvent):
    stage: Literal["answer", "failed"]
    text: str
    ok: bool = omitted()
    cost_usd: float = omitted()
    seconds: float = omitted()
    session_id: str = omitted()


class CommandStarted(Shape):
    stage: Literal["started"]
    argv: list[str]


class CommandLine(Shape):
    stage: Literal["line"]
    text: str


class CommandEnded(Shape):
    stage: Literal["ended"]
    code: int


class TalkEvent(Message):
    ticket: str


class SyncEvent(Shape):
    """When the console last read the whole board, and what does not agree. `board.describe`."""

    synced_at: str
    reconciled_at: str
    drift: int
    """Tickets the last full read found the incremental reads had wrong."""
    pending: int
    failed: int
    conflicts: int
    error: str
    """Why the last read failed, empty when it did not."""


class NoticeEvent(Shape):
    where: str
    message: str


class Stream(Shape):
    """What `/api/events` sends: each event's data, under the event's name."""

    board: Board
    """Whole: on connecting, and when the columns changed."""
    changes: BoardChanges
    sessions: SessionsEvent
    notifications: Bell
    step: StepEvent
    chat: (
        ChatRenamed
        | ChatDeleted
        | ChatRead
        | ChatModel
        | ChatSent
        | ChatQueue
        | ChatStep
        | ChatStopping
        | ChatStopped
        | ChatAnswer
    )
    agui: AguiEvent
    command: CommandStarted | CommandLine | CommandEnded
    talk: TalkEvent
    sync: SyncEvent
    upgrade: UpgradeProgress
    health: HealthReport
    """Checked again behind an answer past its time — see `Upkeep.health`."""
    notice: NoticeEvent
