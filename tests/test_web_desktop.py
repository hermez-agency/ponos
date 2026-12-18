"""`web/desktop.py`: the state the desktop app's icon says, and the tickets it lists."""

from __future__ import annotations

from typing import Any

from support import case

from ponos.web import answers, desktop


def _ticket(id: str, column: str, block: dict[str, Any] | None = None) -> dict[str, Any]:
    ticket: dict[str, Any] = {"id": id, "public_id": f"PON-{id}", "title": f"Ticket {id}"}
    ticket["column"] = column
    if block is not None:
        ticket["block"] = block
    return ticket


QUESTION = {"label": {"en": "Question asked", "fr": "Question posée"}}


@case
def an_empty_board_with_the_daemon_running_is_idle() -> None:
    said = desktop.summary([_ticket("1", "done"), _ticket("2", "review")], "running")
    assert said == {"state": "idle", "daemon": "running", "running": 0, "blocked": []}


@case
def a_ticket_in_progress_is_working() -> None:
    said = desktop.summary([_ticket("1", "running"), _ticket("2", "running")], "running")
    assert (said["state"], said["running"]) == ("working", 2)


@case
def a_blocked_ticket_wins_over_work_in_progress_and_says_why() -> None:
    tickets = [_ticket("1", "running"), _ticket("2", "blocked", QUESTION), _ticket("3", "blocked")]
    said = desktop.summary(tickets, "running")
    assert said["state"] == "blocked"
    assert said["blocked"] == [
        {"id": "2", "public_id": "PON-2", "title": "Ticket 2", "why": QUESTION["label"]},
        {"id": "3", "public_id": "PON-3", "title": "Ticket 3", "why": {"en": "", "fr": ""}},
    ]


@case
def a_daemon_not_running_wins_and_still_lists_the_blocked() -> None:
    said = desktop.summary([_ticket("2", "blocked", QUESTION)], "failed")
    assert (said["state"], said["daemon"], len(said["blocked"])) == ("stopped", "failed", 1)


@case
def the_answer_has_the_shape_the_route_declares() -> None:
    said = desktop.summary([_ticket("1", "running"), _ticket("2", "blocked", QUESTION)], "running")
    answers.Desktop.model_validate(said)
    assert said["state"] in desktop.STATES
