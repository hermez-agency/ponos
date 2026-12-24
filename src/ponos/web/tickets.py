"""The board and its tickets: reading them, opening one, writing one, moving one.

The chapter the console is mostly made of, and the one that holds the board to
the board's word: a card is a row of the tickets database read as the runner reads
it, a ticket opened is its page flattened as a session would be given it, and
a move is a write queued for the same page — `board.py` says why it waits in a
queue rather than in the browser. Which columns are drawn, which choices a new
ticket is offered and which gestures a card offers are all read off the board
itself: a button for a column the board does not have is a button that fails.
"""

from __future__ import annotations

import json
import logging
import shutil
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .. import (
    __version__,
    blocks,
    board_journal,
    ci,
    credits,
    db,
    dependencies,
    disk,
    estimates,
    git,
    ids,
    journal,
    later,
    models,
    naming,
    pause,
    preview,
    project_settings,
    projectless,
    session,
    state,
    stopping,
    store,
    subtypes,
    ticket_page,
    timestamps,
    vault,
    worktime,
)
from .. import attempts as attempts_module
from .. import effort as effort_module
from .. import goals as goals_module
from .. import kinds as kinds_module
from .. import priority as priority_module
from .. import results as results_module
from .. import tickets as tickets_module
from .. import transitions as transitions_module
from ..config import VALIDATED, BoardNames, state_dir
from ..schedules import scheduled_for
from ..ticket import short_id
from . import board as board_module
from . import lineage, live, touches
from .base import Base

# And the board's own shape on the same cadence, for the same reason: the board
# client caches a database for its lifetime, which for the console is days. A
# column added on the board — the validated one, most of all — has to appear
# without anyone restarting anything.
SCHEMA_TTL = 600

logger = logging.getLogger(__name__)

# How long a pause or an abandon waits for the run to say the session is gone.
# The session is given its grace to end on SIGTERM, then its containers are
# taken down: a minute covers a slow one, and a run that is not there costs
# nothing because it is not waited for.
STOP_WAIT_SECONDS = 60


# The columns, in the order they are meant to be read. Anything the board
# carries that is none of them is a draft, so it is never hidden. The drafts
# come before them, whether or not the board names its own — see `_keys`.
# Blocked follows running: a ticket waiting on an answer is a ticket in
# progress that stopped, so it is read next to it, and so is paused, which is
# one that you stopped. Cancelled closes the row, beside done: the two ends a
# ticket can come to. Waiting comes before ready, the way a ticket goes: its
# moment comes, then a place. This is the one order — the console, the filters
# and the MCP tools all take it from here.
COLUMNS = (
    "waiting",
    "ready",
    "running",
    "blocked",
    "paused",
    "review",
    "validated",
    "done",
    "cancelled",
)

# How many tickets of each closed column `/api/board` answers, unless asked for
# all of them (`closed=all`): the last ones to change. 1 855 done tickets out of
# 2 110 were 1.9 of the 2.2 MB every reader of the board was sent, to look at
# the open ones; a ticket just closed is still there.
CLOSED = 50
CLOSED_COLUMNS = ("done", "cancelled")

# Who reads the board again behind an answer already given, so that ten
# readers past the watcher's period start one read, not ten. See `served_board`.
_BEHIND = threading.Lock()


def _closed(board: dict[str, Any], every: bool) -> dict[str, Any]:
    """`board` with only the `CLOSED` latest tickets of each closed column — all of them with `every`.

    The rest are counted in `hidden`, column by column, so that a reader knows
    there are more and how to ask for them.
    """
    if every:
        return board
    latest: dict[str, list[dict[str, Any]]] = {}
    for ticket in board["tickets"]:
        if ticket.get("column") in CLOSED_COLUMNS:
            latest.setdefault(ticket["column"], []).append(ticket)
    kept: set[int] = set()
    hidden: dict[str, int] = {}
    for column, tickets in latest.items():
        tickets.sort(key=lambda ticket: timestamps.sortable(ticket.get("edited")), reverse=True)
        kept.update(id(ticket) for ticket in tickets[:CLOSED])
        if len(tickets) > CLOSED:
            hidden[column] = len(tickets) - CLOSED
    if not hidden:
        return board
    return {
        **board,
        "tickets": [
            ticket
            for ticket in board["tickets"]
            if ticket.get("column") not in CLOSED_COLUMNS or id(ticket) in kept
        ],
        "hidden": hidden,
    }


def _kept_path() -> Path:
    return state_dir() / "web" / "board.json"


# How long « Run now » waits for the daemon's answer.
LAUNCH_WAIT = 30.0


class Tickets(Base):
    # -- reading --------------------------------------------------------------

    def board(self, max_age: float = 0.0) -> dict[str, Any]:
        """Every ticket, grouped the way the board groups them.

        With a `max_age`, the board last drawn is handed out again while it is
        younger than that and no write from the console came after it. The
        watcher reads the board every `poll_seconds` anyway; a page asking for the
        board, its goals and its statistics meanwhile was three more queries of
        the same database, and every run, the whole history and the sync
        journal read again to dress the same cards. And one reader at a time:
        two asking together at the start each made a full read, the second
        never seeing what the first held.
        """
        if getattr(self, "_drawing", None) is None:
            self._drawing = threading.Lock()
        with self._drawing:
            written = getattr(getattr(self, "watch", None), "nudges", 0)
            drawn: tuple[float, int, dict[str, Any]] | None = getattr(self, "_drawn", None)
            if drawn is not None and drawn[1] == written and time.monotonic() - drawn[0] < max_age:
                return drawn[2]
            started = time.monotonic()
            payload = self._draw()
            self._drawn = (started, written, payload)
            # The statistics take theirs from the watcher (`Watch.recent`).
            remember = getattr(getattr(self, "watch", None), "remember", None)
            if remember is not None:
                remember(started, payload)
            self._keep(payload)
            return payload

    def served_board(self, every: bool = False) -> dict[str, Any]:
        """The board `/api/board` answers: the one the console holds, at once.

        Measured on a board of 2 110 tickets: fourteen seconds to read it whole
        from the board, at the start and whenever nobody had a page open for the
        watcher's period — the board drawn last was then read again under the
        request. So the one held is answered whatever its age, and read again
        behind the answer once older than the watcher's period; a console that
        has drawn none yet answers the one it drew before it was restarted
        (`_kept_board`). Only a write from the console makes it wait: the
        reader that just moved a card asks to see it moved. And the closed
        columns are cut to their latest tickets unless asked for all (`_closed`).
        """
        max_age = self.config.web.poll_seconds
        written = getattr(getattr(self, "watch", None), "nudges", 0)
        drawn: tuple[float, int, dict[str, Any]] | None = getattr(self, "_drawn", None)
        if drawn is None and not written and not every:
            kept = self._kept_board()
            if kept is not None:
                self._behind_board(max_age)
                return kept
        if drawn is None or drawn[1] != written:
            return _closed(self.board(max_age=max_age), every)
        if time.monotonic() - drawn[0] >= max_age:
            self._behind_board(max_age)
        return _closed(drawn[2], every)

    def _behind_board(self, max_age: float) -> None:
        """The board read again in a thread of its own, one read at a time."""
        with _BEHIND:
            if getattr(self, "_board_reading", False):
                return
            self._board_reading = True

        def run() -> None:
            try:
                self.board(max_age=max_age)
            except store.StoreError as error:
                # What is held stays, and the next answer tries again.
                logger.warning("board: the read behind the answer failed: %s", error)
            except Exception:
                logger.exception("board: the read behind the answer failed")
            finally:
                self._board_reading = False

        threading.Thread(target=run, name="ponos-board", daemon=True).start()

    def _keep(self, payload: dict[str, Any]) -> None:
        """Write the board as `/api/board` answers it, for the console's next start.

        Only when it changed: the watcher draws it every fifteen seconds while
        a page is open, and it has not moved for most of them.
        """
        try:
            text = json.dumps(
                {
                    "version": __version__,
                    "board_of": self._board_of(),
                    "board": _closed(payload, False),
                },
                ensure_ascii=False,
            )
            if text == getattr(self, "_kept", None):
                return
            path = _kept_path()
            disk.private_dir(path.parent)
            disk.write_atomic(path, text)
            self._kept = text
        except (OSError, TypeError, ValueError) as error:
            logger.warning("board: could not keep the board for the next start: %s", error)

    def _board_of(self) -> list[str]:
        """Which board this is: `ponos.db`, whatever the configuration says."""
        return ["ponos.db"]

    def _kept_board(self) -> dict[str, Any] | None:
        """The board kept by the last `_keep`, when it is this version's, of this board."""
        try:
            kept = json.loads(_kept_path().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if (
            not isinstance(kept, dict)
            or kept.get("version") != __version__
            or kept.get("board_of") != self._board_of()
            or not isinstance(kept.get("board"), dict)
        ):
            return None
        board: dict[str, Any] = kept["board"]
        return board

    def _draw(self) -> dict[str, Any]:
        settings = self.config.board
        try:
            if time.time() - self._schema_at > SCHEMA_TTL:
                self.runner.client.forget_database(self.runner.database)
                self._schema_at = time.time()
            pages = self.reader.read(
                self.runner.client, self.runner.database, settings.prop("status")
            )
        except store.StoreError:
            self.forget()
            raise
        keys = _keys(settings)
        names = _columns(settings)
        projects = self.projects()
        goals = self._goal_index()
        host = self.config.runner.session_host

        writes = self.outbox.marks()
        refused = board_module.conflicts(board_journal.conflicts("tickets"))
        tickets = [
            board_module.settled(
                board_module.overlay(
                    self._ticket(page, names, projects, host, goals),
                    writes.get(page.id.replace("-", "")),
                    lambda status: names.get(status, "draft"),
                ),
                refused.get(page.id.replace("-", "")),
            )
            for page in pages
        ]
        _causes(tickets)
        _notes(tickets)
        _checks(tickets, self.config.review.ci_retries)
        _phases(tickets)
        _times(tickets)
        _estimates(tickets, settings)
        self._synced = board_module.describe(self.reader, tickets)
        self._hold(tickets, pages)
        known = {ids.bare(page.id): page for page in pages}
        _awaited(tickets, known.get, names, settings.prop("status"))

        # Whether this board has a validated column at all. The console offers
        # the gesture only where the runner would honour it: a button that
        # writes a status the board does not know is a button that fails.
        validated = settings.state("validated")
        try:
            offers = validated not in (
                settings.state("review"),
                settings.state("done"),
            ) and validated in self.runner.client.options(
                self.runner.database, settings.prop("status")
            )
        except store.StoreError:
            offers = False

        # Within a column, in the order the queue takes them: the highest
        # score first, the oldest on a tie. A board with no priority column
        # keeps its alphabetical order.
        order = {key: index for index, key in enumerate(keys)}
        tickets.sort(
            key=lambda item: (
                order.get(item["column"], len(keys)),
                -(item["priority"] if item["priority"] is not None else priority_module.DEFAULT),
                item["created"] if item["priority"] is not None else "",
                item["title"].lower(),
            )
        )
        pauses = self._pauses()
        columns = [
            {"key": key, "name": _status(settings, key)}
            for key in keys
            # A board whose `blocked` and `failed` are one column must not
            # be drawn twice under two headings.
            if key == "draft"
            or _status(settings, key)
            not in [_status(settings, other) for other in keys[: keys.index(key)]]
            # And a paused column only where the board has the option: the
            # console offers to pause, and to resume, by the column being there.
            if key != "paused" or pauses
        ]
        return {
            "tickets": tickets,
            "validate": offers,
            # And whether it has a cancelled one, for the same reason: giving a
            # ticket up is offered only where the board can say it.
            "cancel": self._cancels(),
            "columns": columns,
            "choices": self._choices(),
            # Whether a ticket can be given a score: only where the board has
            # the column, as for the choices above.
            "priority": self._scored(),
            # Whether a ticket can be ticked « Plan d'abord »: the same, for its checkbox.
            "plan": bool(self.runner.plan_flag()),
            # The sub-types, whole: the card's icon and colour, and its word —
            # one, untranslated — read off subtypes.py, never written twice.
            "subtypes": [subtype.as_dict() for subtype in subtypes.SUBTYPES],
            # What a ticket with no model of its own runs on — empty, the CLI's.
            "model": self.config.runner.model,
            # How many run at once: the column of work in flight reads its fill against it.
            "places": self.config.runner.max_concurrent,
        }

    def _choices(self) -> dict[str, list[dict[str, Any]]]:
        """What a new ticket may be given beside its title: type, sub-type, model.

        Only the columns this board has. A select offered for a column the board
        does not carry is a value silently dropped on the way in — the form
        would be promising what the board cannot keep. The runner's own words
        come first, because they are the ones it acts on (`MODELS` is what
        `claude --model` takes); whatever else the board offers follows. A type
        is one of the four, written as the board spells it. The priority is not
        a choice but a score: see `_scored`.
        """
        settings = self.config.board
        client, database = self.runner.client, self.runner.database
        try:
            schema = client.schema(database)
        except store.StoreError:
            return {}
        choices: dict[str, list[dict[str, Any]]] = {}
        name = settings.prop("model")
        if name in schema:
            try:
                offered = client.options(database, name)
            except store.StoreError:
                offered = []
            values = list(dict.fromkeys([*store.MODELS, *(value for value in offered if value)]))
            choices["model"] = [{"value": value, "label": value} for value in values]
        if settings.prop("effort") in schema:
            choices["effort"] = [{"value": level, "label": level} for level in effort_module.LEVELS]
        if settings.prop("type") in schema:
            choices["type"] = [
                {"value": key, "label": self.runner.kind_name(key)} for key in kinds_module.KINDS
            ]
        if settings.prop("subtype") in schema:
            # The board's option as the label: what the card is found by when
            # the filter folds it — the console says it in its own words.
            choices["subtype"] = [
                {"value": subtype.key, "label": subtype.option} for subtype in subtypes.SUBTYPES
            ]
        # The goals a new ticket may serve, where the board can point at one:
        # those still worked toward, each with its projects, so the form puts
        # the chosen project's first. One met or given up waits on no ticket.
        if settings.prop("goal") in schema:
            pursued = sorted(
                (
                    {"value": goal["id"], "label": goal["name"], "projects": goal["project_ids"]}
                    for goal in self._goal_index().values()
                    if goal["active"]
                ),
                key=lambda choice: choice["label"].lower(),
            )
            if pursued:
                choices["goal"] = pursued
        return choices

    def _scored(self) -> bool:
        """Whether this board has a priority column to write a score in."""
        try:
            schema = self.runner.client.schema(self.runner.database)
        except store.StoreError:
            return False
        return self.config.board.prop("priority") in schema

    def estimate(
        self, project_id: str, kind: str, subtype: str = "", model: str = ""
    ) -> dict[str, Any]:
        """What a ticket being written is likely to cost and take — see estimates.py.

        Asked by the new ticket's form as its fields change: the project by its
        page id, the type by its key, as the form holds them. A type left to
        the runner is compared on the project's kind, as on a card.
        """
        wanted = project_id.replace("-", "")
        project = next(
            (one for one in self.projects().values() if wanted and one.get("id") == wanted), {}
        )
        return {
            "estimate": estimates.estimate(
                str(project.get("name") or ""),
                kind or str(project.get("kind") or ""),
                subtype if kind in ("code", "") else "",
                model,
            )
        }

    def _hold(self, tickets: list[dict[str, Any]], pages: list[store.Page]) -> None:
        """Put on every ready card why it is still there — see `board.held`.

        The timer is asked of systemd only when a card needs it: three
        `systemctl` calls at every reading of the board would be most of it.
        What a ticket comes after is read off the board just read, as the
        runner reads it (see dependencies.py): no page asked of the board.
        """
        ready = [ticket for ticket in tickets if ticket.get("column") == "ready"]
        if not ready:
            return
        settings = self.config.board
        known = {ids.bare(page.id): page for page in pages}
        after = {
            key: dependencies.said(
                dependencies.unmet(
                    known[key],
                    settings.prop("after"),
                    settings.prop("status"),
                    [settings.state(key) for key in dependencies.FINISHED],
                    known.get,
                )
            )
            for key in (ids.bare(ticket.get("id", "")) for ticket in ready)
            if key in known
        }
        configuration = self.config
        waits = {
            "credits": credits.held() if configuration.runner.wait_for_credits else 0.0,
            "reserve": credits.held(what="reserve")
            if configuration.runner.wait_for_credits
            else 0.0,
            "budget": credits.held(what="budget") if configuration.budget.daily_usd > 0 else 0.0,
        }
        clocks = {what: credits.when(until) if until else "" for what, until in waits.items()}
        scheduling = bool(state.scheduler())
        noted = state.held() if scheduling else {}
        halted = pause.current()
        for ticket in ready:
            ticket["held"] = board_module.held(
                ticket,
                noted,
                scheduling=scheduling or any(clocks.values()),
                waits=clocks,
                after=after.get(ids.bare(ticket.get("id", "")), ""),
                paused=halted.until if halted is not None else None,
            )

    def _ticket(
        self,
        page: store.Page,
        names: dict[str, str],
        projects: dict[str, Any],
        host: str,
        goals: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """One page of the tickets database, as a card reads it."""
        settings = self.config.board
        status = str(store.read(page, settings.prop("status")) or "")
        relation = store.read(page, settings.prop("project")) or []
        project = projects.get(relation[0]) if relation else None
        # The goal it serves, read as the runner reads it: the first of the
        # relation. One the index does not know — unreadable, or another
        # database's page — is no goal, and the window says nothing of it.
        pointed = goals_module.pointed(page, settings.prop("goal"))
        goal = (goals or {}).get(pointed) if pointed else None
        session_id = _session_id(str(store.read(page, settings.prop("session")) or ""))
        moment = scheduled_for(store.read(page, settings.prop("due")))
        return {
            "id": page.id.replace("-", ""),
            "short": short_id(page.id),
            # `PON-142`: empty for a page that is not a ticket of `ponos.db`.
            "public_id": str(page.raw.get("public_id") or ""),
            # Empty when the board has none: "(untitled ticket)" is the console's to
            # say, in the language it is read in.
            "title": page.title,
            "url": page.url,
            "status": status,
            "column": names.get(status, "draft"),
            "project": (project or {}).get("name", ""),
            # What the card needs to draw the project's mark and link to its page
            # without asking for the project: both are already in the index.
            "project_id": (project or {}).get("id", ""),
            "project_icon": (project or {}).get("icon") or {"kind": ""},
            "goal": (goal or {}).get("name", ""),
            "goal_id": (goal or {}).get("id", ""),
            "kind": (project or {}).get("kind", ""),
            # The ticket's type as the board spells it — `kind` is the project's.
            "type": str(store.read(page, settings.prop("type")) or ""),
            # A code ticket's sub-type, as its key — `bug`, `docs` — or "" for
            # none, and for every ticket of another type: the column is ignored there.
            "subtype": _subtype(page, settings),
            # A score from 0 to 100, an empty cell read as 50; None where the
            # board has no such column, and the card says nothing of it.
            "priority": (
                priority_module.score(store.read(page, settings.prop("priority")))
                if settings.prop("priority") in page.properties
                else None
            ),
            "model": str(store.read(page, settings.prop("model")) or ""),
            "model_label": models.label(str(store.read(page, settings.prop("model")) or "")),
            # `claude --effort`, "" for its default — see effort.py.
            "effort": effort_module.known(store.read(page, settings.prop("effort"))),
            "progress": str(store.read(page, settings.prop("progress")) or ""),
            "runner": str(store.read(page, settings.prop("agent")) or ""),
            "pull_request": str(store.read(page, settings.prop("pull_request")) or ""),
            "session": session_id,
            "session_link": session.deep_link(session_id, host=host) if session_id else "",
            "cost": store.read(page, settings.prop("cost")),
            "duration": store.read(page, settings.prop("duration")),
            "scheduled": moment.isoformat(timespec="minutes") if moment else "",
            # The tickets it comes after (« Après », see dependencies.py), as ids
            # until `_awaited` says what each one is and where it stands.
            "after": [{"id": key} for key in dependencies.named(page, settings.prop("after"))],
            "created": page.raw.get("created_time", ""),
            "edited": page.raw.get("last_edited_time", ""),
            # Why it stopped, from the board's « Blocage » column; `_causes`
            # falls back on the history, and keeps it on a stopped card only.
            "block": blocks.describe(blocks.known(store.read(page, settings.prop("block")))),
            # The first lines of what it delivers, for the card — see results.py.
            "excerpt": results_module.excerpt(str(page.raw.get("result") or "")),
        }

    def ticket(self, page_id: str) -> dict[str, Any]:
        """One ticket, and what its page says.

        The card on the board is the row; this is the page under it — the
        brief you wrote, the report a run appended, the notes in between —
        flattened the way the runner itself reads it before it starts. It is
        the same page the ticket's discussion hangs off, so a console showing
        both is showing one thing.
        """
        settings = self.config.board
        names = _columns(settings)
        try:
            page = self.runner.client.page(page_id)
            content = self.runner.client.blocks_text(page_id, live=False)
        except store.Missing as error:
            # Deleted, or never shared with the integration: the board's own
            # words name both, in English, and belong in the journal.
            logger.warning("%s: no such ticket: %s", page_id, error)
            raise LookupError(f"no ticket with id {page_id}") from error
        except store.StoreError:
            self.forget()
            raise
        card = board_module.overlay(
            self._ticket(
                page,
                names,
                self.projects(),
                self.config.runner.session_host,
                self._goal_index(),
            ),
            self.outbox.marks().get(page_id.replace("-", "")),
            lambda status: names.get(status, "draft"),
        )
        _causes([card])
        _awaited([card], self._page_or_none, names, settings.prop("status"))
        note = card["progress"]
        _notes([card])
        _checks([card], self.config.review.ci_retries)
        _phases([card])
        _times([card])
        _estimates([card], settings)
        # A board without the duration column still ran the session: its log
        # says how long. Only here, where one ticket is read — on the board it
        # would be a log opened per card.
        if not card.get("duration"):
            card["duration"] = live.lasted(card["short"]) or card.get("duration")
        # What it runs on, said once for the page: the last session's own word,
        # then the column, then the defaults — see `models.describe`.
        last = next(iter(journal.runs(page_id, limit=1)), {})
        # The line its card no longer draws, kept here as what the last pass
        # said — dated by that pass, the run the line was written at the end of.
        if note and not card["progress"]:
            card["earlier"] = {
                "said": note,
                "at": last.get("ended_at") or last.get("started_at") or "",
            }
        card["model_in_use"] = models.describe(
            card["model"],
            last.get("reported") or last.get("model") or "",
            self.config.runner.model,
        )
        # Only on the page, not on every card of the board: a prompt can be long.
        parts = ticket_page.split(content)
        branch = self._branch_of(page, card)
        born = self._born_of(card)
        launched = self.ticket_workflow_runs(page_id)
        return {
            **card,
            **({"schedule": born} if born else {}),
            **({"workflow_runs": launched} if launched else {}),
            **({"branch": branch} if branch else {}),
            "content": content,
            "mission": parts.mission,
            "journal": parts.done,
            **_results(page_id, parts.result),
            "on": str(store.read(page, settings.prop("on")) or ""),
            **self._validation_of(page_id),
            "previews": preview.listing(page_id),
        }

    def _born_of(self, card: dict[str, Any]) -> dict[str, Any] | None:
        """The schedule behind a ticket, as `lineage` links them for a schedule's page."""
        try:
            rows = self.schedules()["schedules"]
        except (store.StoreError, LookupError):
            rows = []
        key = card["id"].replace("-", "")
        born = state.born_of(key)
        # The runner's history is read only when the surer link does not answer
        # on its own: it is the costly one (see `schedule_activity`).
        known = any(row["id"] == born for row in rows)
        history = [] if known or not (rows or born) else state.history(1_000_000)
        return lineage.origin(card, rows, history, born)

    def _validation_of(self, page_id: str) -> dict[str, Any]:
        """The ticket's own Force validated, and what it would be without one.

        `validation_inherited` is "project" or "global" when the ticket, left to
        inherit, is validated without review, and "" when it waits for it.
        """
        record = tickets_module.get(page_id)
        if record is None:
            return {}
        kind = record.kind if record.kind in VALIDATED else "code"
        inherited = project_settings.forced_validation(
            self.config, kind, record.project if record.project != projectless.ID else ""
        )
        return {"validation": record.validation, "validation_inherited": inherited}

    def _branch_of(self, page: Any, card: dict[str, Any]) -> str:
        """The branch a ticket that ran left in its repository, "" when it has none to show.

        Found by its short id, as the runner finds it for the next attempt — a
        title edited since does not lose it. Only a ticket that ran: a git
        question per page read is not asked of one that never did. The clone is
        looked for on disk and never fetched.
        """
        if not (card.get("pull_request") or card.get("session")) or card.get("kind") != "code":
            return ""
        relation = store.read(page, self.config.board.prop("project")) or []
        row = self.projects().get(relation[0]) if relation else None
        if not row:
            return ""
        path = self.runner.resolver.locate(
            row["name"], row.get("path") or "", row.get("repository") or "", row["id"]
        )
        if path is None:
            return ""
        return git.ticket_branch(path, self.config.runner.branch_prefix, card["short"])

    @touches.touching("ticket", "created")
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
    ) -> dict[str, Any]:
        """Write a new ticket on the board.

        `by_hand` is a person choosing in the console: the only way a Model of
        Fable is written as such. Anywhere else — MCP, an `On` prompt, a hook,
        an idea — it is capped to Opus here, since once written nobody can tell
        who wrote the column (see models.py). An `effort` of `max` follows the same
        rule, and is `xhigh` anywhere else (see effort.py).

        `scheduled` holds it back until that moment — see later.py for what is
        read, and why a moment already past is refused. `after` names the
        tickets it waits for, by their public id (`PON-36`) or their own. A
        ready ticket that has either goes to the waiting column instead
        (`ledger._hold`), and comes back to ready by itself.

        A title that opens on the name of its project loses it: see naming.py.
        """
        title = title.strip()
        if not title:
            raise ValueError("a ticket needs a title")
        kind = kind.strip()
        if kind and kind not in kinds_module.KINDS:
            raise ValueError(f"unknown type “{kind}”")
        score = priority_module.given(priority)
        subtype = subtype.strip()
        if subtype and subtype not in subtypes.KEYS:
            raise ValueError(f"unknown sub-type “{subtype}”")
        level = effort_module.given(effort)
        word = self._validation_word(validation)
        moment = later.written(scheduled)
        awaited = self._resolve_after(after)
        settings = self.config.board
        values: dict[str, Any] = {}
        if awaited:
            values[settings.prop("after")] = awaited
        # Written with the status, in the same write: a ready ticket must never
        # be seen by the daemon without the date that holds it back.
        if moment:
            values[settings.prop("due")] = moment
        # Ready means "start it now"; anything else means the ticket is being
        # written, and goes to the drafts, which the runner never picks up.
        values[settings.prop("status")] = settings.state("ready" if ready else "draft")
        if project:
            values[settings.prop("project")] = [project]
        # The goal it serves, only when one is chosen: most tickets serve none.
        if goal.strip():
            values[settings.prop("goal")] = [goal.strip()]
        # The score always, 50 when none is said, wherever the board has the
        # column: the card says where the ticket stands in the queue rather
        # than leave it to an empty cell.
        if self._scored():
            values[settings.prop("priority")] = self.runner.priority_cell(score)
        # Each one left out when it is not said: an empty type is the runner's
        # to classify before the ticket runs, as on a ticket written on the board.
        if kind:
            values[settings.prop("type")] = self.runner.kind_name(kind)
        # Ignored on a ticket of another type, as on the board — but written:
        # a type left empty may well turn out to be code.
        if subtype and kind in ("", "code"):
            values[settings.prop("subtype")] = subtypes.option(subtype)
        if model.strip():
            values[settings.prop("model")] = (
                model.strip() if by_hand else models.allowed(model.strip())
            )
        if level:
            values[settings.prop("effort")] = level if by_hand else effort_module.allowed(level)
        if on.strip():
            values[settings.prop("on")] = on.strip()
        # « Plan d'abord »: a code ticket's, like the sub-type — see planning.py.
        if plan and kind in ("", "code"):
            values[settings.prop("plan")] = True
        title = naming.unprefixed(title, self._named_project(project))
        page_id = self.runner.client.create_row(self.runner.database, title, values)
        # « Tentatives »: a code ticket's too, and the ledger's alone — the
        # board has no column for it. See attempts.py.
        tries = attempts_module.wanted(attempts)
        if tries > 1 and kind in ("", "code"):
            tickets_module.update(page_id, attempts=tries)
        # « Force validated » of its own, when it says one — see project_settings.py.
        if word:
            tickets_module.update(page_id, validation=word)
        # Both parts from the start, whoever writes it — the console, the MCP,
        # an agent, a trigger: see ticket_page.py.
        self.runner.client.append_markdown(page_id, ticket_page.template(self.runner.voice, body))
        self.watch.nudge()
        return {"id": page_id, "title": title}

    def _named_project(self, given: str) -> str:
        """The name of the project a ticket is given, by its id or its name — "" when none."""
        if not given:
            return ""
        index = self.projects()
        found = projectless.match(given, ((key, row["name"]) for key, row in index.items()))
        return next((str(row["name"]) for key, row in index.items() if ids.bare(key) == found), "")

    @staticmethod
    def _validation_word(value: object) -> str:
        """What a ticket may say of its validation: "" (inherit), "forced" or "free"."""
        word = str(value or "").strip().lower()
        word = {"inherit": "", "inherited": "", "on": "forced", "off": "free"}.get(word, word)
        if word not in project_settings.OVERRIDES:
            raise ValueError(f"unknown validation “{value}”: inherit, forced or free")
        return word

    def set_validation(self, page_id: str, validation: str) -> dict[str, Any]:
        """Give a ticket its own Force validated, or hand it back to the project's.

        Until the ticket is done: the word is read when the validation is
        decided, so one written during its session counts. In the ledger only,
        like the attempts: the board has no column for it.
        """
        word = self._validation_word(validation)
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        if record.status in ("done", "cancelled"):
            raise ValueError("a finished ticket's validation can no longer change")
        tickets_module.update(page_id, validation=word)
        self.watch.nudge()
        return {"id": page_id.replace("-", ""), "validation": word}

    def set_scheduled(self, page_id: str, value: str) -> dict[str, Any]:
        """Hold a ticket back until a moment, move that moment, or let it go now with "".

        Until the ticket is over: a date on a done ticket holds nothing back.
        Straight to the board, as `set_priority`, the page read back held so
        the next board sent already says it — and the daemon told, so that
        « Launch now » is now and not at its next look.
        """
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        if record.status in ("done", "cancelled"):
            raise ValueError("a finished ticket can no longer be scheduled")
        moment = later.written(value)
        client = self.runner.client
        client.update(self.runner.database, page_id, {self.config.board.prop("due"): moment})
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        if not moment:
            from .. import daemon

            daemon.nudge()
        return {"id": page_id.replace("-", ""), "scheduled": moment}

    @staticmethod
    def _resolve_after(given: list[str] | str | None, own: str = "") -> list[str]:
        """The tickets named, as ids: `PON-36`, an id, a URL — a list, or one string with commas.

        Refused with the reference that names nothing, rather than a ticket
        that waits for nobody it was meant to.
        """
        if given is None:
            return []
        references = given.split(",") if isinstance(given, str) else list(given)
        found: list[str] = []
        for reference in references:
            text = str(reference or "").strip()
            if not text:
                continue
            record = tickets_module.resolve(text)
            if record is None:
                raise ValueError(f"no ticket “{text}” to wait for")
            if own and record.id == ids.bare(own):
                raise ValueError(f"{record.public_id or record.title} cannot wait for itself")
            if record.id not in found:
                found.append(record.id)
        if own:
            tickets_module.check_after(own, found)
        return found

    def set_after(self, page_id: str, after: list[str] | str) -> dict[str, Any]:
        """Say which tickets this one waits for; an empty list waits for none.

        Until the ticket is over, as its date. A loop — this ticket waited for,
        even through others, by one it would wait for — is refused with the
        loop said (`tickets.cycle`). A ready ticket given an unfinished one goes
        to the waiting column; a waiting one left with none is made ready by
        the daemon at its next look (`Board.release`).
        """
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        if record.status in ("done", "cancelled"):
            raise ValueError("a finished ticket can no longer wait for anything")
        wanted = self._resolve_after(after, own=page_id)
        client = self.runner.client
        client.update(self.runner.database, page_id, {self.config.board.prop("after"): wanted})
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        from .. import daemon

        daemon.nudge()
        named = [
            (found.public_id or found.title) if (found := tickets_module.get(key)) else key
            for key in wanted
        ]
        return {"id": ids.bare(page_id), "after": wanted, "named": named}

    def _page_or_none(self, page_id: str) -> store.Page | None:
        """A page of the board, or None for one it does not have any more."""
        try:
            return self.runner.client.page(page_id)
        except store.StoreError:
            return None

    def set_on(self, page_id: str, prompt: str) -> dict[str, Any]:
        """Write the prompt a ticket runs at each change of its status; empty removes it.

        Straight to the board and not through the outbox: the outbox is about a
        status moving under a card, and a prompt is a value nobody else is
        writing at the same time.
        """
        settings = self.config.board
        name = settings.prop("on")
        if name not in self.runner.client.schema(self.runner.database):
            raise ValueError(f"this board has no “{name}” column: run `ponos init` to add it")
        client = self.runner.client
        client.update(self.runner.database, page_id, {name: prompt.strip()})
        if prompt.strip():
            # The status the ticket has now is where its prompt starts watching:
            # see `transitions.begin`.
            status = str(store.read(client.page(page_id), settings.prop("status")) or "")
            if status:
                transitions_module.begin(page_id.replace("-", ""), status)
        return {"id": page_id.replace("-", ""), "on": prompt.strip()}

    def set_priority(self, page_id: str, priority: int | str) -> dict[str, Any]:
        """Give a ticket another score: the board's bulk gesture, one ticket at a time.

        Straight to the board, as `set_on`: the outbox orders the moves of a
        status, and a score is a value nobody else is writing at the same time.
        The page read back is held, so the board the stream sends next already
        says the new score rather than the old one for a pass.
        """
        score = priority_module.given(priority)
        if not self._scored():
            name = self.config.board.prop("priority")
            raise ValueError(f"this board has no “{name}” column to write a priority in")
        client = self.runner.client
        client.update(
            self.runner.database,
            page_id,
            {self.config.board.prop("priority"): self.runner.priority_cell(score)},
        )
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        return {"id": page_id.replace("-", ""), "priority": score}

    def set_model(self, page_id: str, model: str) -> dict[str, Any]:
        """Give a ticket another model, chosen by hand in its view; empty is the runner's.

        Written as it was chosen, as `create_ticket` does with `by_hand`: the
        console is a person picking, the only way a Model of Fable is written as
        such. It counts from the next session — the one running keeps its own.
        Straight to the board, as `set_priority`, and the page read back held.
        """
        name = self.config.board.prop("model")
        client = self.runner.client
        if name not in client.schema(self.runner.database):
            raise ValueError(f"this board has no “{name}” column to write a model in")
        chosen = model.strip()
        client.update(self.runner.database, page_id, {name: chosen})
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        return {
            "id": page_id.replace("-", ""),
            "model": chosen,
            "model_label": models.label(chosen),
        }

    def set_effort(self, page_id: str, effort: str) -> dict[str, Any]:
        """Give a ticket another effort, chosen by hand in its view; empty is Claude Code's default.

        As `set_model`: written as chosen, `max` included, since the console is
        a person picking (see effort.py) — and from the next session on.
        """
        level = effort_module.given(effort)
        name = self.config.board.prop("effort")
        client = self.runner.client
        client.update(self.runner.database, page_id, {name: level})
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        return {"id": page_id.replace("-", ""), "effort": level}

    def set_ticket_project(self, page_id: str, project: str, ready: bool = False) -> dict[str, Any]:
        """Point a ticket at another project — a name or an id — and run it again when asked.

        What a ticket blocked on its project offers: the project chosen in a
        list, then ready. Empty is « Sans projet ». A name nobody has is
        refused before anything is written — see projectless.py.
        """
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        client = self.runner.client
        settings = self.config.board
        client.update(
            self.runner.database,
            page_id,
            {settings.prop("project"): [project.strip()] if project.strip() else []},
        )
        self.reader.hold(client.page(page_id))
        chosen = (tickets_module.get(page_id) or record).project
        status = record.status
        if ready:
            status = str(self.set_status(page_id, "ready")["status"])
        else:
            self.watch.nudge()
        row = self.projects().get(chosen) or {}
        return {
            "id": page_id.replace("-", ""),
            "project": chosen,
            "project_name": str(row.get("name") or ""),
            "status": status,
        }

    # What a ticket in progress keeps as it is: the session was given them.
    # The score, the model and the effort (from the next session), the « On », the validation
    # and the date are the console's to change at any moment, and stay so.
    HELD_WHILE_RUNNING = ("title", "body", "kind", "subtype", "project")

    @touches.touching("ticket", "modified")
    def update_ticket(
        self, page_id: str, fields: dict[str, Any], by_hand: bool = False
    ) -> dict[str, Any]:
        """Change several fields of an existing ticket in one gesture.

        What the MCP's `update_task` and `ponos edit` share. A field left out of
        `fields` is not touched; one that is empty is cleared (no « On », no
        project, the default score, the runner's model, no date, no type). Each
        field goes through the setter the console's own gesture uses, and
        everything is checked before anything is written: a refusal leaves the
        ticket as it was. Title, mission, type, sub-type and project are held
        while a session runs on the ticket — the console never edits the first
        four at all, and a project changed under a session would send its
        result nowhere. `by_hand` is a person choosing, as in `create_ticket`:
        anywhere else a Model of Fable is written as Opus, and an effort of `max`
        as `xhigh`.
        """
        unknown = set(fields) - {
            "title",
            "body",
            "on",
            "priority",
            "model",
            "effort",
            "validation",
            "project",
            "kind",
            "subtype",
            "scheduled",
            "after",
        }
        if unknown:
            raise ValueError(f"unknown field: {', '.join(sorted(unknown))}")
        if not fields:
            raise ValueError("nothing to change: say at least one field")
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        settings = self.config.board
        status = str(store.read(self.runner.client.page(page_id), settings.prop("status")) or "")
        if status == settings.state("running"):
            held = [name for name in self.HELD_WHILE_RUNNING if name in fields]
            if held:
                raise ValueError(
                    f"“{record.title}” is in progress: {', '.join(held)} cannot change while "
                    "its session runs — pause it first, or change the other fields"
                )
        if record.status in ("done", "cancelled") and (
            "validation" in fields or "scheduled" in fields or "after" in fields
        ):
            raise ValueError(
                "a finished ticket's validation, date and dependencies can no longer change"
            )
        if "title" in fields and not str(fields["title"]).strip():
            raise ValueError("a ticket needs a title")
        kind = str(fields["kind"]).strip() if "kind" in fields else record.kind
        if kind and kind not in kinds_module.KINDS:
            raise ValueError(f"unknown type “{kind}”")
        subtype = str(fields["subtype"]).strip() if "subtype" in fields else ""
        if subtype and subtype not in subtypes.KEYS:
            raise ValueError(f"unknown sub-type “{subtype}”")
        if subtype and kind not in ("", "code"):
            raise ValueError("a sub-type belongs to a code ticket")
        if "priority" in fields:
            priority_module.given(fields["priority"])
        level = effort_module.given(fields.get("effort"))
        if "validation" in fields:
            self._validation_word(fields["validation"])
        if "scheduled" in fields:
            later.written(fields["scheduled"])
        if "after" in fields:
            self._resolve_after(fields["after"], own=page_id)

        changed: list[str] = []
        client = self.runner.client
        if "project" in fields:
            self.set_ticket_project(page_id, str(fields["project"]))
            changed.append("project")
        values: dict[str, Any] = {}
        if "title" in fields:
            values[client.title_property(self.runner.database)] = str(fields["title"]).strip()
        if "kind" in fields or "subtype" in fields:
            if not self._has("type"):
                raise ValueError(f"this board has no “{settings.prop('type')}” column")
            if "kind" in fields:
                values[settings.prop("type")] = self.runner.kind_name(kind) if kind else ""
            if "subtype" in fields:
                values[settings.prop("subtype")] = subtypes.option(subtype)
        if values:
            client.update(self.runner.database, page_id, values)
            self.reader.hold(client.page(page_id))
            self.watch.nudge()
            changed += [name for name in ("title", "kind", "subtype") if name in fields]
        if "body" in fields:
            tickets_module.update(page_id, mission=vault.mask(str(fields["body"]).strip()))
            self.reader.hold(client.page(page_id))
            self.watch.nudge()
            changed.append("body")
        if "on" in fields:
            self.set_on(page_id, str(fields["on"]))
            changed.append("on")
        if "priority" in fields:
            self.set_priority(page_id, fields["priority"])
            changed.append("priority")
        if "model" in fields:
            chosen = str(fields["model"]).strip()
            self.set_model(page_id, chosen if by_hand or not chosen else models.allowed(chosen))
            changed.append("model")
        if "effort" in fields:
            self.set_effort(page_id, level if by_hand else effort_module.allowed(level))
            changed.append("effort")
        if "validation" in fields:
            self.set_validation(page_id, str(fields["validation"]))
            changed.append("validation")
        if "scheduled" in fields:
            self.set_scheduled(page_id, str(fields["scheduled"]))
            changed.append("scheduled")
        if "after" in fields:
            self.set_after(page_id, fields["after"])
            changed.append("after")
        return {"id": page_id.replace("-", ""), "title": record.title, "changed": changed}

    @touches.touching("ticket", "deleted")
    def delete_ticket(self, page_id: str) -> dict[str, Any]:
        """Delete a ticket, its throwaway worktrees with it; refused while a session runs.

        The ticket goes through `client.trash`, as a ticket does when its
        project is deleted with them. What it leaves — the pull request, the
        branch, the repository — is not ours to remove. Abandoning a ticket
        keeps its history on the board: `cancelled` is the move to prefer.
        """
        record = tickets_module.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        settings = self.config.board
        status = str(store.read(self.runner.client.page(page_id), settings.prop("status")) or "")
        shorts = {entry["source"] for entry in live.active()}
        if status == settings.state("running") or short_id(page_id) in shorts:
            raise ValueError(
                f"a session is running on “{record.title}”: stop it (move it to paused or "
                "cancelled) or wait for it to end, then delete it"
            )
        ticket = page_id.replace("-", "")
        state.release(page_id)
        self.runner.client.trash(page_id)
        self.reader.forget(page_id)
        removed, kept = self.runner.drop_for({short_id(page_id)})
        self.watch.nudge()
        return {
            "id": ticket,
            "title": record.title,
            "worktrees": len(removed),
            "kept": [path.name for path in kept],
        }

    def set_result(self, page_id: str, text: str, who: str = "") -> dict[str, Any]:
        """Retouch a ticket's result: a new version, the earlier ones kept — see results.py.

        The hand that corrects what a session delivered. `who` is the account
        that wrote it, said beside the version.
        """
        if not text.strip():
            raise ValueError("a result cannot be empty")
        if tickets_module.get(page_id) is None:
            raise LookupError(f"no ticket with id {page_id}")
        tickets_module.set_result(page_id, vault.mask(text), source="edit", author=who)
        client = self.runner.client
        self.reader.hold(client.page(page_id))
        self.watch.nudge()
        return {"id": page_id.replace("-", ""), **_results(page_id)}

    def transitions(self, page_id: str) -> dict[str, Any]:
        """The executions of one ticket's « On » prompt, newest first."""
        return {"transitions": transitions_module.history(page_id)}

    def launch(self, page_id: str, force: bool = False) -> dict[str, Any]:
        """« Run now »: the daemon gives the ticket a free place, or says there is none.

        `force` takes a place past the limit, once — what the page offers when
        the first answer was `full`. With no daemon behind the console, the
        ticket is run by a `ponos run --ticket` of its own, as the demonstration
        ticket is (see setup.py): every place is free then.
        """
        from .. import daemon, launches
        from . import setup

        if pause.current() is not None:
            # The daemon would refuse it; with none, a process of its own must not start it either.
            return {"status": "refused", "message": "Ponos is paused — resume it first"}
        if daemon.holder():
            identifier = launches.ask(page_id, force=force)
            daemon.nudge()
            said = launches.wait(identifier, LAUNCH_WAIT)
            if said is None:
                return {"status": "refused", "message": "the daemon did not answer"}
            return said
        setup.play(ids.bare(page_id))
        return {"status": "started", "message": "no daemon — run by a process of its own"}

    @touches.touching("ticket", "modified")
    def set_status(self, page_id: str, key: str, seen: str | None = None) -> dict[str, Any]:
        """Move a ticket: queued now, on the board as soon as it takes it.

        `seen` is the status the card showed when it was moved. A page that says
        anything else by the time the write goes out was moved on the board
        meanwhile, and is left as it is — see `board.send`. A caller that does
        not say is taken to mean the status the console last read.
        """
        if key not in _keys(self.config.board):
            raise ValueError(f"unknown column “{key}”")
        settings = self.config.board
        # A ticket in progress has a session: moving it to paused or cancelled
        # ends that session first, and the worktree is kept or removed with it.
        # Writing the status alone would leave the session going on.
        if key in ("paused", "cancelled") and (
            seen if seen is not None else self._status_of(page_id)
        ) == settings.state("running"):
            return self._stop(page_id, "pause" if key == "paused" else "abandon")
        return self._move(page_id, key, seen)

    def _move(self, page_id: str, key: str, seen: str | None) -> dict[str, Any]:
        """The write of `set_status`, queued: once the board is known to take it."""
        settings = self.config.board
        if key == "paused" and not self._pauses():
            raise ValueError(
                f"this board has no “{settings.state('paused')}” option to pause a ticket into"
            )
        if key == "cancelled" and not self._cancels():
            raise ValueError(
                f"this board has no “{settings.state('cancelled')}” option to cancel a ticket into"
            )
        status = _status(settings, key)
        held = self.reader.get(page_id)
        if seen is None:
            seen = str(store.read(held, settings.prop("status")) or "") if held else ""
        self.outbox.put(
            board_module.Write(
                page=page_id.replace("-", ""),
                column=key,
                status=status,
                seen=seen,
                title=held.title if held else "",
            )
        )
        self.watch.nudge()
        return {"id": page_id, "status": status, "sync": "pending"}

    def _stop(self, page_id: str, action: str) -> dict[str, Any]:
        """A ticket in progress, paused or abandoned — whatever state its session is in.

        The run that holds the session is asked through a file (see stopping.py)
        and answers once the session and what it started are gone; only then is
        the worktree touched. A session that was dead already, or a run that is
        not going, answers nothing: nobody is waited for, and the worktree is
        dealt with all the same — which is why this is not left to the run.
        """
        settings = self.config.board
        key = "paused" if action == "pause" else "cancelled"
        if key == "paused" and not self._pauses():
            raise ValueError(
                f"this board has no “{settings.state('paused')}” option to pause a ticket into"
            )
        if key == "cancelled" and not self._cancels():
            raise ValueError(
                f"this board has no “{settings.state('cancelled')}” option to cancel a ticket into"
            )
        page = self.runner.client.page(page_id)
        status = str(store.read(page, settings.prop("status")) or "")
        if status != settings.state("running"):
            raise ValueError(f"only a ticket in progress can be stopped, not one in “{status}”")
        ticket_id = page_id.replace("-", "")
        stopping.request(ticket_id, action)
        try:
            if stopping.held(ticket_id):
                stopping.wait(ticket_id, STOP_WAIT_SECONDS)
        finally:
            stopping.clear(ticket_id)
        for path in _worktrees(short_id(page_id)):
            if action == "pause":
                git.save(path, "ponos: sauvegarde avant la mise en pause")
            else:
                _remove(path)
        state.release(page_id)
        said = self.runner.voice
        try:
            self.runner.client.comment(
                page_id, said.say("ticket-paused" if action == "pause" else "ticket-abandoned")
            )
            self.runner.forget_comments(page_id)
        except store.StoreError as error:
            # A line of courtesy: the move below is the answer, and does not wait for it.
            logger.warning("%s: the line was not written: %s", page_id, error)
        return self._move(page_id, key, status)

    def _status_of(self, page_id: str) -> str:
        """The status the console last read a ticket in, or "" when it holds none."""
        held = self.reader.get(page_id)
        return str(store.read(held, self.config.board.prop("status")) or "") if held else ""

    def _send(self, write: board_module.Write) -> store.Page:
        """One attempt at one queued move, and the page it left, held."""
        page = board_module.send(
            self.runner.client, self.runner.database, self.config.board.prop("status"), write
        )
        self.reader.hold(page)
        return page

    # -- what the board offers ------------------------------------------------

    def _cancels(self) -> bool:
        """Whether this board has a cancelled column of its own — see `cancelled_column`."""
        try:
            return self.runner.cancelled_column()
        except store.StoreError:
            return False

    def _pauses(self) -> bool:
        """Whether this board has a paused column of its own — see `paused_column`."""
        try:
            return self.runner.paused_column()
        except store.StoreError:
            return False

    def _validates(self) -> bool:
        """Whether this board has a validated column the runner would honour."""
        try:
            return self.runner.validated_column()
        except store.StoreError:
            return False

    def _has(self, key: str) -> bool:
        """Whether the board has the column a setting names."""
        try:
            return self.config.board.prop(key) in self.runner.client.schema(self.runner.database)
        except store.StoreError:
            return False


def _worktrees(short: str) -> list[Path]:
    """The directories the runner made for a ticket: its worktree, or its scratch one.

    Found by the ticket's short identifier, which ends their names, rather than
    by recomputing the project's part of it: a ticket worked in another project
    than its own (see `kinds.worked_in`) is named after that one.
    """
    return [
        path
        for folder in ("worktrees", "scratch")
        for path in sorted((state_dir() / folder).glob(f"*-{short}"))
        if path.is_dir()
    ]


def _remove(path: Path) -> None:
    """Take a ticket's directory away, worktree registration and residue included.

    An orphaned worktree (`git.is_orphan`) goes through `git.discard` like
    residue: deleted, emptied by a container or moved aside. A directory that is
    still there afterwards raises, naming it, rather than abandoning the ticket
    as if it were gone.
    """
    repo = git.repository_of(path)
    if repo is not None:
        git.remove_worktree(repo, path)
    elif git.is_residue(path) or git.is_orphan(path):
        git.discard(path)
    elif path.exists():
        # A clone a session made in its scratch directory: what cannot be
        # deleted raises, with its name.
        shutil.rmtree(path)
    if path.exists():
        raise git.GitError(f"{path} could not be removed — remove it by hand")


def _session_id(value: str) -> str:
    """The identifier inside a Session cell, whichever shape the column has.

    A URL column holds `ponos://session/<id>?cwd=…`, a text column holds
    the bare ID. Both are the same session, and the console shows the same link.
    """
    value = value.strip()
    if not value:
        return ""
    if "://" in value:
        return value.split("?")[0].rstrip("/").rsplit("/", 1)[-1]
    return value


def _columns(settings: BoardNames) -> dict[str, str]:
    """Which column each status is drawn in.

    A status none of them names — or none at all — is a draft as well: the
    callers fall back on it.
    """
    names: dict[str, str] = {"": "draft"}
    for key in _keys(settings):
        names.setdefault(_status(settings, key), key)
    return names


def _keys(settings: BoardNames) -> tuple[str, ...]:
    """The columns this board draws: the drafts, then the runner's.

    A ticket with no status is a draft, so the drafts are always the first
    column.
    """
    return ("draft", *COLUMNS)


def _awaited(
    tickets: list[dict[str, Any]],
    lookup: Callable[[str], store.Page | None],
    names: dict[str, str],
    status: str,
) -> None:
    """What each ticket a card comes after is, and where it stands: its id said out loud, its column.

    The card says what a waiting ticket waits for — « Waits for PON-36 (in
    progress) » — and its page lists them to add or take one away. A ticket
    named that cannot be found any more holds nothing back (dependencies.py),
    and is not listed.
    """
    for card in tickets:
        found: list[dict[str, str]] = []
        for entry in card.get("after") or []:
            page = lookup(str(entry.get("id", "")))
            if page is None:
                continue
            said = str(store.read(page, status) or "")
            found.append(
                {
                    "id": ids.bare(page.id),
                    "public_id": str(page.raw.get("public_id") or ""),
                    "title": page.title,
                    "column": names.get(said, "draft"),
                }
            )
        card["after"] = found


def _causes(tickets: list[dict[str, Any]]) -> None:
    """The cause on every card that stopped, and on no other.

    The board's « Blocage » column first; the history's last code for the
    ticket when the board has no such column, or a stop written before it was
    there. A card that has left blocked carries none: the cause was
    the last stop's, and it is not stopped any more.
    """
    codes: dict[str, str] | None = None
    for ticket in tickets:
        if ticket.get("column") != "blocked":
            ticket["block"] = None
        elif ticket.get("block") is None:
            if codes is None:
                codes = (
                    state.causes(str(ticket.get("id", ""))) if len(tickets) == 1 else state.causes()
                )
            ticket["block"] = blocks.describe(codes.get(str(ticket.get("id", "")), ""))


def _notes(tickets: list[dict[str, Any]]) -> None:
    """The runner's line on every card it still describes, and on no other.

    The « Progress » cell says what the last pass made of the ticket — a merge
    refused, put off, a base that is red — and nothing empties it when you move
    the ticket back to ready, on the board or here. A ready or draft card waits
    for a run nobody has started: the line is the last one's, and drawn there
    it says two states at once. The ticket's page still shows it, as history.
    """
    for ticket in tickets:
        if ticket.get("column") in ("ready", "draft"):
            ticket["progress"] = ""


def _times(tickets: list[dict[str, Any]]) -> None:
    """How long Ponos has worked on every card, from the journal's runs in one read.

    `None` on a card the journal has no run for — a ticket from before it, or
    one never taken: the console says « — » there rather than a zero.
    """
    spans = journal.spans() if len(tickets) != 1 else journal.spans(str(tickets[0].get("id", "")))
    for ticket in tickets:
        ticket["worktime"] = worktime.measure(
            spans.get(str(ticket.get("id", "")), []), str(ticket.get("column", ""))
        )


def _estimates(tickets: list[dict[str, Any]], settings: BoardNames) -> None:
    """What every ready card is likely to cost and take, from the journal in one read.

    On a draft too where one card is read — the ticket's page, opened before
    it is put in Ready. A card with no type is compared on its project's kind,
    the type a run of it is filed under until it is classified.
    """
    columns = ("ready", "draft") if len(tickets) == 1 else ("ready",)
    waiting = [ticket for ticket in tickets if ticket.get("column") in columns]
    done = estimates.tickets() if waiting else []
    for ticket in waiting:
        ticket["estimate"] = estimates.estimate(
            str(ticket.get("project") or ""),
            settings.kind_of(str(ticket.get("type") or "")) or str(ticket.get("kind") or ""),
            str(ticket.get("subtype") or ""),
            str(ticket.get("model") or ""),
            ticket=str(ticket.get("id") or ""),
            done=done,
        )


def _subtype(page: store.Page, settings: BoardNames) -> str:
    """A ticket's sub-type, from its column — or, on a code ticket, its title's prefix.

    The prefix is what the runner would have written, and what an old ticket
    never got: a done one is left unwritten by `ponos subtypes --backfill`,
    since an edit would move its closing date. Read here, it is counted all
    the same. Nothing for a ticket of another type, whatever it says.
    """
    kind = settings.kind_of(str(store.read(page, settings.prop("type")) or ""))
    if kind not in ("code", ""):
        return ""
    written = subtypes.of(store.read(page, settings.prop("subtype")))
    return written or (subtypes.from_prefix(page.title) if kind == "code" else "")


def _checks(tickets: list[dict[str, Any]], limit: int = 0) -> None:
    """The state of the checks on every card whose pull request is being followed.

    Read from `ponos.db` in one go, never from GitHub: see `ci.py`. A card that
    is not in review, or whose pull request has no check, carries none.
    """
    rows = state.ci_rows()
    retries = state.reworks()
    for ticket in tickets:
        key = str(ticket.get("id", ""))
        row = rows.get(key) if ticket.get("column") == "review" else None
        ticket["ci"] = ci.read(
            row, str(ticket.get("pull_request") or ""), retries.get(key, (0, False))[0], limit
        )


def _phases(tickets: list[dict[str, Any]]) -> None:
    """What every card in progress is going through, from `ponos.db` in one read.

    Only there: the row of a ticket that has left is the last thing it went
    through, not what it is going through.
    """
    rows = state.phases()
    for ticket in tickets:
        row = rows.get(str(ticket.get("id", ""))) if ticket.get("column") == "running" else None
        ticket["phase"] = {"key": row[0], "detail": row[1], "since": row[2]} if row else None


def _status(settings: BoardNames, key: str) -> str:
    """What a column writes: the board's word for it."""
    return settings.state(key)


def _results(page_id: str, result: str = "") -> dict[str, Any]:
    """A ticket's result and its versions, newest first — see results.py.

    `result` is what the page says when the ledger has no version of it: a
    board double in the tests, a page of before.
    """
    try:
        versions = tickets_module.results(page_id)
    except db.ERRORS:
        versions = []
    return {
        "result": versions[0].text if versions else result,
        "results": [
            {
                "version": one.version,
                "text": one.text,
                "source": one.source,
                "author": one.author,
                "at": one.at,
            }
            for one in versions
        ],
    }
