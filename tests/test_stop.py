"""`ponos stop` and `ponos resume`: the console's pause and abandon buttons, from a terminal."""

from __future__ import annotations

import argparse
import contextlib
import io
from collections.abc import Iterator
from pathlib import Path

from support import _config, case

from ponos import __main__ as cli
from ponos import tickets
from ponos.commands import actions


@contextlib.contextmanager
def _installed() -> Iterator[None]:
    config = _config()
    was = actions.load_config  # type: ignore[attr-defined]
    actions.load_config = lambda: config  # type: ignore[attr-defined]
    try:
        yield
    finally:
        actions.load_config = was  # type: ignore[attr-defined]


def _run(**values: object) -> tuple[int, str, str]:
    values = {"ticket": None, "abandon": False, "all": False, "yes": False, **values}
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = cli.command_stop(argparse.Namespace(**values))
    return code, out.getvalue(), err.getvalue()


def _status(ticket: str) -> str:
    return next(record.status for record in tickets.listing() if record.id == ticket)


@case
def ponos_stop_pauses_a_ticket_in_progress_by_any_form_of_its_id(state_home: Path) -> None:
    made = tickets.create("En cours", status="progress")
    with _installed():
        code, out, err = _run(ticket=made.public_id.lower())
    assert (code, err) == (0, ""), (code, out, err)
    assert "paused" in out and made.public_id in out, out
    assert _status(made.id) == "paused"
    assert any(
        "Mis en pause" in remark.text or "Paused" in remark.text
        for remark in tickets.comments(made.id)
    )


@case
def ponos_stop_refuses_a_ticket_that_is_not_in_progress_or_unknown(state_home: Path) -> None:
    made = tickets.create("En revue", status="review")
    with _installed():
        code, out, err = _run(ticket=made.id)
        assert code == 1 and "“review”" in err and "nothing to stop" in err, (out, err)
        assert _status(made.id) == "review"
        code, _, err = _run(ticket="T-99")
    assert code == 1 and "No ticket for T-99" in err


@case
def ponos_stop_abandon_cancels_the_ticket_and_asks_unless_told_yes(state_home: Path) -> None:
    made = tickets.create("À jeter", status="progress")
    with _installed():
        code, _, err = _run(ticket=made.id, abandon=True)
        assert code == 1 and "pass --yes" in err and _status(made.id) == "progress"
        code, out, err = _run(ticket=made.id, abandon=True, yes=True)
    assert (code, err) == (0, ""), (code, out, err)
    assert "abandoned" in out and _status(made.id) == "cancelled"


@case
def ponos_stop_all_lists_then_pauses_every_session_after_confirmation(state_home: Path) -> None:
    one = tickets.create("Un", status="progress")
    two = tickets.create("Deux", status="progress")
    other = tickets.create("Prêt", status="ready")
    with _installed():
        code, out, err = _run(all=True)
        assert code == 1 and "Un" in out and "Deux" in out and "Prêt" not in out, out
        assert _status(one.id) == "progress"
        code, out, err = _run(all=True, yes=True)
    assert (code, err) == (0, ""), (code, out, err)
    assert _status(one.id) == _status(two.id) == "paused" and _status(other.id) == "ready"


@case
def ponos_stop_without_argument_lists_what_runs_and_stops_nothing(state_home: Path) -> None:
    made = tickets.create("Toujours là", status="progress")
    with _installed():
        code, out, err = _run()
        assert code == 0 and "Toujours là" in out and "--abandon" in out and "--all" in out
        assert _status(made.id) == "progress"
        code, _, err = _run(all=True, ticket=made.id)
    assert code == 2 and "--all" in err


@case
def ponos_resume_puts_a_paused_ticket_back_in_ready(state_home: Path) -> None:
    made = tickets.create("En pause", status="paused")
    other = tickets.create("En revue", status="review")
    out, err = io.StringIO(), io.StringIO()
    with _installed(), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = cli.command_resume(argparse.Namespace(ticket=made.id))
        refused = cli.command_resume(argparse.Namespace(ticket=other.id))
    assert code == 0 and _status(made.id) == "ready"
    assert refused == 1 and _status(other.id) == "review"
