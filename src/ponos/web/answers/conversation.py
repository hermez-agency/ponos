"""The conversation with the workspace, its attachments, models and voice."""

from __future__ import annotations

from typing import Any, Literal

from .base import Shape, omitted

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
