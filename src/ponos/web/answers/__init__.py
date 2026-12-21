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

from typing import Literal

from .accounts import Account, Accounts, Audit, AuditEntry, Invitation, Invited, Me, Ok, Role
from .base import ColumnKey, IdeaStatus, Shape, TicketKind, UpgradePhase, omitted
from .board import (
    Awaited,
    Block,
    Board,
    BoardChanges,
    Changed,
    Check,
    Choice,
    Ci,
    Column,
    Earlier,
    Estimate,
    Estimated,
    GoalChoice,
    Held,
    ModelInUse,
    Moved,
    Origin,
    Phase,
    PreviewShot,
    ResultVersion,
    Subtype,
    Ticket,
    TicketAfter,
    TicketChoices,
    TicketCreated,
    TicketDetail,
    TicketModel,
    TicketOn,
    TicketPriority,
    TicketResult,
    TicketScheduled,
    TicketValidation,
    Transition,
    Transitions,
    Words,
    WorkTime,
)
from .context import (
    Context,
    ContextSaved,
    Library,
    LibraryFile,
    LibraryKept,
    Memories,
    MemoriesImported,
    Memory,
    RepositorySkill,
    Skill,
    SkillClash,
    SkillFile,
    SkillOpened,
    Skills,
)
from .conversation import (
    Accepted,
    AguiEvent,
    Attached,
    Chat,
    ChatDefaults,
    ChatModels,
    ChatSession,
    ChatSessions,
    ChatState,
    ChatThread,
    CommandAccepted,
    Deleted,
    Detached,
    Dictation,
    Message,
    Named,
    OpenRouterModel,
    OpenRouterModels,
    Queued,
    Speaking,
    SpeechPlan,
    Talk,
    Transcribed,
)
from .decisions import ChangedFile, Checks, Decided, Decision, Question, Solution
from .github import (
    Github,
    GithubApp,
    GithubDisconnected,
    GithubInstallation,
    GithubManifest,
    GithubToken,
    GithubTokenCheck,
    GithubTokenForgotten,
    GithubTokenSaved,
    Missing,
)
from .goals import (
    Goal,
    GoalCreated,
    GoalNamed,
    Goals,
    GoalSaved,
    GoalSchedule,
    GoalTicket,
    GoalTicketFailed,
    TicketGoal,
    TicketProject,
)
from .health import HealthCheck, HealthFix, HealthFixed, HealthNote, HealthReport
from .ideas import (
    Edited,
    Found,
    Idea,
    IdeaAuthor,
    IdeaList,
    Ideas,
    IdeasLastPass,
    IdeasPlan,
    IdeasProject,
    IdeasSettings,
    IdeasSkipped,
    StatusCounts,
    Undone,
    Unscored,
)
from .machine import (
    MachineOpening,
    MachinePass,
    MachineProfile,
    MachineState,
    MachineUnblocking,
    McpServer,
    McpServers,
    McpTest,
)
from .notifications import Bell, Notification, Orca, Push, PushDevice, PushSent
from .projects import (
    ByKind,
    DiagnosticHost,
    GuardBlock,
    GuardRules,
    Picture,
    Pictures,
    Project,
    ProjectBrief,
    ProjectBrowser,
    ProjectCheck,
    ProjectDeleted,
    ProjectDetail,
    ProjectDiagnostic,
    ProjectGuards,
    ProjectIdeas,
    ProjectLocalCi,
    ProjectNotes,
    ProjectPath,
    ProjectPlan,
    ProjectPrefix,
    ProjectPreview,
    Projects,
    ProjectSelfReview,
    ProjectSettings,
    ProjectVault,
    Validation,
    ValidationField,
)
from .runner import (
    Activity,
    ActivityEvent,
    Desktop,
    DesktopBlocked,
    Forked,
    Halt,
    History,
    Launched,
    LogEntry,
    Logs,
    LogSteps,
    Place,
    Places,
    ProjectPlaces,
    Run,
    RunnerPause,
    RunnerState,
    Running,
    RunningCommit,
    Runs,
    RunSteps,
    ServiceLog,
    Step,
    Upgrade,
    UpgradeProgress,
    Waiting,
)
from .schedules import (
    IdeasCalendar,
    Schedule,
    ScheduleActivity,
    ScheduleChoices,
    ScheduleDetail,
    ScheduleLaunched,
    ScheduleNamed,
    ScheduleRun,
    Schedules,
    ScheduleSaved,
    ScheduleTicket,
    ScheduleTicketBrief,
    ScheduleTotals,
    ScheduleWeek,
)
from .settings import (
    Browser,
    BrowserLive,
    BrowserOpened,
    BrowserProfile,
    BudgetProposal,
    Cleaned,
    Disk,
    Docker,
    Entry,
    Folder,
    Limits,
    McpClient,
    McpOverview,
    OwnValidation,
    Pair,
    Saved,
    SettingField,
    SettingFold,
    SettingGroup,
    Settings,
    SettingSection,
    Sizes,
    Trigger,
    TriggerCreated,
    TriggerPreset,
    TriggerProject,
    TriggerRevoked,
    Triggers,
    Usage,
    UsageWindow,
    Vault,
    VaultEntry,
    VaultHistory,
    VaultKey,
    VaultLock,
    VaultMoment,
    Worktree,
)
from .setup import (
    ChannelCheck,
    ChannelsProvisioned,
    Checked,
    Claimed,
    ClaudeLogin,
    Demo,
    Doctor,
    Need,
    ProjectChoices,
    ProviderChecked,
    Provisioned,
    Repository,
    SetupBoard,
    SetupChannels,
    SetupEnvironment,
    SetupGithub,
    SetupHealth,
    SetupMachine,
    SetupModel,
    SetupProjects,
    SetupProvider,
    SetupState,
    SetupSummary,
)
from .statistics import (
    BlockCount,
    Blocks,
    Dated,
    Made,
    MadeBucket,
    MadeCell,
    ProjectCount,
    Statistics,
    StatisticsDay,
    StatusCount,
    SubtypeCount,
    Subtypes,
    Totals,
    Week,
)
from .transfer import Imported, SecretName, SecretsToType, TransferCategory, VaultName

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
