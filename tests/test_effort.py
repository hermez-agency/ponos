"""`effort.py`: how hard a ticket's session thinks, from the form to the command line."""

from __future__ import annotations

import json
import os
import sqlite3
import tempfile
import time
from pathlib import Path
from typing import Any
from unittest import mock

from support import _board, _ideas_api, _local_api, _nameless, _Nudged, _state_home, case
from test_web_mcp import _mcp_call

from ponos import adoption, attempts, db, effort, journal, session, store, tickets
from ponos.web import api as web_api
from ponos.web import board as web_board


def _refused(action: Any) -> str:
    try:
        action()
    except ValueError as error:
        return str(error)
    raise AssertionError("an unknown effort was taken")


@case
def a_level_is_one_of_five_or_none_and_the_last_is_a_person_s() -> None:
    assert effort.given(" High ") == "high" and effort.given(None) == effort.given("") == ""
    said = _refused(lambda: effort.given("huge"))
    assert said == "unknown effort “huge”: low, medium, high, xhigh, max, or empty for the default"
    assert effort.known("huge") == "", "a session is never failed for its effort"
    assert [effort.allowed(level) for level in ("", *effort.LEVELS)] == [
        "",
        "low",
        "medium",
        "high",
        "xhigh",
        "xhigh",
    ]


@case
def a_board_from_before_the_effort_keeps_its_tickets_and_runs_with_none() -> None:
    location = Path(tempfile.mkdtemp()) / "ponos.db"
    at = db.MIGRATIONS.index(db._tickets_have_an_effort)
    before = db.open_at(location, db.MIGRATIONS[:at])
    try:
        before.execute(
            "INSERT INTO tickets (id, title, created_at, edited_at) VALUES ('a', 'Ancien', '', '')"
        )
        before.execute("INSERT INTO runs (ticket, started_at) VALUES ('a', '')")
        before.commit()
    finally:
        before.close()
    after: sqlite3.Connection = db.open_at(location)
    try:
        assert after.execute("SELECT title, effort FROM tickets").fetchall() == [("Ancien", "")]
        assert after.execute("SELECT effort FROM runs").fetchall() == [("",)]
    finally:
        after.close()


def _command(**given: Any) -> list[str]:
    return session._command(
        "claude", "s-1", permission_mode="default", model="opus", max_budget_usd=0, **given
    )


@case
def the_command_carries_the_effort_when_there_is_one_and_nothing_otherwise() -> None:
    assert "--effort" not in _command(resume=False)
    for resume in (False, True):
        command = _command(resume=resume, effort="high")
        assert command[command.index("--effort") + 1] == "high", command
    branched = _command(resume=False, effort="low", fork=("s-0", "u-1"))
    assert branched[-2:] == ["--effort", "low"], branched


@case
def the_level_of_the_ticket_wins_over_the_one_of_the_runner_s_environment() -> None:
    """`CLAUDE_CODE_EFFORT_LEVEL` beats `--effort` in the CLI: it is taken out, for that ticket only."""

    def given(level: str) -> dict[str, str]:
        tether = mock.Mock(pid=4242)
        work = Path(tempfile.mkdtemp())
        with (
            mock.patch.dict(os.environ, {effort.VARIABLE: "low"}),
            mock.patch.object(session, "available", lambda: "claude"),
            mock.patch("subprocess.Popen", return_value=tether),
            mock.patch.dict(session._CHILDREN, clear=True),
        ):
            session.launch("Fais-le.", cwd=work, log=work / "run.jsonl", effort=level)
        environment: dict[str, str] = json.loads(tether.stdin.write.call_args[0][0])["environment"]
        return environment

    with _state_home():
        assert effort.VARIABLE not in given("high")
        assert given("")[effort.VARIABLE] == "low", "an empty effort changes nothing"


def _console(board: Any) -> tuple[web_api.Api, _Nudged]:
    api = _local_api(board)
    api._schema_at = time.time()
    api._reader = web_board.Reader(journal=lambda report: None)
    api._outbox = web_board.Outbox(journal=lambda report: None)
    nudged = _Nudged()
    api.watch = nudged  # type: ignore[assignment]  # a fake: only counts its nudges
    return api, nudged


@case
def a_ticket_is_given_an_effort_at_its_creation_and_another_from_its_view() -> None:
    with _board() as board:
        api, nudged = _console(board)
        offered = [one["value"] for one in api.board()["choices"]["effort"]]
        assert offered == list(effort.LEVELS)

        made = api.create_ticket("Refondre le menu", ready=False, effort="high", by_hand=True)["id"]
        assert store.read(board.page(made), "Effort") == "high"
        assert api.ticket(made)["effort"] == "high"

        assert api.set_effort(made, "low") == {"id": made.replace("-", ""), "effort": "low"}
        assert nudged.count, "the watcher is asked to look again"
        assert api.set_effort(made, "max")["effort"] == "max", "a person, in the console"
        assert api.set_effort(made, "")["effort"] == ""
        assert store.read(board.page(made), "Effort") is None

        _refused(lambda: api.set_effort(made, "huge"))
        count = len(tickets.listing())
        _refused(lambda: api.create_ticket("Autre", effort="huge"))
        assert len(tickets.listing()) == count, "refused before anything is written"
        _refused(lambda: api.update_ticket(made, {"title": "Autre", "effort": "huge"}))
        assert board.page(made).title == "Refondre le menu"


@case
def the_maximum_is_written_as_such_only_by_a_person() -> None:
    with _board() as board:
        api, _ = _console(board)

        def written(**given: Any) -> str:
            return str(
                store.read(board.page(api.create_ticket("Un ticket", **given)["id"]), "Effort")
            )

        assert written(effort="max", by_hand=True) == "max"
        assert written(effort="max") == "xhigh"


@case
def an_mcp_client_gives_a_task_an_effort_and_never_the_maximum(state_home: Path) -> None:
    from ponos.web import oauth as web_oauth

    with _board() as board:
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        for given, kept in (("low", "low"), ("max", "xhigh")):
            made = _mcp_call(api, grant, "create_task", title="Un ticket", effort=given)
            assert not made["isError"], made
            assert store.read(board.page(made["structuredContent"]["id"]), "Effort") == kept
        assert _mcp_call(api, grant, "create_task", title="Un ticket", effort="huge")["isError"]


@case
def a_schedule_is_written_with_an_effort_capped_as_its_tickets_will_be(state_home: Path) -> None:
    with _board() as board:
        api = _ideas_api(board)
        daily = {"cadence": "Daily", "at": "09:00"}
        made = api.create_schedule("Revue", {**daily, "effort": "medium"})["id"]
        assert api.schedule(made)["effort"] == "medium"
        api.save_schedule(made, {"effort": "max"})
        assert api.schedule(made)["effort"] == "xhigh"
        api.save_schedule(made, {"effort": ""})
        assert api.schedule(made)["effort"] == ""
        _refused(lambda: api.create_schedule("Autre", {**daily, "effort": "huge"}))
        assert [row["name"] for row in api.schedules()["schedules"]] == ["Revue"], "no row left"


@case
def the_job_of_a_ticket_has_its_effort_and_an_adopted_one_keeps_it() -> None:
    runner, ticket = _nameless("Refondre le menu", "Tout.")
    ticket.page.properties["Effort"] = {"type": "select", "select": {"name": "max"}}
    with _state_home():
        job = runner.prepare(ticket)
    assert job is not None and job.effort == "max", "written by a person: taken as written"
    assert json.loads(adoption.record(job))["effort"] == "max"
    ticket.page.properties["Effort"] = {"type": "select", "select": {"name": "huge"}}
    assert runner.effort_of(ticket) == ""


@case
def a_second_attempt_thinks_as_hard_as_the_first(state_home: Path) -> None:
    first = tickets.create("Refondre le menu", effort="high", attempts=2, status="ready")
    twin = attempts.sibling(first.id)
    assert twin is not None and twin.effort == "high"


@case
def a_run_says_the_effort_it_was_started_with(state_home: Path) -> None:
    try:
        journal.Run.start(ticket="e" * 32, model="opus", effort="high").end("done")
        assert [run["effort"] for run in journal.runs("e" * 32)] == ["high"]
    finally:
        db.close()
