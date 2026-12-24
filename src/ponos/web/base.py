"""What every chapter of the console has under its hand.

The state of the one `Api` — `api.py` says why there is one, and why it is put
together out of chapters rather than written as a single class: the
configuration and the runner built on it, the three reads the console caches,
the tickets held between two readings of the board, the moves on their way to
The board, the stream every open page listens to, and what the ideas keep while a
batch is being written. Nothing else holds any of it, so a saved file that
makes it a different board is told once: `config` drops what was read of the
old one, and `forget` what a failed call earned.

Some pieces are made the first time they are asked for rather than in
`__init__`: a test builds an `Api` without calling it, and has them all the
same.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol, Self

from .. import config as config_module
from .. import images, notifications, store
from ..config import Config
from ..runner import Runner
from . import board as board_module
from . import console, live
from . import planned as planned_module
from . import upgrade as upgrade_module

if TYPE_CHECKING:
    from .. import store


if TYPE_CHECKING:

    class Chapters(Protocol):
        """What one chapter of the console calls on another, as the type checker sees it.

        The same device as the runner's `base.Chapters`, for the same reason:
        each chapter is written against `Base` alone, and only `Api` puts them
        together, so read on its own `Projects` has no `board` — `Tickets`
        brings it. This lists what crosses from one chapter to another, with
        the signature of the chapter it comes from, which mypy holds that
        chapter to. At run time `Base` stands on `object`, and nothing here
        exists.

        A method a second chapter starts calling joins this list; one called
        only inside its own chapter stays out of it.
        """

        # tickets.py
        def board(self, max_age: float = 0.0) -> dict[str, Any]: ...
        def served_board(self, every: bool = False) -> dict[str, Any]: ...
        def create_ticket(
            self,
            title: str,
            body: str = "",
            project: str = "",
            ready: bool = True,
            priority: int | str = "",
            kind: str = "",
            model: str = "",
            subtype: str = "",
            on: str = "",
            goal: str = "",
            plan: bool = False,
            attempts: int | str = 1,
            validation: str = "",
            by_hand: bool = False,
            scheduled: str = "",
            after: list[str] | str | None = None,
            effort: str = "",
        ) -> dict[str, Any]: ...
        def set_status(self, page_id: str, key: str, seen: str | None = None) -> dict[str, Any]: ...
        def _status_of(self, page_id: str) -> str: ...
        def _send(self, write: board_module.Write) -> store.Page: ...
        def _scored(self) -> bool: ...
        def _cancels(self) -> bool: ...
        def _validates(self) -> bool: ...
        def _has(self, key: str) -> bool: ...
        def _named_project(self, given: str) -> str: ...

        # projects.py
        def projects(self) -> dict[str, dict[str, Any]]: ...
        def all_projects(self) -> dict[str, Any]: ...
        def project(self, page_id: str) -> dict[str, Any]: ...
        def _shown(self, page_id: str) -> dict[str, dict[str, Any]]: ...

        # goals.py
        def _goal_index(self) -> dict[str, dict[str, Any]]: ...

        # schedules.py
        def schedules(self) -> dict[str, Any]: ...

        # workflows.py
        def ticket_workflow_runs(self, page_id: str) -> list[dict[str, Any]]: ...

        # discussion.py
        def brief(self) -> str: ...

        # upkeep.py
        def health(self, *, fresh: bool = False) -> dict[str, Any]: ...
        def disk(self, *, fresh: bool = False) -> dict[str, Any]: ...

else:
    Chapters = object


class Base(Chapters):
    """The state of the console, and the little every chapter of it needs."""

    def __init__(self, config: Config) -> None:
        self._config = config
        self._stamp = _stamp(config.path)
        self._runner: Runner | None = None
        self._projects: dict[str, dict[str, Any]] = {}
        self._projects_at = 0.0
        self._goals: dict[str, dict[str, Any]] = {}
        self._goals_at = 0.0
        self._schema_at = 0.0
        self._images: images.Cache | None = None
        self.hub = live.Hub()
        self.commands = console.Commands(self.hub.publish, _subcommands())
        self.chat = console.Chats(config, self.hub.publish, self.brief, self._project_id)
        # What the ideas keep while they are found and scored: the scopes a
        # batch is being written for, under the lock that keeps a second click
        # from paying for the same batch, and who signs one written by hand.
        # See `ideas.py`.
        self._ideas_lock = threading.Lock()
        self._ideas_busy: set[str] = set()
        self._ideas_person: tuple[str, str] | None = None
        self._planned: planned_module.Planned | None = None
        self.watch = live.Watch(
            self.hub, self.board, interval=config.web.poll_seconds, status=self.synchronised
        )
        self._reader = board_module.Reader()
        self._synced: dict[str, Any] = {}
        # The last board drawn — when, after how many writes, and what it was —
        # under the lock that keeps two readers from asking the board the same
        # thing at once. See `Tickets.board`.
        self._drawn: tuple[float, int, dict[str, Any]] | None = None
        self._drawing = threading.Lock()
        self._disk: tuple[float, dict[str, int], list[tuple[str, int]]] | None = None
        self._health: tuple[float, dict[str, Any]] | None = None
        # The schedules last read, and when: see `Schedules.schedules`.
        self._schedules_held: tuple[Any, ...] | None = None
        # The schedules being launched now: see `launch_schedule`.
        self._launching: set[str] = set()
        self._launch_guard = threading.Lock()
        # Started here and nowhere else: a move made from the console is sent
        # whether or not a browser is still open to watch it go.
        self._outbox = board_module.Outbox(outbox_path())
        self._outbox.start(self._send, self.watch.nudge)
        self._upgrade = upgrade_module.Upgrade(
            self.hub.publish, lambda: self.config.runner, self._restarting_would_cut
        )

    @classmethod
    def alone(cls, config: Config) -> Self:
        """The console's chapters for one command of the CLI, with nothing running.

        `ponos move` and `ponos comment` must take the console's own path — the
        same checks, the same journal — without the console: its login expires,
        and a session that waits for it breaks a chain of tickets. So no stream,
        no watcher thread, and above all an outbox of its own *in memory*: the
        running console's `outbox.json` belongs to it, and two processes
        flushing one file would send each other's moves twice.
        """
        api = cls.__new__(cls)
        api._config = config
        api._stamp = _stamp(config.path)
        api._runner = None
        api.hub = live.Hub()
        api.watch = live.Watch(api.hub, dict)
        api._reader = board_module.Reader()
        api._outbox = board_module.Outbox()
        return api

    # -- the pieces underneath ------------------------------------------------

    @property
    def config(self) -> Config:
        """The configuration, reread when the file on disk has changed.

        `ponos config` edits the same file the console is running on,
        and a console that had to be restarted to notice would be a console
        people restart all day.
        """
        stamp = _stamp(self._config.path)
        if stamp != self._stamp:
            try:
                fresh = config_module.load(self._config.path)
            except config_module.ConfigError:
                return self._config  # a half-saved file: keep what works
            self._stamp = stamp
            self._config = fresh
            self._runner = None
            self._projects = {}
            self._health = None
            # Another file may be another board: what was held was held of
            # the old one.
            self._reader = board_module.Reader()
            self._drawn = None
            self._schedules_held = None
            self.chat.config = fresh
        return self._config

    def _project_id(self, name: str) -> str:
        """The id of the project a conversation is about, by its name — or "" if the board has none."""
        try:
            known = self.projects().values()
        except store.StoreError:
            return ""
        wanted = name.strip().lower()
        return next((item["id"] for item in known if item["name"].strip().lower() == wanted), "")

    @property
    def runner(self) -> Runner:
        if self._runner is None:
            self._runner = Runner(self.config, quiet=True)
        return self._runner

    @property
    def images(self) -> images.Cache:
        """The projects' pictures, as this machine keeps them. See `images.py`."""
        if self._images is None:
            self._images = images.Cache(images.root())
        return self._images

    @property
    def planned(self) -> planned_module.Planned:
        """The scheduled search for ideas. Made when first asked for: an `Api` a test built without `__init__` has one too."""
        if getattr(self, "_planned", None) is None:
            # `self` is an `Api`, the one class built over `Base`, and
            # `Planned` is handed the whole of it.
            self._planned = planned_module.Planned(self)  # type: ignore[arg-type]
        return self._planned  # type: ignore[return-value]

    @property
    def reader(self) -> board_module.Reader:
        if getattr(self, "_reader", None) is None:
            self._reader = board_module.Reader()
        return self._reader

    @property
    def outbox(self) -> board_module.Outbox:
        """The writes waiting for the board. In memory, and idle, for an `Api` a
        test built without `__init__`: only the console's own sends anything."""
        if getattr(self, "_outbox", None) is None:
            self._outbox = board_module.Outbox()
        return self._outbox

    @property
    def upgrade(self) -> upgrade_module.Upgrade:
        """The update a click starts. See `upgrade.py` for why it waits for the lock."""
        if getattr(self, "_upgrade", None) is None:
            self._upgrade = upgrade_module.Upgrade(
                self.hub.publish, lambda: self.config.runner, self._restarting_would_cut
            )
        return self._upgrade

    def _restarting_would_cut(self) -> str:
        """What of the console's own a restart would interrupt, or ""."""
        if self.chat.busy:
            return "a conversation turn is being answered"
        if self.commands.busy:
            return "a command is running"
        return ""

    def forget(self) -> None:
        """Drop the caches. What a failed read of the board earns, so the next retries."""
        self._runner = None
        self._projects = {}
        self._projects_at = 0.0
        self._schema_at = 0.0
        self._health = None

    def forget_projects(self) -> None:
        """Read the projects again next time: one was created or renamed meanwhile."""
        self._projects = {}
        self._projects_at = 0.0

    def resynchronise(self) -> None:
        """ "Resynchronise now": the whole board read again, the failed writes
        tried again, and the conflicts let go of — see `Outbox.retry`."""
        self.forget()
        self.reader.reconcile_next()
        self.outbox.retry()
        self.watch.nudge()

    def read_notifications(self, identifier: int | None) -> dict[str, Any]:
        """One notification read, or all of them — and the bell published at once."""
        notifications.read(identifier)
        self.watch.ring()
        return notifications.recent()

    def synchronised(self) -> dict[str, Any]:
        """When the console last agreed with the board, and what does not. See `board.describe`."""
        return dict(getattr(self, "_synced", {}) or {})


def outbox_path() -> Path:
    return config_module.state_dir() / "web" / "outbox.json"


def _mtime(path: Path) -> float:
    try:
        return path.stat().st_mtime
    except OSError:
        return 0.0


def _stamp(path: Path) -> tuple[float, float]:
    """When the configuration last changed — the file, or Ponos's vault, where its secrets are.

    A token is written to the vault alone: watching `config.toml` only, the
    console kept the token it had before the first connection pasted one, and
    went on saying there was none until it was restarted.
    """
    from .. import vault_store

    return _mtime(path), _mtime(vault_store.path())


def _subcommands() -> tuple[str, ...]:
    from ..__main__ import subcommands

    return subcommands()
