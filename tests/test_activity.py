"""`activity.py`: the journal of activities — order, pages, filters, and no value of the vault."""

from __future__ import annotations

import json
import re
from pathlib import Path

from support import FRONTEND, case

from ponos import activity, db, state, tickets, vault_store
from ponos.web import routes

SECRET = "sk_live_0123456789abcdef-never-shown"


def _at(day: int, hour: int = 12) -> str:
    return f"2026-12-{day:02d}T{hour:02d}:00:00+00:00"


def _ticket(title: str, project: str, day: int) -> tickets.Record:
    return tickets.create(title, project=project, created_at=_at(day), edited_at=_at(day))


def _run(ticket: str, day: int, status: str, reason: str = "", cost: float = 0.5) -> None:
    with db.transaction() as connection:
        connection.execute(
            "INSERT INTO runs (ticket, title, started_at, ended_at, status, reason, cost_usd)"
            " VALUES (?, 'x', ?, ?, ?, ?, ?)",
            (ticket, _at(day, 10), _at(day, 11), status, reason, cost),
        )


@case
def events_come_from_every_source_newest_first(state_home: Path) -> None:
    first = _ticket("First", "alpha", 1)
    second = _ticket("Second", "beta", 3)
    _run(first.id, 2, "done")
    _run(second.id, 4, "blocked", "needs a token")
    tickets.comment(second.id, "a long remark nobody should read here", author="Salva")
    state.record(
        {"id": first.id, "ticket": "First", "status": "done", "pull_request": "https://x/pull/1"}
    )

    found = activity.events(per_page=100)["events"]
    stamps = [(event["at"], str(event["id"])) for event in found]
    assert stamps == sorted(stamps, reverse=True), "newest first"
    kinds = {event["type"] for event in found}
    assert {
        "ticket.created",
        "session.started",
        "session.done",
        "session.blocked",
        "comment.added",
        "pr.opened",
    } <= kinds, kinds
    blocked = next(event for event in found if event["type"] == "session.blocked")
    assert blocked["public_id"] == second.public_id and blocked["public_id"]
    assert blocked["detail"]["reason"] == "needs a token"
    assert blocked["detail"]["seconds"] == 3600 and blocked["detail"]["cost"] == 0.5
    assert "remark" not in json.dumps(found), "a comment is said by its author, not its text"


@case
def a_status_change_is_written_once_and_says_who_moved_it(state_home: Path) -> None:
    ticket = _ticket("Moves", "alpha", 1)
    tickets.update(ticket.id, status="ready")
    tickets.update(ticket.id, status="ready")
    with db.transaction() as connection:
        connection.execute(
            "INSERT INTO audit (ticket, at, who, email, action, detail)"
            " VALUES (?, (SELECT at FROM ticket_moves), 'Salva', '', 'moved', 'ready')",
            (ticket.id,),
        )
    moves = [e for e in activity.events()["events"] if e["type"] == "ticket.status"]
    assert len(moves) == 1, "a write that changes nothing leaves nothing"
    assert moves[0]["actor"] == "Salva"
    assert moves[0]["detail"] == {"from": "draft", "to": "ready"}


@case
def pages_filters_and_periods_narrow_the_journal(state_home: Path) -> None:
    mine = [_ticket(f"T{day}", "alpha", day) for day in range(1, 8)]
    _ticket("Other", "beta", 5)
    everything = activity.events(per_page=100)["events"]
    assert len(everything) == 8

    first = activity.events(per_page=3)
    second = activity.events(per_page=3, page=2)
    last = activity.events(per_page=3, page=3)
    assert first["total"] == second["total"] == last["total"] == 8
    ids = [e["id"] for p in (first, second, last) for e in p["events"]]
    assert ids == [e["id"] for e in everything], "pages follow one another, no gap, no repeat"

    only = activity.events(project="alpha", per_page=100)["events"]
    assert len(only) == len(mine) and {e["project"] for e in only} == {"alpha"}
    window = activity.events(since=_at(3, 0), until=_at(6, 0), per_page=100)["events"]
    assert {e["at"][:10] for e in window} == {"2026-12-03", "2026-12-04", "2026-12-05"}
    assert activity.events(types=["session.done"])["events"] == []
    assert activity.events(types=["nonsense"])["events"] == [], "an unknown type keeps nothing"


@case
def the_vault_says_what_was_done_to_an_entry_and_never_its_value(vault_home: Path) -> None:
    vault_store.create(
        "MA_CLE", "token", {"value": SECRET}, [], by="Salva", url="https://secret.example/k"
    )
    made = vault_store.listing()[0]
    vault_store.change(made["id"], {"value": SECRET + "-v2"}, by="Salva")
    vault_store.revoke(made["id"], by="Salva")
    found = [e for e in activity.events(per_page=100)["events"] if e["type"].startswith("vault.")]
    assert [e["type"] for e in found] == ["vault.revoked", "vault.replaced", "vault.created"]
    assert {e["detail"]["name"] for e in found} == {"MA_CLE"}
    assert {e["actor"] for e in found} == {"Salva"}
    assert SECRET not in json.dumps(found) and "secret.example" not in json.dumps(found)
    assert (
        SECRET
        not in bytes(routes.activity_journal(type="vault.created,vault.replaced").body).decode()
    )
    assert activity.events(project="alpha")["events"] == [], "a project keeps the vault out"


@case
def the_kinds_the_page_filters_by_are_the_kinds_the_server_writes() -> None:
    written = (FRONTEND / "src" / "lib" / "activity.ts").read_text(encoding="utf-8")
    listed = re.search(r"ACTIVITY_TYPES = \[(.*?)\] as const", written, re.S)
    assert listed is not None
    assert tuple(re.findall(r'"([a-z.]+)"', listed.group(1))) == activity.TYPES
