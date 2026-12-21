"""`credits.py`: when the credits run out, and stopping short of the wall."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, cast

from support import (
    _board_runner,
    _BoardClient,
    _config,
    _git_answering,
    _github,
    _ready,
    _reviewed,
    _state_home,
    case,
)

from ponos import config as C
from ponos import credits, projects, prompt, question, session, state, store
from ponos import git as git_module
from ponos import ticket as ticket_module
from ponos.runner import Runner

# -- when the credits run out -------------------------------------------------


@case
def an_exhausted_quota_is_told_apart_from_every_other_failure() -> None:
    """The one refusal that is not the session's fault, read off what it said.

    A false positive here would put the runner to sleep for a quarter of an
    hour on an ordinary crash, so nothing but these two sentences counts.
    """
    assert credits.reached("Claude AI usage limit reached|1758031200") == 1758031200.0
    # A timestamp in milliseconds is the same moment, not the year 57000.
    soon = int(time.time()) + 20 * 60
    assert credits.reached(f"Claude AI usage limit reached|{soon}000") == float(soon)
    assert credits.reached(f"Claude AI usage limit reached|{soon * 1000 + 500}") == soon + 0.5
    # And the ceiling is left to what no unit makes sense of.
    far = credits.reached("Claude AI usage limit reached|99999999999999999999")
    assert far <= time.time() + credits.LONGEST_WAIT
    # No moment named: a short wait, and the next run asks again.
    blind = credits.reached("Claude usage limit reached. Your limit will reset at 10pm.")
    assert time.time() + credits.BLIND_WAIT - 5 < blind <= time.time() + credits.BLIND_WAIT
    assert credits.reached("API Error: Credit balance is too low") > 0
    assert credits.reached("claude exited with code 1") == 0.0
    assert credits.reached("the session was killed after 30 min") == 0.0
    assert credits.reached("") == 0.0


@case
def an_expired_sign_in_is_read_apart_from_an_exhausted_quota() -> None:
    """Nothing comes back by waiting for it: it is not a reset, it is a login."""
    said = "Failed to authenticate: OAuth session expired and could not be refreshed"
    assert credits.signed_out(said)
    assert credits.reached(said) == 0.0, "no moment to wait for"
    assert not credits.signed_out("Claude AI usage limit reached|1758031200")
    assert not credits.signed_out("claude exited with code 1")
    assert not credits.signed_out("")


@case
def a_wait_held_once_is_written_by_the_first_only(state_home: Path) -> None:
    """Two sessions dying on the same sentence must not both tell your phone."""
    assert credits.hold_once(time.time() + 300, what="login")
    assert not credits.hold_once(time.time() + 300, what="login")
    assert credits.held(what="login") > time.time()
    credits.release(what="login")
    assert credits.hold_once(time.time() + 300, what="login"), "a lifted wait can be held again"


@case
def a_wait_outlives_the_run_that_wrote_it(state_home: Path) -> None:
    """A run is a process the timer starts: what it learned only travels on disk."""
    assert credits.held() == 0.0, "nothing waited for until something says so"
    credits.hold(time.time() + 300)
    assert credits.held() > time.time(), "the next run finds it and stands down"
    # A moment that has passed is no wait at all — and `release` is what
    # removes the note, so the run that finds the credits back can say so.
    credits.hold(time.time() - 1)
    assert credits.held() == 0.0
    assert credits.release() and not credits.release()


def _board(runner: Runner) -> _BoardClient:
    """The fake board `_board_runner` put under `runner`, with what it remembers."""
    return cast(_BoardClient, runner.client)


def _spent(seconds_away: float = 300) -> session.Outcome:
    """What `session.run` hands back when the subscription's window is spent."""
    return session.Outcome(
        ok=False,
        blocked=False,
        session_id="s-1",
        summary="",
        log=Path("/dev/null"),
        error="Claude AI usage limit reached",
        exhausted=True,
        resets_at=time.time() + seconds_away,
    )


def _out_of_credit(page: store.Page) -> Runner:
    """A board runner whose every session dies on the quota."""
    runner = _board_runner([page], {})
    runner.config.runner.auto_update = False
    runner._run_session = lambda job, template: _spent()  # type: ignore[assignment, method-assign, misc]  # a double: no session
    return runner


def _doc_job(page: store.Page) -> ticket_module.Job:
    return ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project(name="", path=None),
        branch="",
        base="",
        workdir=Path(tempfile.mkdtemp()) / "doc",
    )


@case
def a_ticket_the_credits_ran_out_on_waits_for_credit_rather_than_failing() -> None:
    """Nothing was wrong with it: there was nothing left to work on it with.

    Failing it would cost the ticket twice — once for the quota, and once for
    the four hours nobody is there to put it back. Blocking it would cost the
    board instead: "blocked" is the column that means *you* are needed, and a
    column that also means "come back at six" has stopped saying anything. So
    it goes back to Ready, where it came from, and the attribute is what says
    the credit is why it is sitting there.
    """
    page = _reviewed("p-doc", "progress", None)
    runner = _out_of_credit(page)
    _board(runner).waiting = True
    result = runner._execute_document(_doc_job(page))
    assert result is not None
    assert _board(runner).written[0][1]["statut"] == "ready", "back where it came from"
    assert _board(runner).written[0][1]["Waiting for credit"] is True
    # The session goes on the page with it: it is what the pass that has credit
    # again picks the ticket back up by, rather than starting it over.
    assert _board(runner).written[0][1]["Session"] == "s-1"
    assert result["status"] == "waiting", "neither done, nor failed, nor blocked"
    said = _board(runner).comments_written[0]
    assert said.startswith("⏸️ Waiting — out of credit, back in “ready” until "), said
    assert "?" not in said, "a wait asks nothing of anybody"


@case
def a_board_without_the_attribute_puts_the_ticket_back_and_says_nothing() -> None:
    """The property is added by `init`, and an old board has never had one.

    Until it is there, an exhausted quota does exactly what it did before the
    attribute existed: the ticket goes back to the column it was claimed from,
    with nothing on the board saying why.
    """
    page = _reviewed("p-doc", "progress", None)
    runner = _out_of_credit(page)
    assert _board(runner).waiting is False, "premise"
    runner._execute_document(_doc_job(page))
    assert _board(runner).written[0][1]["statut"] == "ready"
    assert "back in “ready”" in _board(runner).comments_written[0]
    assert runner.waiting_flag() == "", "nothing to tick, and nothing pretends there is"


def _that_failed(page: store.Page) -> tuple[Runner, dict[str, Any]]:
    """A document ticket whose session stopped, run to its report."""
    runner = _board_runner([page], {})
    runner.config.runner.auto_update = False
    runner.config.runner.keep_worktree_on_failure = False

    def stopped(job: ticket_module.Job, template: str) -> session.Outcome:
        # Half an answer written, and then the session died: a failure rather
        # than a question, which is the road a trace is actually read on.
        (job.workdir / "ANSWER.md").write_text("La moitié d'une réponse.")
        return session.Outcome(
            ok=False,
            blocked=False,
            session_id="s-1",
            summary="",
            error="npm test exited 1",
            log=Path("/logs/x.jsonl"),
            seconds=90.0,
            turns=4,
        )

    runner._run_session = stopped  # type: ignore[assignment, method-assign]  # a double: no session
    job = ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project(name="", path=None),
        branch="",
        base="",
        workdir=Path(tempfile.mkdtemp()) / "doc",
    )
    result = runner._execute_document(job)
    assert result is not None
    return runner, result


@case
def a_run_that_failed_keeps_its_trace_under_its_verdict() -> None:
    """The way back into a failed session is said once, under the verdict.

    A run used to fold it into the toggle its steps went into; the page holds
    no such toggle any more (ticket_page.py), so it stays where it can be read.
    """
    runner, result = _that_failed(_reviewed("p-none", "progress", None))
    assert result["status"] == "failed"
    said = _board(runner).comments_written[0]
    assert said.startswith("⚠️ Failed — ")
    assert said.endswith("Its log is `/logs/x.jsonl`.")


def _answered_on(comments: list[str], answer: str, write: str) -> tuple[Runner, dict[str, Any]]:
    """A document ticket whose session said `answer` and left `write` in ANSWER.md."""

    page = _reviewed("p-doc", "progress", None)
    runner = _board_runner([page], {"review": "review", "done": "done"})
    _board(runner).append_markdown = lambda _page, _text: 2  # type: ignore[assignment, method-assign]  # a fake: the body is not kept
    runner.config.runner.keep_worktree_on_failure = False

    def answered(job: ticket_module.Job, template: str) -> session.Outcome:
        if write:
            (job.workdir / "ANSWER.md").write_text(write)
        return session.Outcome(
            ok=False,
            blocked=True,
            session_id="s-1",
            summary=session._summary(answer),
            answer=answer,
            log=Path("/logs/x.jsonl"),
            question=question.parse(answer),
        )

    runner._run_session = answered  # type: ignore[assignment, method-assign]  # a double: no session
    job = _doc_job(page)
    job.comments = comments
    result = runner._execute_document(job)
    assert result is not None
    return runner, result


def _session_log(*steps: tuple[str, str]) -> Path:
    """A session's stream-json log: each step a Bash command and what it printed."""
    log = Path(tempfile.mkdtemp()) / "s.jsonl"
    lines = []
    for number, (command, printed) in enumerate(steps):
        lines.append(
            {
                "type": "assistant",
                "message": {
                    "content": [
                        {
                            "type": "tool_use",
                            "id": f"u{number}",
                            "name": "Bash",
                            "input": {"command": command},
                        }
                    ]
                },
            }
        )
        lines.append(
            {
                "type": "user",
                "message": {
                    "content": [
                        {"type": "tool_result", "tool_use_id": f"u{number}", "content": printed}
                    ]
                },
            }
        )
    log.write_text("".join(json.dumps(line) + "\n" for line in lines))
    return log


@case
def a_pull_request_a_writing_session_opened_is_attached_and_sent_to_review() -> None:
    """Four Whisper Desk tickets classified « Rédaction » opened their pull
    requests themselves: done, an empty Pull Request column, nothing to review,
    and two of them doing the same thing. Never again a pull request lost."""
    url = "https://github.com/SalvadorCardona/whisper-desk/pull/21"
    page = _reviewed("p-doc", "progress", None)
    runner = _board_runner([page], {"review": "review", "done": "done"})
    _board(runner).append_markdown = lambda _page, _text: 2  # type: ignore[assignment, method-assign]  # a fake: the body is not kept
    log = _session_log(
        ("git log --oneline -3", "abc fix: something https://github.com/x/y/pull/3"),
        ("gh pr create --title 'feat: Wispr Flow' --body x", f"Creating pull request\n{url}\n"),
    )

    def answered(job: ticket_module.Job, template: str) -> session.Outcome:
        (job.workdir / "ANSWER.md").write_text("Fait : la PR est ouverte.")
        return session.Outcome(
            ok=True,
            blocked=False,
            session_id="s-1",
            summary="ok",
            answer="RESULT: ok — PR ouverte",
            log=log,
        )

    runner._run_session = answered  # type: ignore[assignment, method-assign]  # a double: no session
    job = _doc_job(page)
    job.kind = "writing"
    runner._execute_document(job)
    values = _board(runner).written[-1][1]
    assert values["statut"] == "review", "in review, where a pull request waits"
    assert values["Pull Request"] == url, "the pull request is the ticket's"
    said = _board(runner).comments_written[-1]
    assert url in said and "review" in said.lower(), said

    assert session.pull_requests(log) == [url], "only what `gh pr create` printed"


@case
def a_writing_session_that_opened_nothing_still_ends_in_done() -> None:
    page = _reviewed("p-doc", "progress", None)
    runner = _board_runner([page], {"review": "review", "done": "done"})
    _board(runner).append_markdown = lambda _page, _text: 2  # type: ignore[assignment, method-assign]  # a fake: the body is not kept
    log = _session_log(("gh pr list", "https://github.com/x/y/pull/3\n"))

    def answered(job: ticket_module.Job, template: str) -> session.Outcome:
        (job.workdir / "ANSWER.md").write_text("Le texte.")
        return session.Outcome(
            ok=True,
            blocked=False,
            session_id="s-1",
            summary="ok",
            answer="RESULT: ok — écrit",
            log=log,
        )

    runner._run_session = answered  # type: ignore[assignment, method-assign]  # a double: no session
    job = _doc_job(page)
    job.kind = "writing"
    runner._execute_document(job)
    values = _board(runner).written[-1][1]
    assert values["statut"] == "done" and "Pull Request" not in values


@case
def a_log_event_whose_message_is_a_sentence_does_not_crash_the_ticket() -> None:
    """Opoil and Leadz Ninja, both transferred, both « le runner lui-même a
    cassé » : Claude in Chrome refused a browser-internal tab, and the
    `permission_denied` event it logs carries its `message` as a sentence, not
    as a dict. Reading the pull requests out of the log broke on it."""
    url = "https://github.com/SalvadorCardona/opoil/pull/4"
    log = _session_log(("gh pr create --title x --body y", f"{url}\n"))
    with log.open("a") as written:
        written.write(
            json.dumps(
                {
                    "type": "system",
                    "subtype": "permission_denied",
                    "tool_name": "mcp__claude-in-chrome__get_page_text",
                    "message": "Can't interact with browser-internal or extension pages",
                }
            )
            + "\n"
        )
        written.write(
            json.dumps(
                {
                    "type": "assistant",
                    "message": {
                        "content": [
                            {"type": "tool_use", "id": "u9", "name": "Read", "input": "not a dict"},
                        ]
                    },
                }
            )
            + "\n"
        )
    assert session.pull_requests(log) == [url]


@case
def a_question_answered_on_a_finished_ticket_goes_to_review_rather_than_blocked() -> None:
    """« C'est quoi X ? » — answered, nothing left to do, and said as a stop.

    No QUESTION written, so nothing to wait for: the ticket is read, not
    blocked again with its own answer as the reason.
    """
    with _state_home():
        runner, result = _answered_on(
            ["Salva: c'est quoi un CNAME ?"],
            "RESULT: blocked — un CNAME est un alias de nom de domaine",
            "Un CNAME est un alias.",
        )
    assert result["status"] == "done", result
    assert _board(runner).written[-1][1]["statut"] == "review", _board(runner).written

    # A real question still blocks, and so does a stop with nothing written.
    with _state_home():
        _, asked = _answered_on(
            ["Salva: c'est quoi un CNAME ?"],
            "QUESTION: Je le crée chez OVH ?\nMODE: yes-no\nRESULT: blocked — où le créer ?",
            "Un CNAME est un alias.",
        )
        _, empty = _answered_on(["Salva: et alors ?"], "RESULT: blocked — je ne sais pas", "")
        _, unasked = _answered_on([], "RESULT: blocked — un CNAME est un alias", "Un alias.")
    assert asked["status"] == "blocked", asked
    assert empty["status"] == "blocked", empty
    assert unasked["status"] == "blocked", "nobody asked anything: a stop is a stop"


@case
def a_publication_the_credits_ran_out_on_goes_back_to_validated(state_home: Path) -> None:
    """Not to ready: the decision to publish it has already been taken."""
    page = _reviewed("p-post", "validated", None)
    runner = _out_of_credit(page)
    result = runner._publish(ticket_module.Ticket(page), projects.Project(name="", path=None))
    assert result is not None
    assert _board(runner).written[0][1]["statut"] == "progress", "claimed first"
    assert _board(runner).written[-1][1]["statut"] == "validated"
    assert result["status"] == "waiting"
    assert state.claims() == {}, "and the claim is let go of on the way out"


@case
def no_session_is_started_while_the_credits_are_out(state_home: Path) -> None:
    """Every session this pass could start would die on the same sentence."""
    runner = _out_of_credit(_ready("p-ready"))
    _board(runner).waiting = True
    started: list[str] = []
    runner.prepare = lambda ticket: started.append(ticket.id)  # type: ignore[method-assign]  # a double: no worktree
    said: list[str] = []
    runner.quiet, runner.say, runner.announce_idle = False, said.append, True  # type: ignore[assignment, method-assign]  # a double: what it says is kept
    credits.hold(time.time() + 300)
    results = runner.tick()
    assert started == [], "not one session begun"
    assert [result["status"] for result in results] == ["waiting"]
    assert _board(runner).written == [("p-ready", {"Waiting for credit": True, "Session": ""})]
    assert credits.held() > time.time(), "the wait stands"

    # Ticked once: the next pass, still out, starts nothing and says so.
    _board(runner)._pages[0] = _ticked(_board(runner)._pages[0])
    assert runner.tick() == []
    assert started == []
    assert any("Out of credit" in line for line in said)

    # And the wait ends by itself: the run that finds it over says so, once.
    credits.hold(time.time() - 1)
    assert runner.waiting_for_credits() == 0.0
    assert any("credits are back" in line for line in said)


@case
def what_costs_no_credit_is_still_done_while_the_credits_are_out(state_home: Path) -> None:
    """The reserve's road, taken at the wall too: a merge, a merged pull request
    closed and a sweep start no session, and waiting four hours for the credit
    to come back would leave the validated column full for nothing."""
    merges: list[str] = []
    runner = _out_of_credit(_reviewed("p-validated", "validated", "https://github.com/x/y/pull/1"))
    _board(runner)._pages.append(_reviewed("p-merged", "review", "https://github.com/x/y/pull/2"))
    _board(runner)._pages.append(_ready("p-ready"))
    started: list[str] = []
    runner.prepare = lambda ticket: started.append(ticket.id)  # type: ignore[method-assign]  # a double: no worktree
    swept: list[bool] = []
    runner.sweep = lambda: swept.append(True)  # type: ignore[assignment, method-assign, return-value]  # a double: nothing to sweep
    runner.announce_idle = False
    credits.hold(time.time() + 300)

    def merge(
        url: str, method: str = "squash", accounts: object = None, signed: bool = True
    ) -> str:
        merges.append(url)
        return "merged"

    states = {"https://github.com/x/y/pull/1": "OPEN", "https://github.com/x/y/pull/2": "MERGED"}
    with _github(states, merge=merge):
        runner.tick()

    assert swept == [True], "the board is swept"
    assert merges == ["https://github.com/x/y/pull/1"], "the validated one is merged"
    assert ("p-validated", {"statut": "done"}) in _board(runner).written
    assert ("p-merged", {"statut": "done"}) in _board(runner).written, "the merged one is closed"
    assert started == [], "and not one session begun"


@case
def a_runner_told_not_to_wait_fails_on_the_quota_as_it_always_did(state_home: Path) -> None:
    """`wait_for_credits = false` is the old behaviour, kept for an API key."""
    page = _reviewed("p-doc", "progress", None)
    runner = _out_of_credit(page)
    runner.config.runner.wait_for_credits = False
    credits.hold(time.time() + 300)
    assert runner.waiting_for_credits() == 0.0, "a note nobody reads"

    job = ticket_module.Job(
        ticket_module.Ticket(page),
        projects.Project(name="", path=None),
        branch="",
        base="",
        workdir=Path(tempfile.mkdtemp()) / "doc",
    )
    # Reported as the session failure it looks like — here a question, the
    # way a session that writes no answer always came back.
    result = runner._execute_document(job)
    assert result is not None and result["status"] == "blocked"
    assert "the credits are out" not in _board(runner).comments_written[0]


# -- a network or API cut ----------------------------------------------------


def _cut(
    text: str = "API Error: Can't reach the API server — check your internet or DNS (EAI_AGAIN)",
) -> session.Outcome:
    """What `session.run` hands back when the line to the API was away."""
    return session.Outcome(
        ok=False,
        blocked=False,
        session_id="s-1",
        summary="",
        log=Path("/dev/null"),
        error=text,
        network=True,
    )


def _network_down(page: store.Page) -> Runner:
    runner = _board_runner([page], {})
    runner.config.runner.auto_update = False
    runner._run_session = lambda job, template: _cut()  # type: ignore[assignment, method-assign, misc]  # a double: no session
    return runner


@case
def a_network_cut_is_read_apart_from_a_question_and_a_failure() -> None:
    from ponos import resources

    for said in (
        "API Error: Can't reach the API server — check your internet or DNS (EAI_AGAIN)",
        "getaddrinfo ENOTFOUND api.anthropic.com",
        "read ECONNRESET",
        "API Error: 529 overloaded_error",
        "API Error: 503 Service Unavailable",
    ):
        assert resources.api_cut(said), said
    for said in ("claude exited with code 1", "Which database should I use?", ""):
        assert not resources.api_cut(said), said


@case
def a_session_cut_by_the_network_goes_back_in_line_with_a_delay(state_home: Path) -> None:
    page = _reviewed("p-doc", "progress", None)
    runner = _network_down(page)
    result = runner._execute_document(_doc_job(page))
    assert result is not None and result["status"] == "network-retry"
    written = _board(runner).written[0][1]
    assert written["statut"] == "ready", "not blocked, not failed"
    assert written["Scheduled"], "dated: the queue's own « not before »"
    assert written["Session"] == "s-1", "its conversation is carried on"
    assert _board(runner).comments_written[0].startswith("↩️"), "a retry, not a question"
    assert "network cut, new try at" in _board(runner).comments_written[0]
    assert state.network_attempts(ticket_module.Ticket(page).id) == 1


@case
def the_waits_grow_and_the_last_try_ends_on_the_real_cause(state_home: Path) -> None:
    page = _reviewed("p-doc", "progress", None)
    runner = _network_down(page)
    runner.config.runner.network_retries = 2
    for count in (1, 2):
        result = runner._execute_document(_doc_job(page))
        assert result is not None and result["status"] == "network-retry"
        assert state.network_attempts(ticket_module.Ticket(page).id) == count
    result = runner._execute_document(_doc_job(page))
    assert result is not None and result["status"] == "blocked"
    assert result["code"] == "session.network"
    assert "EAI_AGAIN" in str(_board(runner).written[-1][1]) + "".join(
        _board(runner).comments_written
    )


@case
def a_validated_publication_cut_by_the_network_goes_back_to_validated(state_home: Path) -> None:
    """The decision to publish stands: the retry publishes it, nothing is proposed again."""
    page = _reviewed("p-post", "validated", None)
    runner = _network_down(page)
    result = runner._publish(ticket_module.Ticket(page), projects.Project(name="", path=None))
    assert result is not None and result["status"] == "network-retry"
    assert _board(runner).written[-1][1]["statut"] == "validated"
    assert state.claims() == {}, "the claim is let go of on the way out"


@case
def a_ticket_waiting_on_the_network_starts_once_the_api_answers(state_home: Path) -> None:
    from ponos import board, resources

    page = _reviewed("p-doc", "ready", None)
    runner = _board_runner([page], {})
    ticket = ticket_module.Ticket(page)
    state.network_retried(ticket.id)
    answers = [False]
    resources.reachable = lambda timeout=3.0: answers[0]  # a double
    board._probe = (board.NEVER, True)
    try:
        moment = runner._moment(ticket)
        assert moment is not None and moment > datetime.now().astimezone(), "held while it is down"
        answers[0], board._probe = True, (board.NEVER, True)
        assert runner._moment(ticket) is None, "free once it answers"
    finally:
        import importlib

        importlib.reload(resources)


# -- stopping short of the wall ------------------------------------------------


def _cache(payload: object, age: float = 0) -> str:
    fetched = round((time.time() - age) * 1000)
    return json.dumps({"cachedUsageUtilization": {"utilization": payload, "fetchedAtMs": fetched}})


@contextmanager
def _usage(payload: object, *, age: float = 0) -> Iterator[None]:
    """Claude Code's own store, replaced by what it would have cached.

    `payload` is what goes under `cachedUsageUtilization.utilization`; `None`
    writes no store at all, which is the reading nobody can take. `age` is how
    many seconds ago Claude Code cached it — only an interactive session does.
    """
    credits.forget()
    directory = Path(tempfile.mkdtemp())
    if payload is not None:
        (directory / ".claude.json").write_text(
            _cache(payload, age),
            encoding="utf-8",
        )
    previous = os.environ.get("CLAUDE_CONFIG_DIR")
    os.environ["CLAUDE_CONFIG_DIR"] = str(directory)
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("CLAUDE_CONFIG_DIR", None)
        else:
            os.environ["CLAUDE_CONFIG_DIR"] = previous


def _windows(session_percent: float, weekly: float = 0.0, hours: float = 4) -> dict[str, Any]:
    """The two windows `/usage` shows, as the cache holds them."""
    moment = datetime.now().astimezone() + timedelta(hours=hours)
    return {
        "five_hour": {"utilization": session_percent, "resets_at": moment.isoformat()},
        "seven_day": {"utilization": weekly, "resets_at": moment.isoformat()},
    }


@case
def the_most_constraining_of_the_two_windows_is_the_one_that_counts() -> None:
    """20 % of the week and 97 % of the session is 97 % spent, not 20 %."""
    with _usage(_windows(97, weekly=20)):
        reading = credits.used()
        assert reading is not None
        used, until = reading
        assert used == 97 and until > time.time()
    with _usage(_windows(3, weekly=88)):
        reading = credits.used()
        assert reading is not None and reading[0] == 88

    # A window whose moment has passed rolled over after the cache was written,
    # so it is empty now whatever figure sits beside it — which is what makes a
    # stale cache safe to read rather than something to date-check.
    with _usage(_windows(99, weekly=99, hours=-2)):
        assert credits.used() == (0.0, 0.0)

    # And a reading is never invented: no store, no key, a shape that changed.
    with _usage(None):
        assert credits.used() is None
    with _usage({"five_hour": None, "seven_day": "?"}):
        assert credits.used() is None


def _reserving(pages: list[store.Page], percent: int = 5) -> Runner:
    """A board runner with a reserve, whose sessions would all succeed."""
    runner = _board_runner(pages, {}, waiting=True)
    runner.config.runner.auto_update = False
    runner.config.runner.credit_reserve_percent = percent
    runner.config.runner.reply = False
    runner.announce_idle = False
    return runner


@case
def the_reserve_stops_the_runner_before_the_subscription_is_spent(state_home: Path) -> None:
    """The whole point: a runner that spends the last of it is one you turn off.

    At 95 % nothing new is started — and the ticket that was ready says so on
    the board, ticked as waiting for credit, rather than sitting in a ready
    column that looks like a runner gone silent. It does not move: nothing
    happened to it, and it is still exactly as ready as it was.
    """
    started: list[str] = []
    with _usage(_windows(96)):
        runner = _reserving([_ready("p-1"), _ready("p-2")])
        runner.prepare = lambda ticket: started.append(ticket.id)  # type: ignore[method-assign]  # a double: no worktree
        results = runner.tick()

    assert started == [], "not one session begun"
    assert {page: values["Waiting for credit"] for page, values in _board(runner).written} == {
        "p-1": True,
        "p-2": True,
    }
    assert all("statut" not in values for _, values in _board(runner).written), "nothing moved"
    # The Session cell is emptied: nothing was started for these, so there is no
    # conversation to carry on — and a ticket woken by a comment must not have
    # the run before it resumed, arguing with its own verdict.
    assert all(values["Session"] == "" for _, values in _board(runner).written)
    assert [result["status"] for result in results] == ["waiting", "waiting"]
    assert all("⏸️ Waiting" in said for said in _board(runner).comments_written)


@case
def the_budget_limits_are_empty_unless_the_file_names_an_amount() -> None:
    assert _config("").budget == C.Budget(0.0, 0.0), "no table, no limit"
    assert _config('[budget]\ndaily_usd = ""\nper_ticket_usd = ""\n').budget == C.Budget(0.0, 0.0)
    assert _config("[budget]\ndaily_usd = 25\nper_ticket_usd = 2.5\n").budget == C.Budget(25.0, 2.5)
    assert _config('[budget]\ndaily_usd = -4\nper_ticket_usd = "n/a"\n').budget == C.Budget(
        0.0, 0.0
    )


@case
def the_daily_limit_holds_from_what_was_spent_until_midnight_and_lifts_after(
    state_home: Path,
) -> None:
    """Read off what the sessions were written down as costing today, and never before."""
    runner = _reserving([])
    assert runner.under_reserve() == 0.0, "no limit set"
    runner.config.budget.daily_usd = 5.0
    assert runner.under_reserve() == 0.0, "nothing spent yet"
    state.spend(3.0, "a")
    assert runner.under_reserve() == 0.0, "3 $ of 5 $"
    state.spend(2.0, "b")
    until = runner.under_reserve()
    assert 0 < until - time.time() <= 24 * 3600, "held until the next midnight"
    assert credits.held(what="budget") == until
    runner.config.budget.daily_usd = 6.0
    assert runner.under_reserve() == 0.0, "a raised limit lifts it"
    assert not credits.held(what="budget"), "and the note goes with it"


@case
def the_approach_and_the_limit_are_each_said_once_a_day(state_home: Path) -> None:
    """At 80 % and then at the limit, however many places ask."""
    runner = _reserving([])
    said: list[str] = []
    runner._announce = lambda title, body: said.append(title)  # type: ignore[method-assign]  # a double: what goes out is kept
    runner.config.budget.daily_usd = 10.0
    state.spend(7.9, "a")
    runner.budget_reached()
    assert said == [], "79 % is not close"
    state.spend(0.1, "b")
    assert runner.budget_reached() == 0.0, "close is not reached"
    runner.budget_reached()
    assert said == [runner.voice.say("budget-near")]
    state.spend(2.0, "c")
    assert runner.budget_reached() > 0.0
    runner.budget_reached()
    assert said == [runner.voice.say("budget-near"), runner.voice.say("budget-reached")]


@case
def a_reserve_of_ten_percent_stops_ten_percent_earlier() -> None:
    """The number is the setting's whole job, so it is the number that is read."""
    with _state_home(), _usage(_windows(92)):
        assert _reserving([], percent=5).under_reserve() == 0.0, "92 % is under 95 %"
        assert _reserving([], percent=10).under_reserve() > 0.0, "and over 90 %"

    # The wait ends when the constraining window does, not at some invented hour.
    with _state_home(), _usage(_windows(96, hours=3)):
        until = _reserving([], percent=5).under_reserve()
        assert 2.9 * 3600 < until - time.time() <= 3 * 3600


@case
def a_reserve_nobody_can_measure_changes_nothing_at_all(state_home: Path) -> None:
    """A cache that is not there, or a shape that changed under us.

    Refusing to run on it would be the worse failure by some distance: the
    runner would stop working because it could not find a JSON key. So it says
    so once and behaves exactly as it did before the setting existed.
    """
    started: list[str] = []
    with _usage(None):
        runner = _reserving([_ready("p-1")])
        said: list[str] = []
        runner.quiet, runner.say = False, said.append  # type: ignore[assignment, method-assign]  # a double: what it says is kept
        runner.prepare = lambda ticket: started.append(ticket.id)  # type: ignore[method-assign]  # a double: no worktree
        runner.tick()

    assert started == ["p1"], "the ticket ran, as it always did"
    warnings = [line for line in said if "usage unknown" in line]
    assert len(warnings) == 1, f"said once per run, not once per look: {warnings}"


@case
def the_reserve_is_read_again_at_every_free_place_not_once_a_pass(state_home: Path) -> None:
    """A pass lasts as long as its longest session, and the sessions in flight
    are what fills the window: a pass that started under the line can cross it
    halfway through. What is running is left to finish — killing a session to
    save credit would spend what it has already cost.
    """
    finished = threading.Event()
    with _usage(_windows(10)) as _:
        runner = _reserving([_ready("p-1"), _ready("p-2")])
        runner.config.runner.max_concurrent = 1
        runner.prepare = lambda ticket: ticket_module.Job(  # type: ignore[method-assign]  # a double: no worktree
            ticket,
            projects.Project(name="", path=None),
            branch="",
            base="",
            workdir=Path(tempfile.mkdtemp()) / "doc",
        )

        def execute(job: ticket_module.Job) -> dict[str, Any]:
            # The session itself is what spends the window, so the reading
            # changes underneath the pass rather than before it.
            store = Path(os.environ["CLAUDE_CONFIG_DIR"]) / ".claude.json"
            store.write_text(
                _cache(_windows(98)),
                encoding="utf-8",
            )
            finished.set()
            return {"id": job.ticket.page.id, "status": "done"}

        runner.execute = execute  # type: ignore[method-assign]  # a double: no session
        results = runner._work(runner.queue()[0], None, refill=True)

    assert finished.is_set()
    assert [result["status"] for result in results] == ["done", "waiting"]
    assert results[1]["id"] == "p2", "the one it did not start says so on the board"


@case
def a_ticket_that_raises_fails_alone_and_the_pass_goes_on(state_home: Path) -> None:
    """An exception out of one ticket used to come back out of `future.result()`
    and end the pass: the other sessions ran on unreported, and the ticket that
    raised sat in progress until a later sweep put it back — to raise again."""
    with _usage(_windows(10)):
        runner = _reserving([_ready("p-1"), _ready("p-2")])
        runner.prepare = lambda ticket: ticket_module.Job(  # type: ignore[method-assign]  # a double: no worktree
            ticket,
            projects.Project(name="", path=None),
            branch="",
            base="",
            workdir=Path(tempfile.mkdtemp()) / "doc",
        )

        def execute(job: ticket_module.Job) -> dict[str, Any]:
            if job.ticket.id == "p1":
                raise subprocess.TimeoutExpired(["git", "push"], 300)
            return {"ticket": job.ticket.title, "id": job.ticket.id, "status": "done"}

        runner.execute = execute  # type: ignore[method-assign]  # a double: no session
        results = runner._work(runner.queue()[0], None, refill=False)
        history = state.history()

    by_id = {result["id"]: result for result in results}
    assert by_id["p2"]["status"] == "done", "the other ticket ran to its end"
    assert by_id["p1"]["status"] == "failed", results
    assert any("TimeoutExpired" in text for text in _board(runner).comments_written), _board(
        runner
    ).comments_written
    assert [
        page for page, values in _board(runner).written if values.get("statut") == "blocked"
    ] == ["p-1"], _board(runner).written
    assert {entry["id"] for entry in history} == {"p1", "p2"}, "both are in the history"


@case
def a_git_command_that_hangs_is_a_failure_git_callers_already_read() -> None:
    """`subprocess.TimeoutExpired` was caught nowhere: a fetch on a remote that
    stopped answering raised through every caller up to the pass itself."""

    result = git_module.run(
        [sys.executable, "-c", "import time; print('begun', flush=True); time.sleep(30)"], timeout=1
    )
    assert not result.ok and result.code == git_module.TIMED_OUT, result
    assert "timed out after 1s" in result.err, result.err


@case
def an_account_gh_did_not_know_is_asked_again_once_it_might() -> None:
    """A token found is kept; a refusal is kept for a minute and no more — the
    console lives for weeks, and a `gh auth login` typed after one failed lookup
    has to be heard without a restart."""

    answers = [git_module.Result(1, "", "not logged in"), git_module.Result(0, "gho-new", "")]
    asked: list[list[str]] = []

    def run(args: list[str], *rest: Any, **kept: Any) -> git_module.Result:
        asked.append(args)
        return answers.pop(0)

    held = dict(git_module._TOKENS)
    git_module._TOKENS.clear()
    original_which = shutil.which
    shutil.which = lambda name, *rest, **kept: f"/usr/bin/{name}"  # type: ignore[assignment]  # a double: every binary is found
    try:
        with _git_answering(run=run):
            assert git_module.account_token("someone") == ""
            assert git_module.account_token("someone") == "", "within the minute: not asked again"
            assert len(asked) == 1
            git_module._TOKENS["someone"] = ("", time.monotonic() - 1)  # the minute is over
            assert git_module.account_token("someone") == "gho-new"
            assert git_module.account_token("someone") == "gho-new"
            assert len(asked) == 2, "a token found is kept"
    finally:
        shutil.which = original_which
        git_module._TOKENS.clear()
        git_module._TOKENS.update(held)


@case
def a_ticket_waiting_for_credit_goes_before_one_that_never_started(state_home: Path) -> None:
    """It is the one already half done: a branch with commits on it and a
    session that can be picked back up. Starting a fresh ticket first is how a
    board spends the returning credit on beginning things rather than on
    finishing them."""
    session_id = "11111111-2222-3333-4444-555555555555"
    # Still ready — it never went anywhere. The tick is the only difference.
    parked = _ticked(_ready("p-parked"))
    parked.properties["Session"] = {"type": "url", "url": f"ponos://session/{session_id}"}
    with _usage(_windows(10)):
        runner = _reserving([_ready("p-fresh"), parked])
        queued = runner.queue()[0]
        assert [ticket.id for ticket in queued] == ["pparked", "pfresh"]

        # And it is picked up rather than started over: the session on the page
        # is the one the job carries, whatever shape the column wrote it in.
        job = runner.prepare(queued[0])
        assert job is not None and job.resume and job.session_id == session_id
        fresh = runner.prepare(queued[1])
        assert fresh is not None and not fresh.resume, "a fresh ticket opens a fresh session"
        # Claiming it unticks it: the wait is over the moment something starts,
        # and a tick left behind would resume a session that is running.
        claim = next(
            values for _, values in _board(runner).written if "Waiting for credit" in values
        )
        assert claim["Waiting for credit"] is False


@case
def nothing_waiting_for_credit_is_ticked_twice_while_the_credit_is_still_short(
    state_home: Path,
) -> None:
    """Re-ticking a ticket already ticked would be a board write per pass for
    as long as the window lasts — four hours at a ten-second cadence."""
    with _usage(_windows(99)):
        runner = _reserving([_ticked(_ready("p-parked"))])
        assert runner.tick() == [], "nothing is written on the way past"
        assert _board(runner).written == []


@case
def what_the_reserve_says_out_loud_is_said_once_and_once_on_the_way_back() -> None:
    """A run is a process the timer starts, so "already said" has to be on disk.

    Four hours at a ten-second cadence is fourteen hundred passes; a phone that
    rings on each of them is a phone that stops being read.
    """
    with _state_home(), _usage(_windows(97)):
        runner, told = _reserving([]), []
        runner._announce = lambda title, body: told.append(title)  # type: ignore[method-assign]  # a double: no notification
        for _ in range(3):
            assert runner.under_reserve() > 0.0
        assert len(told) == 1, told

    with _state_home(), _usage(_windows(97)):
        runner, told = _reserving([]), []
        runner._announce = lambda title, body: told.append(title)  # type: ignore[method-assign]  # a double: no notification
        assert runner.under_reserve() > 0.0
        # The window rolls over, and the run that finds it says so — once.
        (Path(os.environ["CLAUDE_CONFIG_DIR"]) / ".claude.json").write_text(
            _cache(_windows(4)),
            encoding="utf-8",
        )
        for _ in range(3):
            assert runner.under_reserve() == 0.0
        assert len(told) == 2, told


@case
def a_runner_with_no_window_to_reserve_a_slice_of_ignores_the_setting(state_home: Path) -> None:
    """`wait_for_credits = false` says this runner is not on a metered
    subscription — an API key, or sessions routed through OpenRouter. There is
    no window there, so there is no share of one to hold back."""
    with _usage(_windows(99)):
        runner = _reserving([])
        runner.config.runner.wait_for_credits = False
        assert runner.under_reserve() == 0.0


@case
def a_session_picked_back_up_is_told_what_changed_and_not_the_whole_ticket() -> None:
    """It has the ticket, the brief and the context already; resending them
    would cost on every resumption what they cost once. What it cannot know is
    that hours passed and that its own half-done work is still on disk."""
    sent: list[tuple[str, bool]] = []
    page = _ticked(_reviewed("p-doc", "ready", None))
    runner = _board_runner([page], {}, waiting=True)
    runner._live = lambda job: None  # type: ignore[method-assign]  # a double: no progress block
    runner.config.runner.attach_sessions = False

    def fake_run(text: str, **rest: Any) -> session.Outcome:
        sent.append((text, rest["resume"]))
        return session.Outcome(
            ok=True,
            blocked=False,
            session_id=rest["session_id"],
            summary="fait",
            log=Path("/dev/null"),
        )

    original, session.run = session.run, fake_run  # type: ignore[assignment]  # a double: it reads the keywords it is given
    try:
        job = _doc_job(page)
        job.session_id, job.resume = "s-carried", True
        runner._run_session(job, prompt.DOCUMENT)
    finally:
        session.run = original

    text, resumed = sent[0]
    assert resumed, "`claude --resume`, not a new conversation"
    assert "carry on from where you stopped" in text
    assert page.title not in text, "the frame is not sent a second time"


@case
def a_session_that_cannot_be_picked_back_up_starts_a_fresh_one() -> None:
    """Pruned, filed on another machine, or a worktree it will not resume from.

    The ticket and its branch are still here, so the run goes on from
    everything except the thread of the interrupted session.
    """
    drawn: list[str] = []
    page = _ticked(_reviewed("p-doc", "ready", None))
    runner = _board_runner([page], {}, waiting=True)
    runner._live = lambda job: None  # type: ignore[method-assign]  # a double: no progress block
    runner.config.runner.attach_sessions = False

    def fake_run(text: str, **rest: Any) -> session.Outcome:
        drawn.append(rest["session_id"])
        gone = rest["resume"]
        return session.Outcome(
            ok=not gone,
            blocked=False,
            session_id=rest["session_id"],
            summary="fait",
            error="No conversation found" if gone else "",
            log=Path("/dev/null"),
        )

    original, session.run = session.run, fake_run  # type: ignore[assignment]  # a double: it reads the keywords it is given
    try:
        job = _doc_job(page)
        job.session_id, job.resume = "s-gone", True
        outcome = runner._run_session(job, prompt.DOCUMENT)
    finally:
        session.run = original

    assert drawn[0] == "s-gone" and drawn[1] != "s-gone", drawn
    assert outcome.ok and not job.resume


@case
def a_spent_window_mid_pass_says_so_on_the_tickets_it_did_not_start(state_home: Path) -> None:
    """The other half of the reserve, and the older of the two roads: a session
    died on the quota while the pass was running. What it had queued behind it
    is not silently left in the ready column with nothing to explain it — it is
    ticked exactly as the ticket that died was, and comes back with it."""
    started: list[str] = []
    with _usage(_windows(10)):
        runner = _reserving([_ready("p-1"), _ready("p-2"), _ready("p-3")])
        runner.config.runner.max_concurrent = 1
        runner.prepare = lambda ticket: ticket_module.Job(  # type: ignore[method-assign]  # a double: no worktree
            ticket,
            projects.Project(name="", path=None),
            branch="",
            base="",
            workdir=Path(tempfile.mkdtemp()) / "doc",
        )

        def execute(job: ticket_module.Job) -> dict[str, Any]:
            started.append(job.ticket.page.id)
            credits.hold(time.time() + 300)  # what a spent session leaves behind
            return {"id": job.ticket.page.id, "status": "waiting"}

        runner.execute = execute  # type: ignore[method-assign]  # a double: no session
        results = runner._work(runner.queue()[0], None, refill=True)

    assert started == ["p-1"], "the ticket in flight finished, and nothing else began"
    assert [result["status"] for result in results] == ["waiting", "waiting", "waiting"]
    assert {page for page, _ in _board(runner).written} == {"p-2", "p-3"}
    assert all(values["Waiting for credit"] is True for _, values in _board(runner).written)


@case
def the_credit_reserve_is_a_constant() -> None:
    """No key of the file any more: the reserve is the constant."""
    assert _config("[runner]\n").runner.credit_reserve_percent == 5


# -- a merged pull request closes its ticket ---------------------------------


def _ticked(page: store.Page) -> store.Page:
    """The same page, ticked as waiting for credit — where a pass left it."""
    page.properties["Waiting for credit"] = {"type": "checkbox", "checkbox": True}
    return page


# -- a reading that is not fresh is not a reading ------------------------------


@case
def a_cache_older_than_a_quarter_of_an_hour_is_unknown_not_zero() -> None:
    """The bug: a cache from 19 November, its windows long rolled over, read 0 %."""
    with _usage(_windows(99, hours=-24 * 7), age=7 * 24 * 3600):
        assert credits.used() is None
        assert credits.last_read() > 0, "the date of the last reading is still told"
    # Even one whose windows are still ahead: nobody refreshed it, so it lies low.
    with _usage(_windows(97), age=credits.STALE_AFTER + 60):
        assert credits.used() is None
    with _usage(_windows(97), age=credits.STALE_AFTER - 60):
        assert credits.used() == (97, credits.used()[1])  # type: ignore[index]


def _answering(percent: float, weekly: float = 0.0, status: int = 200) -> list[Any]:
    """The usage endpoint, answering what `/usage` shows, to a sign-in the CLI keeps."""
    import httpx

    from ponos import http

    directory = Path(os.environ["CLAUDE_CONFIG_DIR"])
    (directory / ".credentials.json").write_text(
        json.dumps(
            {"claudeAiOauth": {"accessToken": "tok", "expiresAt": (time.time() + 3600) * 1000}}
        ),
        encoding="utf-8",
    )
    asked: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        if status != 200:
            return httpx.Response(status, json={"error": "no"})
        return httpx.Response(200, json=_windows(percent, weekly))

    http.transport = httpx.MockTransport(answer)
    http.forget()
    credits.forget()
    return asked


@contextmanager
def _endpoint(percent: float, weekly: float = 0.0, status: int = 200) -> Iterator[list[Any]]:
    from ponos import http

    with _usage(None):
        asked = _answering(percent, weekly, status)
        try:
            yield asked
        finally:
            http.transport = None
            http.forget()
            credits.forget()


@case
def the_subscription_is_asked_itself_and_not_more_than_every_few_minutes() -> None:
    with _endpoint(42, weekly=16) as asked:
        reading = credits.read()
        assert reading is not None
        assert [(w.name, w.percent) for w in reading.windows] == [
            ("five_hour", 42),
            ("seven_day", 16),
        ]
        assert asked[0].headers["authorization"] == "Bearer tok"
        assert asked[0].headers["anthropic-beta"] == credits.USAGE_BETA
        credits.used()
        credits.used()
        assert len(asked) == 1, "one request serves the reads that follow"


@case
def a_fresh_reading_at_96_percent_stops_the_runner_and_one_at_50_does_not(
    state_home: Path,
) -> None:
    with _endpoint(96) as asked:
        runner = _reserving([])
        until = runner.under_reserve()
        assert until > time.time(), "nothing starts until the window rolls over"
        assert asked
    with _endpoint(50):
        assert _reserving([]).under_reserve() == 0.0


@case
def a_failed_read_is_unknown_said_once_and_does_not_stop_the_runner(state_home: Path) -> None:
    for status in (500, 401):
        credits.release(what="usage-unknown")
        with _endpoint(99, status=status):
            runner, told = _reserving([]), list[str]()
            runner._announce = lambda title, body, into=told: into.append(title)  # type: ignore[method-assign, misc]  # a double: no notification
            assert credits.used() is None
            for _ in range(3):
                assert runner.under_reserve() == 0.0
            assert len(told) == 1, told
    # And a stale cache beside it does not turn the failure into 0 %.
    with _endpoint(99, status=500):
        (Path(os.environ["CLAUDE_CONFIG_DIR"]) / ".claude.json").write_text(
            _cache(_windows(5), age=7 * 24 * 3600), encoding="utf-8"
        )
        assert credits.used() is None


@case
def an_expired_sign_in_is_not_sent_and_reads_as_unknown() -> None:
    with _endpoint(10) as asked:
        (Path(os.environ["CLAUDE_CONFIG_DIR"]) / ".credentials.json").write_text(
            json.dumps({"claudeAiOauth": {"accessToken": "tok", "expiresAt": 1000}}),
            encoding="utf-8",
        )
        assert credits.used() is None and not asked


# -- the sign-in, asked beside the places --------------------------------------


class _Clock:
    """`time`, with a `time()` a test moves by hand — the rest is the real module."""

    def __init__(self) -> None:
        self.now = time.time()

    def time(self) -> float:
        return self.now

    def __getattr__(self, name: str) -> Any:
        return getattr(time, name)


@contextmanager
def _login(answers: list[Any], *, ends_at: float = 0.0) -> Iterator[_Clock]:
    """`claude auth status` answering each of `answers` in turn — True, False, or a Check —
    and the clock of credits.py and reports.py held in the test's hand."""
    from ponos import provider, reports

    clock = _Clock()
    asked = list(answers)

    def cli_login() -> provider.Check:
        answer = asked.pop(0) if len(asked) > 1 else asked[0]
        if isinstance(answer, provider.Check):
            return answer
        return provider.Check(
            bool(answer), "me@example.com" if answer else "not signed in", ends_at
        )

    # Set by name: `time` is the modules' own import, not an attribute they export.
    name, clocked = "time", (credits, reports)
    original, kept = provider.cli_login, [vars(module)[name] for module in clocked]
    provider.cli_login = cli_login
    for module in clocked:
        setattr(module, name, clock)
    try:
        yield clock
    finally:
        provider.cli_login = original
        for module, was in zip(clocked, kept, strict=True):
            setattr(module, name, was)


def _probed(pages: list[store.Page] | None = None) -> tuple[Runner, list[tuple[str, str]]]:
    """A board runner on the subscription, and what it tells the phones."""
    runner = _reserving(pages if pages is not None else [_ready("p-1"), _ready("p-2")])
    told: list[tuple[str, str]] = []
    runner._announce = lambda title, body: told.append((title, body))  # type: ignore[method-assign]  # a double: no notification
    return runner, told


@case
def a_login_lost_with_an_empty_queue_is_found_without_a_session(state_home: Path) -> None:
    """The daemon's probe: nothing in the queue, no session started, and the phones told once."""
    from ponos.scheduler import Signals

    runner, told = _probed([])
    signals = Signals()
    started: list[str] = []
    runner.prepare = lambda ticket: started.append(ticket.id)  # type: ignore[method-assign]  # a double: no worktree
    with _login([False]):
        original = runner.check_login

        def once(*, force: bool = False) -> None:
            try:
                original(force=force)
            finally:
                signals.stop.set()

        runner.check_login = once  # type: ignore[method-assign]  # a double: one round of the probe
        runner._probe_login(signals)
    assert credits.held(what="login"), "the one wait the sign-in is kept in"
    assert [title for title, _ in told] == ["Ponos is signed out of Claude"]
    assert "claude auth login" in told[0][1] and "0 tickets waiting" in told[0][1], told
    assert started == []


@case
def a_login_lost_under_the_reserve_or_out_of_credit_is_found_too(state_home: Path) -> None:
    """The two waits that start no session are exactly where nothing else would find it."""
    runner, told = _probed()
    credits.hold(time.time() + 3600)
    with _login([False]) as clock:
        runner.check_login()
        assert [title for title, _ in told] == ["Ponos is signed out of Claude"]
        assert "2 tickets waiting" in told[0][1], told
        # And the journal names the sign-in, not the credit.
        said: list[str] = []
        runner.say = said.append  # type: ignore[assignment, method-assign]  # a double: what it says is kept
        runner._credit_read, runner._stalled, runner._stall_cause = 0.0, "", ""
        assert runner._held_by_credit() == "credits"
        assert said == [
            "  ⏸ signed out of Claude — nothing new is started until `claude auth login`"
        ]

        credits.release()
        credits.release(what="login")
        told.clear()
        clock.now += 1000
        with _endpoint(97):
            runner._credit_read = 0.0
            assert runner._held_by_credit() == "reserve"
            runner.check_login(force=True)
            assert [title for title, _ in told] == [
                "Ponos is leaving you the rest",
                "Ponos is signed out of Claude",
            ]


@case
def a_login_lost_is_said_once_reminded_at_one_hour_then_every_four_then_back_once(
    state_home: Path,
) -> None:
    from ponos import reports

    runner, told = _probed()

    def titles() -> list[str]:
        return [title for title, _ in told]

    with _login([False]) as clock:
        began = clock.now
        for _ in range(3):
            runner.check_login(force=True)
            clock.now += 600
        assert titles() == ["Ponos is signed out of Claude"]

        clock.now = began + reports.LOGIN_FIRST_REMINDER + 1
        runner.check_login(force=True)
        runner.check_login(force=True)
        assert titles()[1:] == ["Ponos is still signed out of Claude"]
        assert credits.moment(began) in told[1][1], "since the start of the episode"

        # A restarted daemon reads when it last reminded: not again straight away.
        runner, told = _probed()
        clock.now += 3600
        runner.check_login(force=True)
        assert told == []
        clock.now = began + reports.LOGIN_FIRST_REMINDER + reports.LOGIN_REMINDER_EVERY + 2
        runner.check_login(force=True)
        clock.now += 600
        runner.check_login(force=True)
        assert titles() == ["Ponos is still signed out of Claude"]
        assert credits.since(what="login") == began, "one episode, however long"

    with _login([True]) as clock:
        clock.now = began + 6 * 3600
        runner.check_login(force=True)
        runner.check_login(force=True)
        assert runner.waiting_for_credits() == 0.0
    assert titles()[1:] == ["Ponos is signed in to Claude again"]
    assert "6 h" in told[-1][1], told
    assert not credits.since(what="login") and not credits.since(what="login-reminded")


@case
def a_login_back_is_said_once_when_a_pass_finds_it_first(state_home: Path) -> None:
    """`waiting_for_credits` and the probe lift the same wait: whichever comes first says it."""
    runner, told = _probed()
    with _login([False, True]):
        runner.check_login(force=True)
        assert runner.waiting_for_credits() == 0.0
        runner.check_login(force=True)
    assert [title for title, _ in told] == [
        "Ponos is signed out of Claude",
        "Ponos is signed in to Claude again",
    ]


@case
def a_login_past_its_end_date_is_signed_out_even_when_logged_in(state_home: Path) -> None:
    """`loginExpiresAt` is the CLI's word that it is over, whatever `loggedIn` says."""
    from ponos import provider

    def status(payload: dict[str, Any]) -> provider.Check:
        original = subprocess.run, session.available
        session.available = lambda: "/usr/bin/claude"
        answered = json.dumps(payload)
        subprocess.run = lambda *_, **__: subprocess.CompletedProcess([], 0, answered, "")  # type: ignore[assignment]  # a double: `claude auth status`
        try:
            return provider.cli_login()
        finally:
            subprocess.run, session.available = original

    past = status({"loggedIn": True, "email": "a@b.c", "loginExpiresAt": "2026-01-12T16:25:01Z"})
    assert not past.ok and past.answered and past.ends_at > 0, past
    future = status({"loggedIn": True, "email": "a@b.c", "loginExpiresAt": "2099-01-12T16:25:01Z"})
    assert (
        future.ok
        and future.ends_at == datetime.fromisoformat("2099-01-12T16:25:01+00:00").timestamp()
    )
    in_ms = status({"loggedIn": True, "loginExpiresAt": (time.time() + 3600) * 1000})
    assert in_ms.ok and abs(in_ms.ends_at - time.time() - 3600) < 5
    token = status({"loggedIn": True, "authMethod": "oauth_token"})
    assert token.ok, "CLAUDE_CODE_OAUTH_TOKEN has no sign-in to end"

    runner, told = _probed()
    with _login([past]):
        runner.check_login(force=True)
    assert [title for title, _ in told] == ["Ponos is signed out of Claude"]

    # A CLI that did not answer says nothing about the sign-in.
    credits.release(what="login")
    told.clear()
    with _login([provider.Check(False, "claude auth status: timed out", answered=False)]):
        runner.check_login(force=True)
    assert told == [] and not credits.held(what="login")


@case
def a_login_ending_within_three_days_is_said_once_a_day(state_home: Path) -> None:
    runner, told = _probed()
    ends_at = time.time() + 4 * 24 * 3600
    with _login([True], ends_at=ends_at) as clock:
        runner.check_login(force=True)
        assert told == [], "four days out: nothing yet"
        clock.now = ends_at - 3 * 24 * 3600 + 60
        for _ in range(5):
            runner.check_login(force=True)
            clock.now += 3600
        assert [title for title, _ in told] == ["Ponos's Claude sign-in is about to end"]
        day, hour = credits.moment(ends_at).split(" ")
        assert f"ends on {day} at {hour}" in told[0][1], told
        clock.now += 24 * 3600
        runner.check_login(force=True)
        assert len(told) == 2, "the next day, once more"


@case
def no_usage_unknown_alert_while_the_login_is_lost(state_home: Path) -> None:
    """A token that expired with the sign-in: one alert, `signed-out`, and not `usage-unknown` too."""
    credits.release(what="usage-unknown")
    with _usage(None):
        (Path(os.environ["CLAUDE_CONFIG_DIR"]) / ".credentials.json").write_text(
            json.dumps({"claudeAiOauth": {"accessToken": "tok", "expiresAt": 1000}}),
            encoding="utf-8",
        )
        runner, told = _probed()
        with _login([False]):
            for _ in range(3):
                assert runner.under_reserve() > 0.0, "nothing new starts"
        assert [title for title, _ in told] == ["Ponos is signed out of Claude"]
        assert not credits.held(what="usage-unknown")

        # And with the wait already standing, the usage is not asked about at all.
        runner, told = _probed()
        with _login([False]):
            assert runner._reserve() > 0.0
        assert told == []
