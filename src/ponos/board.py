"""Reading the board, and the tidyings a pass does before reading it.

Everything a pass wants to know before it starts working: which tickets are to
be run now, which are waiting for their date, which have been answered since
the last run, and which are still marked as taken by a run that is no longer
alive.

One rule holds the module together: **a date on a ticket means "not before
this moment", wherever it is written.** `_moment` is the single reading of it,
and the ready column, the validated column and the calendar all ask that one
question — two readings of a date that drifted apart would be a bug nobody
would ever find.

`reconcile`, `sweep` and `close_merged` write, and belong here anyway: they say
what the board *should* have said, from what the other board, this board and
GitHub already know, and a pass runs them at its top precisely so that what it
reads next is true.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from concurrent.futures import Future
from datetime import UTC, datetime, timedelta
from typing import Any

from . import (
    conversation,
    dependencies,
    git,
    journal,
    kinds,
    priority,
    profiles,
    projectless,
    resources,
    state,
    stopping,
    store,
    subtypes,
    ticket_page,
)
from . import voice as voice_module
from .base import Base
from .projects import Project
from .question import Question

# The one reading of a board's date in the project. It lives beside the calendar
# because a date on a ticket and a date on a schedule mean the same thing, and
# two readings of them that drift apart is a bug nobody would ever find.
from .schedules import scheduled_for
from .ticket import Ticket

# How long a ticket a pass has just finished with stays out of its readings of
# the ready column. Measured: a query sees a write one to four seconds after it
# was made (see web/board.py), so a ticket failed in a second could still come
# back "ready" from the status it had before — and be run a second time.
SETTLE = 15.0

# The network, asked of the API's door at most once a minute however many
# tickets are waiting on it: (when it was asked, what it said). Never asked is
# minus infinity, not 0.0: the monotonic clock counts from the machine's boot,
# and a machine up for less than a minute would never ask at all.
NEVER = float("-inf")
_probe: tuple[float, bool] = (NEVER, True)


def _network_answers() -> bool:
    global _probe
    asked, answered = _probe
    if time.monotonic() - asked > 60:
        answered = resources.reachable()
        _probe = (time.monotonic(), answered)
    return answered


class InHand:
    """The tickets a pass is working on, held out of its readings of the board.

    It used to be every ticket the pass had *ever* started, for as long as the
    pass lasted — and a pass lasts for hours now that it refills itself. Two
    tickets run at 22:53, blocked at 23:20 and moved back to ready by hand were
    still being skipped at 23:50, with nothing anywhere to say why, while every
    new ticket went straight through. Being moved back to ready is asking for
    the ticket to be run again: it is held out only while a session of this pass
    is really on it, and `SETTLE` seconds after, for a reading begun before the
    move to stop serving the status it had before.
    """

    def __init__(self, settle: float | None = None) -> None:
        self.settle = SETTLE if settle is None else settle
        self._working: set[str] = set()
        self._projects: dict[str, str] = {}
        self._left: dict[str, float] = {}
        self._futures: dict[Future[dict[str, Any] | None], str] = {}

    def take(self, ticket_id: str, project: str = "") -> None:
        """`project` is the repository it works in, if any: see `holding`."""
        self._working.add(ticket_id)
        self._projects[ticket_id] = project
        self._left.pop(ticket_id, None)

    def holding(self, project: str) -> int:
        """How many sessions of this pass are working in that project's repository."""
        return sum(1 for name in self._projects.values() if name == project)

    def working(self) -> set[str]:
        """The tickets a session of this pass is on right now."""
        return set(self._working)

    def leave(self, ticket_id: str) -> None:
        """The pass is done with it: whatever it wrote on the board stands.

        Its browser profiles are given back here, whichever way its work
        ended: this is where every place's end goes through. Asked of
        `ponos.db`, not remembered: some are taken once the ticket is in hand
        (`Preparation.prepare`), or were by the daemon before this one.
        """
        if ticket_id in self._working and profiles.held_by(ticket_id):
            profiles.release(ticket_id)
        self._working.discard(ticket_id)
        self._projects.pop(ticket_id, None)
        self._left[ticket_id] = time.monotonic()

    def carry(
        self, future: Future[dict[str, Any] | None], ticket_id: str
    ) -> Future[dict[str, Any] | None]:
        """The ticket's session, followed to its end — see `land`."""
        self._futures[future] = ticket_id
        return future

    def land(self, done: set[Future[dict[str, Any] | None]]) -> None:
        for future in done:
            if future in self._futures:
                self.leave(self._futures.pop(future))

    def __contains__(self, ticket_id: object) -> bool:
        if ticket_id in self._working:
            return True
        left = self._left.get(str(ticket_id))
        return left is not None and time.monotonic() - left < self.settle


class Board(Base):
    """What a run knows of the board before it works on it."""

    def _moment(self, ticket: Ticket) -> datetime | None:
        """When this ticket may be acted on, or `None` if it carries no date.

        The one reading of the date property. Two columns honour it — ready,
        where it holds the work back, and validated, where it holds back the
        merge or the publication — and they must not drift apart on what a date
        means.
        """
        moment = scheduled_for(store.read(ticket.page, self.config.board.prop("due")))
        now = datetime.now().astimezone()
        if (moment is None or moment <= now) and state.network_attempts(ticket.id):
            # Put back in line by a network cut: its date has come, but a session
            # is paid for by the minute — it starts only once the API answers.
            if not _network_answers():
                return now + timedelta(minutes=1)
        return moment

    def queue(self) -> tuple[list[Ticket], list[tuple[Ticket, datetime]]]:
        """The tickets to run now, and those waiting for their date.

        Two ways in: the ready column, and a ticket the runner already handled
        that has been commented on since (see `woken`). Both are ranked and
        held back by their date the same way — once a ticket is to be run,
        what put it there changes nothing.

        A ticket carrying a date is **scheduled**, not merely deadlined: it is
        left alone until that moment comes. Which is the only reading that means
        anything here — a ticket without a date starts within seconds of being
        made ready, so a date can only be there to say "not yet".

        Among the tickets that may run, order settles who goes first when more
        are ready than `max_concurrent` allows: what the credit interrupted
        before what was never begun, then the highest priority score (0 to
        100, see `priority`), then the one whose date passed longest ago, then
        age. Interrupted first because it is the one
        already half done — its branch carries commits, its session can be
        picked back up, and leaving it behind a fresh ticket is how a board
        spends the returning credit on starting things rather than on finishing
        them. Age last, so that nothing is starved by a steady trickle of newer
        work.
        """
        tickets = [Ticket(page) for page in self.client.query(self.database, self._ready_filter())]
        tickets += self.woken()
        tickets = self._after(tickets)
        interrupted = self.parked(tickets)
        now = datetime.now().astimezone()

        eligible: list[Ticket] = []
        waiting: list[tuple[Ticket, datetime]] = []
        moments: dict[str, float] = {}
        for ticket in tickets:
            moment = self._moment(ticket)
            if moment and moment > now:
                waiting.append((ticket, moment))
                continue
            moments[ticket.id] = moment.timestamp() if moment else float("inf")
            eligible.append(ticket)

        def rank(ticket: Ticket) -> tuple[int, int, float, str]:
            value = store.read(ticket.page, self.config.board.prop("priority"))
            return (
                0 if ticket.id in interrupted else 1,
                -priority.score(value),
                moments[ticket.id],
                ticket.page.raw.get("created_time", ""),
            )

        return sorted(eligible, key=rank), sorted(waiting, key=lambda pair: pair[1])

    def _after(self, tickets: list[Ticket]) -> list[Ticket]:
        """The tickets whose « Après » are all done or validated; the others held in ready.

        Those held are kept on `self._waiting_on`, with what they wait for, so
        that a pass leaves their comments alone — they are work about to happen
        — and the journal says it once, when it changes rather than at every
        reading. The card says it by itself (see `web/board.held`).

        Each ticket named is asked of the board once per reading, and only
        for a ready ticket that names one: a board that uses no « Après »
        costs not a request more. A ticket named that the board cannot give
        back right now holds the one waiting on it, for this reading only —
        a ticket started a pass late costs nothing, one started too early
        costs a session.
        """
        settings = self.config.board
        column = settings.prop("after")
        if not column:
            self._waiting_on = {}
            return tickets
        status = settings.prop("status")
        done = [settings.state(key) for key in dependencies.FINISHED]
        lookup = self._lookup()

        free: list[Ticket] = []
        waiting: dict[str, tuple[Ticket, str]] = {}
        for ticket in tickets:
            unmet = dependencies.unmet(ticket.page, column, status, done, lookup)
            if unmet:
                waiting[ticket.id] = (ticket, dependencies.said(unmet))
            else:
                free.append(ticket)
        for key, (ticket, said) in waiting.items():
            if self._waiting_on.get(key, (None, ""))[1] != said:
                self.say(f"  … {ticket.title} — waiting for: {said}")
        self._waiting_on = waiting
        return free

    def _lookup(self) -> Callable[[str], store.Page | None]:
        """A ticket named under « Après », asked of the board once per reading.

        One that is gone holds nothing back (None); one the board cannot give
        back right now is a page with no status, which holds its ticket for
        this reading only.
        """
        pages: dict[str, store.Page | None] = {}

        def lookup(key: str) -> store.Page | None:
            if key not in pages:
                try:
                    page = self.client.page(key)
                    gone = page.raw.get("in_trash") or page.raw.get("archived")
                    pages[key] = None if gone else page
                except store.Missing:
                    pages[key] = None
                except store.StoreError:
                    pages[key] = store.Page(key, "", "")
            return pages[key]

        return lookup

    def release(self) -> list[dict[str, Any]]:
        """The waiting tickets whose moment has come, moved to ready — or to blocked.

        A waiting ticket (see `config.STATUS`) waits for its date, for the
        tickets it comes after, or both. Once the date is past and every one of
        those is done or validated, it goes to ready, and the daemon is told by
        the write itself (`ledger._nudge`). A ticket it comes after that was
        cancelled will never finish: that is no longer a wait but a decision —
        drop that dependency, or give this one up too — so the ticket is
        blocked, saying which one, and asked like any other block.

        Read off the waiting column alone, and cheap enough to be asked every
        few seconds: the column is short, and the tickets named are rows of
        `ponos.db`. Returns what is to go into the history: the blocks.
        """
        settings = self.config.board
        status = settings.prop("status")
        waiting = settings.state("waiting")
        kind = self.client.schema(self.database).get(status, "status")
        pages = self.client.query(self.database, {"property": status, kind: {"equals": waiting}})
        if not pages:
            return []
        now = datetime.now().astimezone()
        column = settings.prop("after")
        done = [settings.state(key) for key in dependencies.FINISHED]
        cancelled = settings.state("cancelled") if self.cancelled_column() else ""
        lookup = self._lookup()
        results: list[dict[str, Any]] = []
        for page in pages:
            ticket = Ticket(page)
            unmet = dependencies.unmet(page, column, status, done, lookup) if column else []
            lost = dependencies.given_up(unmet, status, cancelled)
            if lost and self.dry_run:
                self.say(
                    f"  (dry run) {ticket.title} — would be blocked: an awaited ticket was cancelled"
                )
                continue
            if lost:
                named = dependencies.said(lost)
                reason = self.voice.say(
                    "after-cancelled" if len(lost) == 1 else "after-cancelled-many", tickets=named
                )
                results.append(
                    self._fail(
                        ticket,
                        reason,
                        code="ticket.after-cancelled",
                        blocked=True,
                        question=Question(
                            ask=self.voice.say("after-cancelled-ask", tickets=named),
                        ),
                    )
                )
                continue
            moment = self._moment(ticket)
            if unmet or (moment is not None and moment > now):
                continue
            if self.dry_run:
                self.say(f"  (dry run) {ticket.title} — would be made ready")
                continue
            if self._claim(ticket, **{status: settings.state("ready")}):
                self.say(f"  ↺ {ticket.title} — its wait is over: ready")
        return results

    def ready(self) -> list[Ticket]:
        return self.queue()[0]

    def _ready_filter(self) -> dict[str, Any]:
        status_property = self.config.board.prop("status")
        kind = self.client.schema(self.database).get(status_property, "status")
        return {"property": status_property, kind: {"equals": self.config.board.state("ready")}}

    def _woken_filter(self) -> dict[str, Any]:
        """Every status but the ones that already speak for a ticket.

        Ready is on its way, and so is waiting, only later; running is in
        flight, in review is waiting on a merge, validated is about to be
        carried out, and done is done: a comment on a ticket that came back
        with its pull request is a conversation about the work, not a request
        to do it again. Cancelled is given up on, and a
        word under it is not the runner's to take as an order — only on a board
        that offers it, since a filter on an option the board does not know is
        refused. The same for paused, which you stopped on purpose: a word under
        it is not the order to carry on. What is left is where a run leaves a
        ticket it could not finish — which is precisely where an answer is
        expected.
        """
        status_property = self.config.board.prop("status")
        kind = self.client.schema(self.database).get(status_property, "status")
        settled = {
            self.config.board.state(key)
            for key in ("done", "review", "validated", "ready", "running", "waiting")
        }
        if self.cancelled_column():
            settled.add(self.config.board.state("cancelled"))
        if self.paused_column():
            settled.add(self.config.board.state("paused"))
        return {
            "and": [
                {"property": status_property, kind: {"does_not_equal": value}}
                for value in sorted(settled)
            ]
        }

    def waiting_flag(self) -> str:
        """The checkbox a ticket waits for credit under, or "" without one.

        Optional, like every column past the first few, and asked of the schema
        rather than assumed: a board built before it has no such property, and
        the credit then stops the runner exactly as it did before — silently,
        with the tickets left where they were and nothing on the board to say
        why. Which is the whole argument for a property over a status option:
        what happened to the ticket is that nothing happened to it, and an
        eighth column would have said it left the board.

        The type is checked too. A "Waiting for credit" that somebody made a
        text column is not this: writing `True` into it would read as the word
        "True" on the board, and querying it would fail the whole pass.
        """
        name = self.config.board.prop("waiting")
        try:
            return name if self.client.schema(self.database).get(name) == "checkbox" else ""
        except store.StoreError:
            return ""

    def plan_flag(self) -> str:
        """The « Plan d'abord » checkbox, or "" on a board without one.

        Asked of the schema, type included, as `waiting_flag`: a board built
        before it has none. Its tickets run as they always did, unless their
        project's rule plans them first: nothing is ticked then, the plan
        proposed in the comments is what carries it on — see planning.py.
        """
        name = self.config.board.prop("plan")
        try:
            return name if self.client.schema(self.database).get(name) == "checkbox" else ""
        except store.StoreError:
            return ""

    def type_column(self) -> str:
        """The column a ticket's type is read from, or "" on a board without one.

        Asked of the schema, like `waiting_flag`: a board built before the types
        existed has no such column, and its tickets run the way they always ran
        — by what their project holds — rather than being classified into a
        column nobody can see. `init` adds it.
        """
        name = self.config.board.prop("type")
        try:
            return name if name in self.client.schema(self.database) else ""
        except store.StoreError:
            return ""

    def subtype_column(self) -> str:
        """The column a code ticket's sub-type is read from, or "" without one.

        Asked of the schema like `type_column`: a board built before sub-types
        reads them off the title's prefix alone, and never asks a session for a
        value it has nowhere to keep.
        """
        name = self.config.board.prop("subtype")
        try:
            return name if name in self.client.schema(self.database) else ""
        except store.StoreError:
            return ""

    def backfill_subtypes(
        self, write: bool = True, closed: bool = False
    ) -> list[tuple[store.Page, str]]:
        """The code tickets whose empty sub-type their title's prefix says.

        The prefix and nothing else — a session per old ticket would cost more
        than the column is worth, and a guess is not a fact about the past. A
        value already there is never touched, nor a ticket whose type is not
        Code. `write` off, nothing is written: it says what would be.

        Done and cancelled tickets only when `closed` says so: writing on one
        is editing it, and a done ticket the runner did not close itself is
        dated by its last edit in the statistics (web/statistics.py) — a year
        of closings would all land today. The console reads their prefix
        instead, so they are counted all the same.
        """
        column = self.subtype_column()
        if not column:
            return []
        settings = self.config.board
        ended = {settings.state("done"), settings.state("cancelled")}
        filled: list[tuple[store.Page, str]] = []
        for page in self.client.query(self.database):
            if self.kind(Ticket(page)) != "code":
                continue
            if not closed and str(store.read(page, settings.prop("status")) or "") in ended:
                continue
            if str(store.read(page, column) or "").strip():
                continue
            key = subtypes.from_prefix(page.title)
            if not key:
                continue
            if write:
                self.client.update(self.database, page.id, {column: subtypes.option(key)})
            filled.append((page, key))
        return filled

    def kind(self, ticket: Ticket) -> str:
        """The type written on the ticket, as one of `kinds.KINDS`, or "".

        "" for an empty cell and for an option that is none of the four alike:
        the first is classified before the ticket runs, and the second is run
        the way it always was — see `Preparation._kind`.
        """
        return self.config.board.kind_of(
            str(store.read(ticket.page, self.config.board.prop("type")) or "")
        )

    def kind_name(self, key: str) -> str:
        """How the board spells that type, for the runner to write it.

        The spelling the board already offers when the file names none, so that
        a board built in French is written “Rédaction” rather than given a second
        option that means the same thing.
        """
        settings = self.config.board
        names = settings.kind_names(key)
        if len(names) > 1:
            try:
                offered = self.client.options(self.database, settings.prop("type"))
            except store.StoreError:
                offered = []
            for name in names:
                if name in offered:
                    return name
        return names[0]

    def priority_cell(self, score: int) -> int | str:
        """A priority score as the board's column takes it — see `priority.cell`.

        The number on a board that has migrated, the nearest word on one whose
        column is still a select: a runner updated first must not fill that
        select with options named "75".
        """
        try:
            kind = self.client.schema(self.database).get(self.config.board.prop("priority"))
        except store.StoreError:
            kind = None
        return priority.cell(score, kind)

    def parked(self, tickets: list[Ticket]) -> set[str]:
        """Which of these the credit stopped, rather than never started.

        Read off the tickets already in hand instead of by a query of its own:
        a parked ticket never left its column, so the ready one brought it back
        like any other. That is the attribute earning its keep — an eighth column
        meant a second query per pass, and a board where a ticket disappeared
        from under you between two passes.
        """
        flag = self.waiting_flag()
        if not flag:
            return set()
        held = {ticket.id for ticket in tickets if store.read(ticket.page, flag)}
        # Said only by a pass that can act on it. A wait lasts hours, and a pass
        # that will start nothing announcing what it is not starting would be
        # the whole of the journal by the time the window rolls over.
        if held and not self.under_reserve():
            self.say(f"  ▶ {len(held)} ticket(s) waiting for credit — picked up first")
        return held

    def woken(self) -> list[Ticket]:
        """Tickets this runner has already reported on, and answered since.

        A comment is how a ticket is answered: a run that ends `blocked` leaves
        its question on the page, and the reply lands underneath. That reply is
        now the whole gesture — no need to also move the ticket back to the
        ready column. It rejoins the queue and is claimed like any other, so it
        goes to "in progress" for as long as the new run lasts.

        Narrow on purpose, because not every comment is an instruction. A
        ticket wakes only if this runner reported on it and someone else has
        had the last word since: a ticket it never touched belongs to a
        conversation of yours, and one handled by another host is that host's
        to pick up. The report the next run posts is also what closes the
        ticket again — without it, the same comment would wake it forever.
        """
        woken: list[Ticket] = []
        for page in self.client.query(self.database, self._woken_filter()):
            ticket = Ticket(page)
            if not self._answered(ticket):
                continue
            self.say(f"  ↻ {ticket.title} — answered in a comment, picked up again")
            woken.append(ticket)
        return woken

    def _answered(self, ticket: Ticket) -> bool:
        """Did someone have the last word on a ticket this runner reported on?

        Two kinds of comment are not that last word. What the runner itself said
        in the thread since — an answer it gave is not an instruction it was
        given. And a comment that *names* it: naming it is how you ask it to
        speak rather than to work, and `converse` is what picks that up.
        Everything else under a report is still an answer to a question a run
        asked, and still puts the ticket back in the queue — an answer relayed
        from Telegram or Slack included, which wears the runner's token and is
        nonetheless yours.

        Which machine reported is read off the board's Agent column rather than
        off the comment: reports open on a verdict now, not on a host, and the
        column is where the host was always written down anyway. An empty one
        is a ticket no run has claimed, which is most of a backlog: its comments
        are read all the same, as a report is what decides.
        """
        agent = str(store.read(ticket.page, self.config.board.prop("agent")) or "")
        if agent and agent != self.agent_label:
            return False
        try:
            comments = self.comments(ticket.page.id)
        except store.StoreError:
            # Comments the integration cannot read already cost a ticket its
            # discussion; they are not going to become a reason to run it again.
            # `discussion` is where that is said out loud, once per ticket.
            return False
        reports = [
            index for index, comment in enumerate(comments) if voice_module.is_report(comment.text)
        ]
        if not reports:
            return False
        me = self.myself()
        # What the runner has said in the comments since its report is not an
        # answer to it — that is the whole point of being able to talk here.
        since = [
            comment for comment in comments[reports[-1] + 1 :] if not conversation.ours(comment, me)
        ]
        if not since:
            return False
        return not conversation.addressed(since[-1].text, self.spellings())

    def myself(self) -> str:
        """The runner's own identity on the board, or "" if the board would not say.

        Asked once per run, and never a reason to fail one: without it the
        runner falls back on recognising its own signature, which is enough to
        tell a report from an answer and not enough to answer comments — see
        `converse`.
        """
        if self._me is None:
            try:
                self._me = self.client.me()
            except store.StoreError as error:
                self._me = ""
                self._identity_error = voice_module.line(error)
        return self._me

    def spellings(self) -> tuple[str, ...]:
        """Every way of naming the runner in a comment, resolved once per run.

        The runner's own name comes from the board and a run must not fail for
        want of it: without it, the word and the built-in aliases are still
        every name anybody types.
        """
        if self._spellings is None:
            try:
                integration = self.client.my_name()
            except store.StoreError:
                integration = ""
            self._spellings = conversation.names("", integration)
        return self._spellings

    def _project_of(self, ticket: Ticket) -> Project:
        """The ticket's project, or none at all. Never a failure: a conversation
        about a ticket whose repository has moved is still a conversation."""
        relation = store.read(ticket.page, self.config.board.prop("project")) or []
        if not relation or projectless.is_it(relation[0]):
            # « Sans projet » is no project: see projectless.py.
            return Project(name="", path=None, page_id=projectless.ID)
        try:
            return self.resolver.resolve(self.client, relation[0])
        except (LookupError, store.StoreError):
            return Project(name="", path=None)

    def _body(self, ticket: Ticket, *, done: bool = False) -> str:
        """The ticket's mission — the one part of its page a session is told.

        What the runner wrote under « What was done » stays out: the comments
        already carry each session's report, and a page read whole handed the
        next session every earlier one again (ticket_page.py). `done` adds the
        result under the mission — the last report, for a ticket from before
        results had a part of their own — for the one session whose work it
        is: the publication of that text.
        """
        try:
            text = self.client.blocks_text(ticket.page.id, live=False)
        except store.StoreError:
            return ""
        parts = ticket_page.split(text)
        delivered = parts.result or parts.report
        if done and delivered:
            return f"{parts.mission}\n\n---\n\n{delivered}".strip()
        return parts.mission

    def cancelled_column(self) -> bool:
        """Does this board offer a cancelled option of its own?

        Optional, like validated: a board without it has no such gesture, and
        nothing else changes. One that points it at a status the runner moves
        tickets through has none either — a cancelled ticket that is `done`
        is a done one, and one that is `ready` would be run.
        """
        settings = self.config.board
        cancelled = settings.state("cancelled")
        others = ("ready", "running", "review", "validated", "done", "blocked", "paused")
        if not cancelled or cancelled in (settings.state(key) for key in others):
            return False
        return cancelled in self.client.options(self.database, settings.prop("status"))

    def paused_column(self) -> bool:
        """Does this board offer a paused option of its own?

        Optional like cancelled, and for the same reasons: a board without it
        cannot be told to leave a ticket alone, and a `paused` that is a status
        the runner moves tickets through would be a ticket stopped and run
        anyway. Asked before every filter on it — a board refuses an option it
        does not know.
        """
        settings = self.config.board
        paused = settings.state("paused")
        others = ("ready", "running", "review", "validated", "done", "blocked")
        if not paused or paused in (settings.state(key) for key in others):
            return False
        return paused in self.client.options(self.database, settings.prop("status"))

    def requested(self, reference: str) -> list[Ticket]:
        """The one ticket `run --ticket` names, whatever its status — but cancelled.

        Whatever its status, because naming a ticket is asking for it. Not a
        cancelled one: that is a ticket somebody gave up on, and running it
        because its link was still in a shell history would be undoing that.
        """
        page_id = reference.strip()
        if "://" in page_id:
            page_id = page_id.split("?")[0].rstrip("/").rsplit("/", 1)[-1].rsplit("-", 1)[-1]
        ticket = Ticket(self.client.page(page_id.replace("-", "")))
        settings = self.config.board
        if self.cancelled_column() and store.read(
            ticket.page, settings.prop("status")
        ) == settings.state("cancelled"):
            self.say(f"Requested ticket is cancelled — not run: {ticket.title}")
            return []
        self.say(f"Requested ticket: {ticket.title}")
        return [ticket]

    def sweep(self) -> int:
        """Put back tickets a dead runner left claimed.

        Only the scheduler sweeps, and there is one on a machine (see
        `state.scheduling`): a ticket still marked "in progress" under this
        host's name, that it holds no session of and that no session written
        down for adoption is on, was therefore abandoned — by a reboot or a
        crash between two sessions. It goes back to ready rather than staying
        stuck for good.

        Back to ready, but **not** when it was claimed for a publication. A
        ticket taken from the validated column was work somebody had already
        accepted; re-doing it is not recovery, and re-publishing it is the one
        mistake this must not make — the post may well have gone out just before
        the machine died. So it goes to blocked with the question spelled out,
        and moving it back to validated is a click if it never went out.
        Where it was taken from is remembered locally, which is enough: only
        this host's own claims are ever recovered here.

        A two-minute grace covers clock skew, and a ticket claimed by another
        machine is left alone: only this host can know its own runs are over.
        Which machine took it is the agent column — and a board without that
        column cannot say. Skipping everything there was the old answer, and it
        left fourteen tickets in progress for a whole afternoon with no session
        behind any of them. So there, every ticket in progress is taken to be
        this host's, which is true of a board one machine runs, and the only
        thing that can be known: doctor says what it costs with two.

        Never one this scheduler holds, whichever: a ticket it has claimed is
        work, not a leftover.

        Either way the card's line is emptied: only `Live.close` does it after
        a session, and a run that was killed never got there — a ticket back in
        ready would go on showing its last step as though it still ran. And its
        run in the journal is closed, first and whatever the board answers: it
        is this machine's to close, the board has no say in it.
        """
        # A session written down for adoption is going, whoever followed it:
        # its run stays open, and its ticket stays in progress.
        adopted = {row["ticket"] for row in state.sessions()}
        closed = journal.interrupted(stopping.live() | adopted)
        if closed:
            self.say(f"  ↺ {closed} run(s) left open by a dead runner, closed")
        status_property = self.config.board.prop("status")
        agent = self.config.board.prop("agent")
        try:
            schema = self.client.schema(self.database)
            kind = schema.get(status_property, "status")
            signed = agent in schema
            running = self.client.query(
                self.database,
                {
                    "property": status_property,
                    kind: {"equals": self.config.board.state("running")},
                },
            )
        except store.Unreachable:
            raise
        except store.StoreError as error:
            self.say(f"  ! the tickets in progress could not be read: {voice_module.line(error)}")
            return 0
        recovered = 0
        for page in running:
            ticket = Ticket(page)
            # One page that refuses a write is that page's business: the others
            # are seen to all the same.
            try:
                if ticket.id in self._claimed or ticket.id in adopted:
                    continue
                if signed and store.read(page, agent) != self.agent_label:
                    continue
                edited = page.raw.get("last_edited_time", "")
                try:
                    age = datetime.now(UTC) - datetime.fromisoformat(edited)
                except ValueError:
                    age = timedelta(days=1)
                if age < timedelta(minutes=2):
                    continue
                origin = state.claims().get(ticket.id, "")
                said = self.voice
                stopped = said.say("abandoned", minutes=said.minutes(age.total_seconds()))
                if origin and origin != self.config.board.state("ready"):
                    self.say(
                        f"  ↺ {ticket.title} — publication interrupted, asking rather than redoing"
                    )
                    interrupted = said.say("publication-interrupted", origin=origin)
                    self._set(
                        ticket,
                        **{
                            status_property: self.config.board.state("blocked"),
                            **self._blocked_by("worktree.interrupted"),
                        },
                        **self._refusal_cleared(ticket),
                    )
                    asked = said.question(Question(ask=said.sentence(interrupted)))
                    self._comment(ticket, said.report(said.verdict("blocked"), *asked))
                    self._tell(
                        "blocked",
                        ticket,
                        "blocked",
                        "\n".join(asked),
                        ask=True,
                        code="worktree.interrupted",
                        summary=interrupted,
                    )
                    state.release(ticket.id)
                    recovered += 1
                    continue
                self.say(f"  ↺ {ticket.title} — claimed but no run alive, put back")
                self._set(
                    ticket,
                    **{status_property: self.config.board.state("ready")},
                    **self._refusal_cleared(ticket),
                )
                self._comment(
                    ticket,
                    said.report(said.verdict("requeued", stopped), said.say("abandoned-requeued")),
                )
                state.release(ticket.id)
                recovered += 1
            except store.Unreachable:
                raise
            except store.StoreError as error:
                self.say(f"  ! {ticket.title} — not put back: {voice_module.line(error)}")
        # A note of a claim whose ticket is no longer in progress: let go of
        # some other way — moved by hand, or by a run that died before it could
        # say so. Kept, it would go on holding a worktree (see cleanup.py) and
        # turn the ticket's next claim into a publication "interrupted".
        working = {Ticket(page).id for page in running} | self._claimed | adopted
        for orphan in set(state.claims()) - working:
            state.release(orphan)
        return recovered

    def close_merged(self) -> int:
        """Close the tickets whose pull request has been merged.

        A pull request is not the end of a ticket: it is a question asked of
        you. The ticket waits in "in review" until you answer it by merging —
        and merging is the answer, so nobody should have to move the ticket by
        hand afterwards.

        Asked at the start of every run rather than by a watcher of its own: the
        runner already wakes up on a timer, and a second one would only be a
        second thing to install, to enable and to forget. `interval_seconds` is
        the cadence of this too.

        A board whose `review` and `done` are the same status has nowhere for a
        ticket to wait, so there is nothing to look at.
        """
        review = self.config.board.state("review")
        if review == self.config.board.state("done"):
            return 0
        status_property = self.config.board.prop("status")
        try:
            kind = self.client.schema(self.database).get(status_property, "status")
            pages = self.client.query(
                self.database, {"property": status_property, kind: {"equals": review}}
            )
        except store.Unreachable:
            raise
        except store.StoreError as error:
            self.say(f"  ! the tickets in review could not be read: {voice_module.line(error)}")
            return 0
        closed = 0
        waiting: list[store.Page] = []
        for page in pages:
            url = str(store.read(page, self.config.board.prop("pull_request")) or "")
            if not url.startswith("http"):
                continue
            if git.pull_request_state(url, self.config.github) != "MERGED":
                waiting.append(page)
                continue
            ticket = Ticket(page)
            # As in `sweep`: a refusal stops this ticket, not the others.
            try:
                said = self.voice
                self.say(f"  ✓ {ticket.title} — pull request merged, moved to done")
                self._set(
                    ticket,
                    **{status_property: self.config.board.state("done")},
                    **self._refusal_cleared(ticket),
                )
                self._comment(
                    ticket, said.report(said.verdict("merged", said.pull_request(url)), url)
                )
                state.keep_rework(ticket.id, 0, False)
                state.drop_review(ticket.id)
                closed += 1
            except store.Unreachable:
                raise
            except store.StoreError as error:
                self.say(f"  ! {ticket.title} — not closed: {voice_module.line(error)}")
        # The ones still open are the ones whose CI is worth knowing.
        self.follow_ci(waiting)
        self.follow_reviews(waiting)
        return closed

    def _again(self, hand: InHand) -> list[Ticket]:
        """The tickets a freed place can be filled with, board read afresh.

        Read afresh on purpose: a pass that lasts hours must not run on the
        board it saw at the top of the hour. The comments are dropped so that a
        ticket answered mid-pass wakes up (see `woken`), and the answers typed
        in Telegram or Slack are written onto their tickets first, so a "yes"
        sent five minutes ago is in that very reading.

        `converse` is *not* called here, and that is deliberate rather than
        forgotten: answering a comment starts a session of its own, and doing it
        alongside a full pool would put more sessions in flight than
        `max_concurrent` allows. A question asked during a long pass is
        therefore still answered by the next pass — which is one ticket's worth
        of work away, not the whole board's, now that a place is filled as soon
        as it frees.

        And a board that will not answer leaves the place empty rather than
        failing the pass: the sessions in flight are hours of work, and a
        refusal here is the next completion's problem.
        """
        self._comments.clear()
        self.answers()
        try:
            tickets, waiting = self.queue()
        except store.StoreError as error:
            self.say(f"  ! the board could not be read again: {voice_module.line(error)}")
            return []
        fresh = [ticket for ticket in tickets if ticket.id not in hand]
        # In the column and in a session of this pass at once: moved back to
        # ready while it ran. It is run again — once that session is over, not
        # beside it.
        self._holding = {ticket.id: (ticket, "running") for ticket in tickets if ticket.id in hand}
        # Queued or held for later, both are work about to happen: `converse`
        # leaves them alone, because their comments are going into a prompt.
        self._claimed |= (
            {ticket.id for ticket in fresh}
            | {ticket.id for ticket, _ in waiting}
            | set(self._waiting_on)
        )
        if fresh:
            self.say(f"  ↺ {len(fresh)} ticket(s) ready since — filling the free place(s).")
        return fresh

    def in_repository(self, ticket: Ticket) -> str:
        """The project whose repository this ticket's session works in, or "".

        Where the pull requests it opens come from, which is what
        `max_concurrent_per_project` counts: a text or an external action
        touches no file of it, whatever project it is written for.
        """
        project = kinds.worked_in(self._project_of(ticket), self.kind(ticket))
        return project.name if project.is_code else ""

    def pick(self, queued: list[Ticket], hand: InHand) -> Ticket | None:
        """Take the first queued ticket whose project has a place left, and put it in hand.

        `max_concurrent_per_project` is why it is not always the first of the
        queue: pull requests of one repository written side by side touch the
        same files, so a project already at its number waits, and the ticket
        behind it — another project's — goes first. The tickets passed over stay
        queued, and say why on the board. A ticket a session of this pass is
        already on is dropped from the queue, as it always was.

        A browser profile is the other thing a ticket may wait for: one that
        names a profile somebody holds stays queued the same way, and the one
        behind it goes first — see profiles.py. Taken here, with the place.
        """
        limit = max(1, self.config.runner.max_concurrent_per_project)
        index = 0
        while index < len(queued):
            ticket = queued[index]
            if ticket.id in hand:
                queued.pop(index)
                continue
            name = self.in_repository(ticket)
            if name and hand.holding(name) >= limit:
                self._holding.setdefault(ticket.id, (ticket, "project"))
                index += 1
                continue
            if busy := self.take_profiles(ticket):
                self._holding[ticket.id] = (ticket, "browser")
                self._busy_profiles[ticket.id] = ", ".join(busy)
                index += 1
                continue
            queued.pop(index)
            if self._holding.get(ticket.id, (None, ""))[1] in ("project", "browser"):
                del self._holding[ticket.id]
            self._busy_profiles.pop(ticket.id, None)
            hand.take(ticket.id, name)
            return ticket
        return None

    def take_profiles(self, ticket: Ticket, kind: str = "") -> list[str]:
        """Take the browser profiles the ticket needs; those somebody else holds, if any.

        All or none (`profiles.take`), given back when the ticket leaves the
        hand of its pass. Nothing for a ticket that needs none. `kind` is what
        it runs as, when its page does not say it.
        """
        needed = self._profiles_needed(ticket, kind or self.kind(ticket))
        if not needed or self.dry_run:
            return []
        return profiles.take(needed, ticket.id)

    def _profiles_needed(self, ticket: Ticket, kind: str) -> tuple[str, ...]:
        """The profiles a ticket needs (`profiles.needed`) — its body read again only once edited.

        `pick` asks at every free place, twice a second while a ticket waits
        for a profile: its body is read once per edit, not once per turn.
        """
        if not self.config.browsers.profiles:
            return ()
        acting = kind in profiles.ACTING
        stamp = (str(ticket.page.raw.get("last_edited_time") or ""), acting)
        known = self._needs.get(ticket.id)
        if known is not None and known[0] == stamp:
            return known[1]
        try:
            body = ticket_page.mission(self.client.blocks_text(ticket.page.id, live=False))
        except store.StoreError:
            body = ""
        relation = store.read(ticket.page, self.config.board.prop("project")) or [""]
        needed = profiles.needed(self.config, body, acting=acting, project=str(relation[0]))
        self._needs[ticket.id] = (stamp, needed)
        return needed

    def explain(
        self, queued: list[Ticket], width: int, *, limited: bool = False, done: bool = False
    ) -> None:
        """Write down why each ready ticket this pass knows of is still waiting.

        A ready column that stays full while nothing says why reads as a broken
        runner — which is how two tickets waited for half an hour unnoticed.
        Only what this pass alone knows is written here: a session of its own
        still on the ticket, every place taken, or `--limit` reached. What
        anybody can read elsewhere — a date, the credit, the reserve, the timer
        — the console says by itself (see `web/board.held`).

        Written to the journal when it changes rather than at every look: at the
        timer's cadence, the same line would be the whole of it within an hour.
        `done` is the pass ending: nothing it held is held any more.
        """
        if done:
            self._holding = {}
        reasons = dict(self._holding)
        crowded = "limit" if limited else "places"
        limit = max(1, self.config.runner.max_concurrent_per_project)
        for ticket in queued:
            reasons.setdefault(ticket.id, (ticket, crowded))
        if {key: why for key, (_, why) in reasons.items()} == self._explained and not done:
            return
        if not self.dry_run:
            state.hold(
                {
                    key: (
                        why,
                        {
                            "places": str(width),
                            "project": str(limit),
                            "browser": self._busy_profiles.get(key, ""),
                        }.get(why, ""),
                    )
                    for key, (_, why) in reasons.items()
                }
            )
        for key, (ticket, why) in reasons.items():
            if (self._explained or {}).get(key) == why:
                continue
            said = {
                "running": "a session is still on it — run again once it ends",
                "places": f"all {width} place(s) taken — it starts at the next free one",
                "limit": "--limit reached for this run",
                "project": f"its project already holds {limit} place(s) — it starts when one frees",
                "browser": f"its browser profile {self._busy_profiles.get(key, '')} is in use "
                "— it starts once it is given back",
            }[why]
            self.say(f"  … {ticket.title} — waiting: {said}")
        self._explained = {key: why for key, (_, why) in reasons.items()}
