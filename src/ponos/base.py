"""What every other piece of a run has under its hand.

A run is deliberately *one* object: one store, one reading of the
workspace, one cache of a page's comments, one ledger of what has been said and
one lock over it. Two of them would mean two claims on the same ticket, the
same thread fetched twice, and a comment answered by whichever half read it
last — so the state below is not split, and cannot be.

What was split is the work. Each responsibility of a run — reading the board,
writing on a ticket, preparing one, executing it, delivering it, answering a
comment — is a class of its own in a module of its own, and `Runner` is those
classes put together over this one. A class that *adds methods* to the run
rather than a collaborator holding a reference back to it: the state stays in
one place, every call site stays the plain `self._fail(...)` it has always
been, and each module reads as the one chapter it is.

Which leaves this module as the bottom of that pile: the configuration, the
client, the caches, what the runner says out loud, and the three things a run
resolves once and re-reads all day.
"""

from __future__ import annotations

import logging
import socket
import threading
from datetime import datetime
from typing import TYPE_CHECKING, Any, Protocol, TypeVar

from . import (
    agents,
    channels,
    conversation,
    effort,
    journal,
    log,
    notify,
    orca,
    projectless,
    provider,
    resources,
    session,
    state,
    steering,
    stopping,
    store,
)
from . import voice as voice_module
from . import workspace as workspace_module
from .config import Config
from .projects import Resolver
from .ticket import Ticket

if TYPE_CHECKING:
    from collections.abc import Callable, Container
    from pathlib import Path

    from . import local_ci, rotation
    from . import question as question_module
    from .board import InHand
    from .cleanup import Tidied
    from .projects import Project
    from .ticket import Job

logger = logging.getLogger(__name__)

T = TypeVar("T")


if TYPE_CHECKING:

    class Chapters(Protocol):
        """What one chapter of a run calls on another, as the type checker sees it.

        Each chapter is written against `Base` alone, and only `Runner` puts them
        all together: read on its own, `Delivery` has no `_fail` — `Reports` brings
        it. Typing every `self` as the full `Runner` would make each chapter import
        the class built out of it; this lists instead what crosses from one to the
        other, with the signature of the chapter it comes from — which mypy holds
        that chapter to. Only the type checker sees it: at run time `Base` stands on
        `object`, and nothing here exists.

        A method a second chapter starts calling joins this list; one called only
        inside its own chapter stays out of it.
        """

        # board.py
        def _moment(self, ticket: Ticket) -> datetime | None: ...
        def queue(self) -> tuple[list[Ticket], list[tuple[Ticket, datetime]]]: ...
        def _ready_filter(self) -> dict[str, Any]: ...
        def requested(self, reference: str) -> list[Ticket]: ...
        def sweep(self) -> int: ...
        def release(self) -> list[dict[str, Any]]: ...
        def close_merged(self) -> int: ...
        def in_repository(self, ticket: Ticket) -> str: ...
        def pick(self, queued: list[Ticket], hand: InHand) -> Ticket | None: ...
        def take_profiles(self, ticket: Ticket, kind: str = "") -> list[str]: ...
        def explain(
            self, queued: list[Ticket], width: int, *, limited: bool = False, done: bool = False
        ) -> None: ...

        # preparation.py
        def prepare(self, ticket: Ticket) -> Job | None: ...

        # replies.py
        def talk(self, said: list[dict[str, Any]]) -> None: ...

        # workflow_runs.py
        def advance_workflows(self) -> None: ...

        # transitions.py, recurrence.py, digest.py
        def transitions(self) -> list[dict[str, Any]]: ...
        def born(self) -> list[dict[str, Any]]: ...
        def digest(self, *, now: bool = False, at: datetime | None = None) -> bool: ...
        def waiting_flag(self) -> str: ...
        def plan_flag(self) -> str: ...
        def type_column(self) -> str: ...
        def subtype_column(self) -> str: ...
        def kind(self, ticket: Ticket) -> str: ...
        def kind_name(self, key: str) -> str: ...
        def priority_cell(self, score: int) -> int | str: ...
        def _answered(self, ticket: Ticket) -> bool: ...
        def myself(self) -> str: ...
        def spellings(self) -> tuple[str, ...]: ...
        def _project_of(self, ticket: Ticket) -> Project: ...
        def _body(self, ticket: Ticket, *, done: bool = False) -> str: ...

        # ci.py
        def follow_ci(self, pages: list[store.Page]) -> int: ...

        # reviews.py
        def follow_reviews(self, pages: list[store.Page]) -> int: ...
        def review_brief(self, ticket: Ticket) -> str: ...
        def answer_reviews(
            self, ticket: Ticket, answer: str, *, changed: bool, why: str = ""
        ) -> int: ...

        # cleanup.py
        def tidy(self, *, now: bool = False) -> Tidied | None: ...
        def rotate_logs(self) -> rotation.Rotation | None: ...

        # delivery.py
        def validated_column(self) -> bool: ...
        def _forced(self, kind: str, project: Project, ticket: Ticket | None = None) -> str: ...
        def _force_merge(self, job: Job, url: str) -> tuple[str, bool]: ...
        def delivering(
            self, taken: Container[str] | None = None
        ) -> tuple[list[dict[str, Any]], list[tuple[Ticket, Project]]]: ...
        def _carry_out(self, ticket: Ticket, project: Project) -> dict[str, Any] | None: ...
        def _publish(
            self,
            ticket: Ticket,
            project: Project,
            forced: str = "",
            prepared: session.Outcome | None = None,
        ) -> dict[str, Any] | None: ...

        # execution.py
        def execute(self, job: Job) -> dict[str, Any] | None: ...
        def _run_session(
            self,
            job: Job,
            template: str,
            subtype: bool = False,
            phase: str = "session",
            detail: str = "",
        ) -> session.Outcome: ...
        def _github(self, job: Job) -> dict[str, str]: ...
        def _place_skills(self, job: Job, *, repository: bool = True) -> None: ...
        def _kept_commits(self, job: Job, since: datetime) -> str: ...
        def _deliver_text(
            self,
            job: Job,
            outcome: session.Outcome,
            content: str,
            *,
            review: bool = False,
            kept: Path | None = None,
            note: str = "",
            pull_request: str = "",
        ) -> dict[str, Any] | None: ...

        # diagnosis.py
        def _diagnosed(
            self, job: Job, outcome: session.Outcome, content: str
        ) -> dict[str, Any] | None: ...

        # review.py
        def _ci_before_review(self, job: Job) -> local_ci.Checked: ...
        def _reviews(self, job: Job) -> bool: ...
        def _self_review(self, job: Job, outcome: session.Outcome) -> session.Outcome: ...

        # reports.py
        def _set(self, ticket: Ticket, **values: object) -> None: ...
        def _write_result(self, ticket: Ticket, text: str, *, strict: bool = False) -> bool: ...
        def _claim(self, ticket: Ticket, **values: object) -> bool: ...
        def _blocked_by(self, code: str) -> dict[str, object]: ...
        def _refusal_cleared(self, ticket: Ticket) -> dict[str, object]: ...
        def _measures(self, outcome: session.Outcome) -> dict[str, object]: ...
        def _session_value(self, session_id: str, home: Path | None) -> str: ...
        def _carried_session(self, ticket: Ticket) -> str: ...
        def _comment(self, ticket: Ticket, text: str, discussion: str = "") -> None: ...
        def comments(self, page_id: str) -> list[store.Comment]: ...
        def discussion(self, ticket: Ticket) -> list[str]: ...
        def _tell(
            self,
            event: str,
            ticket: Ticket,
            verdict: str,
            body: str,
            *,
            ask: bool = False,
            code: str = "",
            project: str = "",
            facts: tuple[object, ...] = (),
            summary: str = "",
            pull_request: str = "",
            result: str = "",
        ) -> None: ...
        def answers(self) -> int: ...
        def _why_stopped(self, outcome: session.Outcome, code: str) -> tuple[str, str, str]: ...
        def _fail(
            self,
            ticket: Ticket,
            reason: str,
            detail: str = "",
            *,
            code: str,
            blocked: bool = False,
            question: str | question_module.Question | None = "",
            note: str = "",
            outcome: session.Outcome | None = None,
        ) -> dict[str, Any]: ...
        def _guarded(
            self, ticket: Ticket, work: Callable[..., T], *arguments: object
        ) -> T | dict[str, Any] | None: ...
        def _filed(self, job: Job, outcome: session.Outcome, *rest: object) -> str: ...
        def _write_done(self, ticket: Ticket, report: str, *, strict: bool = False) -> int: ...
        def _out_of_credit(self, outcome: session.Outcome) -> bool: ...
        def _hold_credits(self, outcome: session.Outcome) -> None: ...
        def _network_retry(
            self,
            ticket: Ticket,
            status: str,
            outcome: session.Outcome,
            home: Path | None = None,
        ) -> dict[str, Any] | None: ...
        def _requeue(
            self,
            ticket: Ticket,
            status: str,
            outcome: session.Outcome,
            note: str = "",
            home: Path | None = None,
        ) -> dict[str, Any]: ...
        def under_reserve(self) -> float: ...
        def _reserve(self) -> float: ...
        def budget_reached(self) -> float: ...
        def check_login(self, *, force: bool = False) -> None: ...
        def waiting_for_credits(self) -> float: ...
        def park(self, tickets: list[Ticket], until: float = 0.0) -> list[dict[str, Any]]: ...
        def room_for_a_session(self) -> bool: ...
        def unblock(self) -> list[dict[str, Any]]: ...

else:
    Chapters = object


class Base(Chapters):
    """The state of one run, and the little every module of it needs."""

    def __init__(
        self,
        config: Config,
        *,
        dry_run: bool = False,
        quiet: bool = False,
        announce_idle: bool = True,
    ) -> None:
        self.config = config
        self.dry_run = dry_run or config.runner.dry_run
        self.quiet = quiet
        # At a ten-second cadence, saying "nothing to do" writes six lines a
        # minute into the systemd journal forever, and buries the runs that
        # matter. A terminal wants the reassurance; a log does not.
        self.announce_idle = announce_idle
        # The board `ponos.db` keeps — see store.py.
        self.client = store.open(config)
        self.resolver = Resolver(config.runner.workspace_root, config.github)
        self.agent_label = f"ponos@{socket.gethostname()}"
        self._workspace: workspace_module.Workspace | None = None
        # The comments of a page, read once per run. Three things want them —
        # what wakes a ticket, what goes into its prompt, and what is waiting
        # for an answer — and reading the same thread three times is work for
        # nothing.
        self._comments: dict[str, list[store.Comment]] = {}
        # Where a conversation may be waiting, and the session having it.
        self.threads = conversation.Threads()
        self._spellings: tuple[str, ...] | None = None
        self._me: str | None = None
        self._identity_error = ""
        # The tickets this run is about to handle. A comment on one of them is
        # already going into its prompt: answering it as well would be the
        # runner talking over itself.
        self._claimed: set[str] = set()
        # The validated pull requests handed to `_resolve` for their red checks
        # rather than a conflict: what it says changes, not what it does. See
        # `Delivery._to_mend`.
        self._red: set[str] = set()
        # What the last `deliver` left for later, so a pass can say so.
        self._deferred: list[tuple[Ticket, datetime]] = []
        # How many pull requests this runner has merged into each repository,
        # and how far that count had gone when a ticket was last replayed —
        # so that a replay its own queue made necessary is not held against
        # that ticket. See `Delivery._forgiven`.
        self._landed: dict[str, int] = {}
        self._replayed_after: dict[str, int] = {}
        self._landed_lock = threading.Lock()
        # One merge at a time per repository: the line a validated pull request
        # waits in for its turn. See `Delivery._queue`.
        self._queues: dict[str, threading.Lock] = {}
        # Whether this run has already said it cannot read the subscription's
        # usage. Said once — see `under_reserve`, which asks at every free place.
        self._usage_warned = False
        # When `claude auth status` was last asked, and the lock that keeps the
        # probe and a failed reading of the usage from asking it together —
        # see `Reports.check_login`.
        self._login_checked_at = 0.0
        self._login_lock = threading.Lock()
        # Same, for the memory guard: see `Board.room_for_a_session`.
        self._memory_warned = False
        # And for the load guard: see `Reports.room_on_cpu`.
        self._load_warned = False
        # And for the disk guard, with the time of its last emergency tidy.
        self._disk_warned = False
        self._disk_tidied = 0.0
        # The run each ticket in flight is writing into the local journal,
        # opened with its session and closed by `_guarded` once the ticket's
        # outcome is known — see journal.py.
        self._journals: dict[str, journal.Run] = {}
        # Why each ready ticket the last reading did not take was left there,
        # and what the journal was last told of it — see `Board.explain`. None
        # until the first look, so that a record left by a pass that died is
        # replaced even when this one holds nothing back.
        self._holding: dict[str, tuple[Ticket, str]] = {}
        # The ready tickets the last reading held back for a ticket they come
        # after, and what they wait for — see `Board._after`.
        self._waiting_on: dict[str, tuple[Ticket, str]] = {}
        self._explained: dict[str, str] | None = None
        # The browser profiles each queued ticket names, with the edit they
        # were read at, and those somebody else held when it was last passed
        # over for them — see `Board.pick` and profiles.py.
        self._needs: dict[str, tuple[tuple[str, bool], tuple[str, ...]]] = {}
        self._busy_profiles: dict[str, str] = {}
        # The tickets whose own session is being followed right now — the one
        # thing in flight a restart carries on (see adoption.py). What else is
        # in flight is what the daemon waits for before it `exec`s.
        self._following: set[str] = set()

    def reconfigure(self, config: Config) -> bool:
        """Take a configuration read again; False when the board must be opened anew for it.

        The daemon's: a pass used to read the file afresh at every start, and
        the daemon never starts again. What is read off `self.config` when it
        is needed follows at once; the projects and the workspace are resolved
        again. The board is opened on nothing the file says, so a new
        configuration is always taken: True.
        """
        self.config = config
        self.dry_run = self.dry_run or config.runner.dry_run
        self.resolver = Resolver(config.runner.workspace_root, config.github)
        self._workspace = None
        return True

    @property
    def workspace(self) -> workspace_module.Workspace:
        """The databases and the standing context, resolved once per run.

        Once, because a run can hold several tickets and they all read the same
        thing — and because the context page would otherwise be fetched again
        for every ticket, to be told the same story.
        """
        if self._workspace is None:
            # « Sans projet » named in the runner's language, which the
            # migration that made it could not know: see projectless.py.
            projectless.ensure(self.config.runner.language)
            self._workspace = workspace_module.resolve(self.client, self.config.board)
        return self._workspace

    @property
    def database(self) -> str:
        """The tickets database ID, resolved once for the whole session."""
        return self.workspace.tickets

    @property
    def voice(self) -> voice_module.Voice:
        """Everything the runner says on a ticket, in the configured language.

        Read off the configuration each time rather than kept, so that a file
        edited in the console — where `runner.language` is one field of a form —
        is heard on the next run without the service being restarted.
        """
        return voice_module.Voice(self.config.runner.language)

    def _agent(self, ticket: Ticket) -> agents.Agent:
        """The agent a ticket points at, read the same way by every chapter.

        Optional all the way down: a database with no Agent column, an empty
        relation and an unreadable page all read as no agent at all — the
        reason it never belonged to one caller more than another.
        """
        settings = self.config.board
        role = store.read(ticket.page, settings.prop("role")) or []
        return (
            agents.resolve(self.client, role[0], settings.prop("model")) if role else agents.Agent()
        )

    @property
    def environment(self) -> dict[str, str]:
        """What every session this run starts is given, beyond what it inherits.

        The OpenRouter key when there is one, the Anthropic key when that is the
        provider, and nothing at all otherwise — see provider.py. Read off the
        configuration each time, for the same reason as `voice`: a key typed
        into the console is a key the next run uses.
        """
        return provider.environment(self.config)

    def effort_of(self, ticket: Ticket) -> str:
        """The `--effort` written on a ticket, "" for Claude Code's default — see effort.py.

        For the sessions around a ticket that run on *its* model. One the
        configuration gives a model of its own (`review_model`, `resolve_model`)
        is not the ticket's to weigh, and is given none.
        """
        return effort.known(store.read(ticket.page, self.config.board.prop("effort")))

    def environment_for(self, model: str) -> dict[str, str]:
        """`environment`, for a session about to run on `model`.

        A model named as an OpenRouter slug (`openai/gpt-5`) is only reachable
        through OpenRouter, whichever provider answers the other sessions: the
        ticket's Model column says where it goes.
        """
        return provider.environment(self.config, model)

    @property
    def workers(self) -> int:
        """How many test workers a session launched now may start — see resources.share.

        Counted at each launch: the sessions written down in `ponos.db`, this
        process's and any other's, plus this one — or the places this process
        has taken, when there are more: a daemon that has just filled them has
        not started their sessions yet.
        """
        runner = self.config.runner
        # The daemon's places; a pass without one has none to count.
        places = len(getattr(self, "_places", ()))
        running = max(len(state.sessions()) + 1, places)
        return resources.share(runner.session_workers, running, runner.max_concurrent)

    def _paid(self, ticket: str, prompt: str, **options: Any) -> session.Outcome:
        """`session.run`, and what it cost written down before anything else.

        The one door every session of a run goes through, for the day's limit:
        a ticket's line in the history is written once the ticket is closed,
        and the sessions that name it, classify it or repair its CI — or whose
        ticket never got as far as its line, the board down or the run crashed
        under it — used never to reach it, paid all the same. See `state.spend`.
        """
        # Every session of a ticket can be ended from the console — see stopping.py.
        over = threading.Event()
        options.setdefault("stop", stopping.watch(ticket, over))
        # Signed as Claude or not, whichever session this is — see `[claude] attribution`.
        options.setdefault("attribution", self.config.claude.attribution)
        # Its tests' share of the cores, under what the caller gives: a key the
        # project's vault holds by one of these names is the project's choice.
        # The ticket's own session is given the number its prompt already says.
        count = options.pop("workers", 0) or self.workers
        options["environment"] = {
            **session.workers(count),
            **(options.get("environment") or {}),
        }
        # Written down the moment it starts, and let go of once followed to
        # its end: a runner started meanwhile finds it there — see adoption.py.
        # `record` is the ticket's job, for its own session; "" for the others.
        record = str(options.pop("record", "") or "")
        started: list[str] = []
        # Orca is given back once the session is over — see orca.py.
        desktop = orca.lease(options.get("guard"))
        adopted = options.get("adopted")
        if isinstance(adopted, session.Handle):
            started.append(adopted.session_id)

        def track(handle: session.Handle) -> None:
            started.append(handle.session_id)
            desktop.follow(handle.pid)
            if not self.dry_run:
                state.track_session(handle.session_id, ticket, handle.to_json(), record)

        options["track"] = track
        # The ticket's own work is the session one corrects while it runs.
        options.setdefault("steerable", bool(record))
        # While it is followed, the ticket's work is a session somebody after
        # this process can carry on: the daemon may `exec` under it.
        following: set[str] = self.__dict__.setdefault("_following", set())
        if record:
            following.add(ticket)
        try:
            with desktop:
                if isinstance(adopted, session.Handle):
                    desktop.follow(adopted.pid)
                outcome = session.run(prompt, **options)
        finally:
            over.set()
            following.discard(ticket)
            for one in started:
                state.untrack_session(one)
                self._unread(ticket, one)
        state.spend(outcome.cost_usd, ticket)
        return outcome

    def _unread(self, ticket: str, session_id: str) -> None:
        """What a session ended without reading goes where it always went: the page.

        A message sent in the last moment, or to a session whose hooks never ran,
        is written as the comment it would have been — the next pass reads it.
        """
        for message in steering.drain(session_id):
            if message.get("comment") and not self.dry_run:
                try:
                    self.client.comment(ticket, str(message["comment"]))
                except store.StoreError as error:
                    logger.warning("%s: a message was not kept: %s", ticket, error)

    def say(self, message: str) -> None:
        if not self.quiet:
            # Onto the standard output, which the systemd journal keeps, and into
            # ponos.log — masked on the way, see log.py.
            logger.info(message)

    def _notify(
        self,
        title: str,
        body: str,
        *,
        urgent: bool = False,
        warning: bool = False,
        link: str = "",
        pull_request: str = "",
    ) -> None:
        if not self.config.notify.desktop and not self.dry_run:
            # Said once a day, not once a ticket: a switch left off for weeks
            # is otherwise only found by reading config.toml.
            today = datetime.now().date().isoformat()
            if self.__dict__.get("_desktop_off_said") != today:
                self.__dict__["_desktop_off_said"] = today
                logger.info(
                    "notify: desktop notifications are off (notify.desktop = false)",
                    extra=log.FILE_ONLY,
                )
        if self.config.notify.desktop and not self.dry_run:
            opening = self.voice.say("open-ticket")
            # A desktop draws the default action as a click on the notification,
            # not as a button: with a pull request beside it, the ticket needs
            # one of its own to still be seen as a choice.
            buttons = (
                ((self.voice.say("see-pull-request"), pull_request), (opening, link))
                if link and pull_request
                else ()
            )
            notify.send(
                title,
                body,
                urgent=urgent,
                warning=warning,
                link=link,
                action=opening,
                buttons=buttons,
            )

    def _announce(self, title: str, body: str) -> None:
        """Something about the runner itself, said everywhere you are reachable.

        Not `_tell`, which is about a ticket: this has no page to link to and no
        verdict to open with, and it is not filtered by `notify.events` either —
        those name the three moments of a *ticket*, and "the runner has stopped
        starting things" is not one of them. It is worth a phone precisely
        because nothing on the board will say it.
        """
        self._notify(title, body)
        settings = self.config.notify
        if self.dry_run or not settings.remote:
            return
        channels.announce(settings, f"{voice_module.MARKS['waiting']} {title}\n{body}")
