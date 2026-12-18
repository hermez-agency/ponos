"""What the desktop app's icon says, in one answer: `/api/desktop`.

The icon by the clock (`desktop/tauri/`) asks every few seconds, window shown
or not, for as long as the session lasts. Asking `/api/state` and `/api/board`
for it would hand it the header and every card of the board to keep four words
of them, so the console says those words itself: which of four states Ponos is
in, the tickets it is working on, and the blocked ones, each with why — the
block's words in both languages, because the icon speaks the desktop's language
and not the console's.

One state, the most pressing first: a daemon that is not running says nothing
about the board that can be trusted — nothing moves, whatever the cards say —
so it wins over a blocked ticket; a blocked ticket waits for a person, which is
the one thing the icon is there to say, so it wins over work in progress. The
blocked tickets are listed in every state, `stopped` too: the menu still opens
them.

Blocked means the board's blocked column, whatever stopped the ticket — a
question, a failed session, an access missing — because that column is where a
person has the next move. A ticket in review waits for somebody too, but on
purpose: the icon would be orange all day.
"""

from __future__ import annotations

from typing import Any

# The states, the most pressing first — the order `state` picks in.
STATES = ("stopped", "blocked", "working", "idle")


def summary(tickets: list[dict[str, Any]], daemon: str) -> dict[str, Any]:
    """The icon's answer, from the board's tickets and the daemon's label."""
    blocked = [_blocked(ticket) for ticket in tickets if ticket.get("column") == "blocked"]
    running = sum(1 for ticket in tickets if ticket.get("column") == "running")
    if daemon != "running":
        state = "stopped"
    elif blocked:
        state = "blocked"
    elif running:
        state = "working"
    else:
        state = "idle"
    return {"state": state, "daemon": daemon, "running": running, "blocked": blocked}


def _blocked(ticket: dict[str, Any]) -> dict[str, Any]:
    block = ticket.get("block") or {}
    label = block.get("label") or {}
    return {
        "id": str(ticket.get("id", "")),
        "public_id": str(ticket.get("public_id", "")),
        "title": str(ticket.get("title", "")),
        "why": {"en": str(label.get("en", "")), "fr": str(label.get("fr", ""))},
    }
