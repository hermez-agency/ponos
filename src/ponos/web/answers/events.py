"""What the stream carries."""

from __future__ import annotations

from typing import Literal

from .base import Shape, omitted
from .board import Board, BoardChanges
from .conversation import AguiEvent, Attached, Message, Queued
from .health import HealthReport
from .notifications import Bell
from .runner import Running, Step, UpgradeProgress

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
