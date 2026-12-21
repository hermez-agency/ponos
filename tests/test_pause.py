"""Ponos paused as a whole: the file, the daemon that reads it, and the three ways to set it."""

from __future__ import annotations

import argparse
import contextlib
import io
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, cast

from support import _board_runner, _BoardClient, _config, _ready, case

from ponos import __main__ as cli
from ponos import board, launches, pause, projects, scheduler, state, store, tickets
from ponos import ticket as ticket_module
from ponos.commands import actions
from ponos.runner import Runner
from ponos.web import board as web_board

# -- the file -------------------------------------------------------------------


@case
def a_pause_is_kept_on_disk_and_is_no_pause_once_its_end_has_passed(state_home: Path) -> None:
    held = pause.begin(pause.DRAIN, "+1h", "Léa")
    assert pause.current() == held and held.by == "Léa" and held.until
    later = datetime.now().astimezone() + timedelta(hours=2)
    assert pause.current(later) is None, "a pause past its end holds nothing back"
    assert pause.expired(later) == held, "and is the daemon's to end"
    assert pause.expired() is None


@case
def pausing_a_paused_ponos_changes_its_mode_and_end_and_keeps_the_rest(state_home: Path) -> None:
    first = pause.begin(pause.DRAIN, "+1h", "Léa")
    pause.stopped(["a", "b"])
    again = pause.begin(pause.NOW, "", "terminal")
    assert (again.since, again.stopped) == (first.since, ("a", "b"))
    assert (again.mode, again.until, again.by) == (pause.NOW, "", "terminal")
    pause.stopped(["b", "c"])
    ended = pause.end()
    assert ended is not None and ended.stopped == ("a", "b", "c")
    assert pause.current() is None and pause.end() is None, "ended once, and only once"


@case
def a_pause_refuses_an_unknown_mode_and_an_end_nobody_can_read_or_already_past(
    state_home: Path,
) -> None:
    for mode, until in (("soon", ""), (pause.DRAIN, "whenever"), (pause.DRAIN, "2020-01-01 09:00")):
        try:
            pause.begin(mode, until)
        except ValueError:
            continue
        raise AssertionError(f"{mode} until {until!r} was taken")
    assert pause.read() is None, "a refused pause writes nothing"


@case
def a_torn_pause_file_is_no_pause(state_home: Path) -> None:
    pause.path().parent.mkdir(parents=True, exist_ok=True)
    pause.path().write_text("{", encoding="utf-8")
    assert pause.current() is None and pause.read() is None


# -- the daemon -----------------------------------------------------------------


def _client(runner: Runner) -> _BoardClient:
    return cast(_BoardClient, runner.client)


def _paused(page_id: str) -> store.Page:
    return store.Page(
        id=page_id,
        url="",
        title=page_id,
        properties={"statut": {"type": "status", "status": {"name": "paused"}}},
    )


def _working(pages: list[store.Page]) -> tuple[Runner, list[str]]:
    """A runner on a fake board, its sessions recorded rather than run."""
    started: list[str] = []
    runner = _board_runner(pages, {})
    runner.config.runner.max_concurrent = 2
    runner.prepare = lambda ticket: ticket_module.Job(  # type: ignore[method-assign]  # a double: prepared for free
        ticket,
        projects.Project(name="", path=None),
        branch="",
        base="",
        workdir=Path(tempfile.mkdtemp()) / "doc",
    )

    def execute(job: ticket_module.Job) -> dict[str, Any]:
        started.append(job.ticket.page.id)
        return {"ticket": job.ticket.page.id, "id": job.ticket.page.id, "status": "done"}

    runner.execute = execute  # type: ignore[method-assign]  # a double: no session
    return runner, started


@contextlib.contextmanager
def _serving(runner: Runner) -> Iterator[scheduler.Signals]:
    """The daemon's loop in a thread, without its upkeep: the places alone."""
    signals = scheduler.Signals()
    thread = threading.Thread(target=lambda: runner.serve(signals, upkeep=False), daemon=True)
    thread.start()
    try:
        yield signals
    finally:
        signals.stop.set()
        thread.join(15)


def _until(condition: Callable[[], bool], seconds: float = 8.0) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.05)
    return condition()


def _announced(runner: Runner) -> list[str]:
    said: list[str] = []
    runner._announce = lambda title, body: said.append(title)  # type: ignore[method-assign]  # a double: nobody told
    return said


@case
def the_daemon_starts_nothing_while_paused_and_the_ticket_within_seconds_of_the_resume(
    state_home: Path,
) -> None:
    runner, started = _working([_ready("p-one")])
    runner.config.runner.interval_seconds = 3600
    said = _announced(runner)
    pause.begin(pause.DRAIN)
    with _serving(runner) as signals:
        assert _until(lambda: bool(state.places().get("queue")))
        time.sleep(1.0)
        assert started == [], "a ready ticket started while Ponos was paused"
        assert [one["why"] for one in state.places()["queue"]] == ["paused"]
        pause.end()
        signals.nudge()
        assert _until(lambda: started == ["p-one"], 5), started
    assert said.count("Ponos is back at work") == 1 and "Ponos is paused" not in said, (
        "a pause the daemon started under is not told again; its end is"
    )


@case
def run_now_is_refused_while_ponos_is_paused(state_home: Path) -> None:
    runner, started = _working([])
    runner.requested = lambda reference: [ticket_module.Ticket(_ready(reference))]  # type: ignore[method-assign]
    _announced(runner)
    pause.begin(pause.DRAIN)
    with _serving(runner) as signals:
        asked = launches.ask("p-other", force=True)
        signals.nudge()
        assert launches.wait(asked, 10) == {
            "status": "refused",
            "message": "Ponos is paused — resume it first",
        }
    assert started == []


@case
def a_pause_past_its_end_is_ended_by_the_daemon_and_its_tickets_go_back_to_ready(
    state_home: Path,
) -> None:
    runner, _ = _working([_paused("p-stopped"), _paused("p-by-hand")])
    said = _announced(runner)
    since = (datetime.now().astimezone() - timedelta(hours=2)).isoformat(timespec="seconds")
    over = pause.Pause(
        since=since,
        until=(datetime.now().astimezone() - timedelta(minutes=1)).isoformat(timespec="minutes"),
        mode=pause.NOW,
        stopped=("p-stopped",),
    )
    pause._keep(over)
    runner._pause, runner._pause_said = over, since
    assert runner._halt() is True, "the queue is looked at as soon as the pause ends"
    assert pause.read() is None
    assert _client(runner).written == [("p-stopped", {"statut": "ready"})], (
        "only the tickets the pause stopped go back, not one somebody paused by hand"
    )
    assert said == ["Ponos is back at work"]


@case
def the_daemon_says_a_pause_once_however_often_it_looks(state_home: Path) -> None:
    runner, _ = _working([])
    said = _announced(runner)
    runner._pause, runner._pause_said = None, ""
    pause.begin(pause.NOW, "+1h", "Léa")
    assert runner._halt() is False
    runner._halt()
    assert said == ["Ponos is paused"]


@case
def paused_the_upkeep_lets_recurrences_be_born_and_merges_and_on_prompts_wait(
    state_home: Path,
) -> None:
    runner = _board_runner([], {})
    called: list[str] = []

    def record(name: str, answer: Any = None) -> Callable[..., Any]:
        def double(*arguments: Any, **options: Any) -> Any:
            called.append(name)
            return answer

        return double

    for name, answer in (
        ("answers", 0),
        ("digest", False),
        ("transitions", []),
        ("sweep", 0),
        ("close_merged", 0),
        ("tidy", None),
        ("_rotate_logs", None),
        ("born", []),
        ("delivering", ([], [])),
    ):
        setattr(runner, name, record(name, answer))
    runner._comments = {}
    runner._carried = board.InHand()
    runner._lock = threading.Lock()
    runner._publishing, runner._said = [], []

    pause.begin(pause.DRAIN)
    runner._upkeep_once()
    assert "born" in called and "close_merged" in called
    assert "transitions" not in called and "delivering" not in called, called
    pause.end()
    called.clear()
    runner._upkeep_once()
    assert "transitions" in called and "delivering" in called


@case
def a_forced_merge_waits_in_validated_while_ponos_is_paused(state_home: Path) -> None:
    runner = _board_runner([], {})
    runner._forced = lambda kind, project, ticket=None: "forced by the project"  # type: ignore[method-assign]
    merged: list[str] = []

    def force_merge(job: ticket_module.Job, url: str) -> tuple[str, bool]:
        merged.append(url)
        return "", False

    runner._force_merge = force_merge  # type: ignore[method-assign]  # a double: no GitHub
    job = ticket_module.Job(
        ticket_module.Ticket(_ready("p-forced")),
        projects.Project(name="", path=None),
        branch="ticket/x",
        base="main",
        workdir=Path(tempfile.mkdtemp()),
    )
    pause.begin(pause.DRAIN)
    forced, refused, later = runner._merge_forced(job, "https://github.com/o/r/pull/1")
    assert forced and refused == "Ponos is paused" and later is True
    assert merged == [], "nothing is merged while Ponos is paused"


# -- the console ----------------------------------------------------------------


@case
def a_ready_card_waits_for_the_resume_rather_than_for_a_place(state_home: Path) -> None:
    card = {"id": "a", "column": "ready"}
    assert web_board.held(card, {}, scheduling=True, paused="") == {
        "reason": "paused",
        "detail": "",
    }
    until = "2026-12-01T09:00+01:00"
    assert web_board.held(card, {}, scheduling=False, paused=until)["detail"] == until
    assert web_board.held(card, {}, scheduling=True)["reason"] == "next"
    assert web_board.held({"column": "review"}, {}, scheduling=True, paused="") == {}


@contextlib.contextmanager
def _installed() -> Iterator[None]:
    config = _config()
    was = actions.load_config  # type: ignore[attr-defined]
    actions.load_config = lambda: config  # type: ignore[attr-defined]
    try:
        yield
    finally:
        actions.load_config = was  # type: ignore[attr-defined]


def _status(ticket: str) -> str:
    return next(record.status for record in tickets.listing() if record.id == ticket)


def _cli(command: Callable[[argparse.Namespace], int], **values: object) -> tuple[int, str, str]:
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = command(argparse.Namespace(**values))
    return code, out.getvalue(), err.getvalue()


@case
def ponos_pause_now_pauses_the_sessions_and_ponos_resume_puts_them_back_in_ready(
    state_home: Path,
) -> None:
    going = tickets.create("En cours", status="progress")
    by_hand = tickets.create("Mis de côté", status="paused")
    waiting = tickets.create("Prêt", status="ready")
    with _installed():
        code, out, err = _cli(cli.command_pause, now=True, until=["+2h"], yes=True)
        assert (code, err) == (0, ""), (code, out, err)
        assert "Ponos is paused" in out and "1 session(s) paused" in out, out
        held = pause.current()
        assert held is not None and held.mode == pause.NOW and held.by == "terminal"
        assert held.stopped == (going.id,) and held.until
        assert _status(going.id) == "paused" and _status(waiting.id) == "ready"

        code, out, err = _cli(cli.command_resume, ticket=None)
    assert (code, err) == (0, ""), (code, out, err)
    assert "Ponos resumed" in out and pause.current() is None
    assert _status(going.id) == "ready", "the session the pause stopped is back in Ready"
    assert _status(by_hand.id) == "paused", "a ticket paused by hand stays where it was put"


@case
def ponos_pause_refuses_an_end_it_cannot_read_and_resume_says_when_nothing_is_paused(
    state_home: Path,
) -> None:
    with _installed():
        code, _, err = _cli(cli.command_pause, now=False, until=["someday"], yes=False)
        assert code == 1 and "unreadable date" in err and pause.read() is None
        code, out, _ = _cli(cli.command_resume, ticket=None)
    assert code == 0 and "not paused" in out


@case
def ponos_status_says_the_pause(state_home: Path) -> None:
    pause.begin(pause.DRAIN, "", "Léa")
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        cli._status_pause()
    assert "Ponos is paused" in out.getvalue() and "by Léa" in out.getvalue()


@case
def the_console_and_the_mcp_pause_and_resume_ponos_by_the_same_road(state_home: Path) -> None:
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth
    from ponos.web.api import Api

    tickets.create("Prêt", status="ready")
    api = Api.alone(_config())
    shown = api.pause_runner(pause.DRAIN, "+1h", "Léa")
    assert shown["ready"] == 1 and shown["pause"]["by"] == "Léa"
    assert api.resume_runner()["pause"] is None

    grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
    tool = next(tool for tool in web_mcp.TOOLS if tool["name"] == "pause_runner")
    paused = web_mcp.call(api, grant, tool, {"until": "+1h"})
    assert not paused["isError"], paused
    assert paused["structuredContent"]["pause"]["by"] == "claude.ai"
    resume = next(tool for tool in web_mcp.TOOLS if tool["name"] == "resume_runner")
    assert web_mcp.call(api, grant, resume, {})["structuredContent"]["pause"] is None
    refused = web_mcp.call(api, grant, tool, {"mode": "later"})
    assert refused["isError"] and pause.current() is None


@case
def without_a_daemon_nothing_is_started_either_while_ponos_is_paused(state_home: Path) -> None:
    """`ponos run` and « Run now » start a process of their own when no daemon runs: not now."""
    from ponos.web.api import Api

    made = tickets.create("Prêt", status="ready")
    pause.begin(pause.DRAIN)
    with _installed():
        code, out, _ = _cli(cli.command_run, dry_run=False, ticket="", limit=None, force=False)
        launched = Api.alone(_config()).launch(made.id)
    assert code == 1 and "ponos resume" in out, out
    assert launched == {"status": "refused", "message": "Ponos is paused — resume it first"}
    assert _status(made.id) == "ready"
