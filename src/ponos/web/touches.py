"""What a conversation's assistant touched on the board, told by the console and not guessed from its words.

The assistant of a conversation writes through the MCP server (and, for a
person's own scripts, through the HTTP API): both end in the same methods of
`Api`. Those methods are marked here (`touching`), so the console knows — to the
row — which ticket, schedule, project or goal a turn created, changed or
deleted, and the page can draw a card for each under the answer.

Two choices, each against the obvious one:

- **A write is a touch only when somebody said where it came from.** The
  console is also used by hand while a turn runs: a card dragged by a person
  is not the assistant's. So nothing is recorded unless `ORIGIN` is set — by
  the MCP door (any call with a key is an agent's), or by a request that names
  its conversation in `X-Ponos-Chat`.
- **The snapshot is taken at the write.** A deleted ticket has no page to read
  afterwards, and a card must still say what it was. What a card shows of a
  live item is read again by the page; the snapshot is what is left.
"""

from __future__ import annotations

import contextvars
import functools
import logging
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Concatenate, ParamSpec, TypeVar, cast

from .. import log

logger = logging.getLogger(__name__)

P = ParamSpec("P")
R = TypeVar("R")

HEADER = "X-Ponos-Chat"

KINDS = ("ticket", "schedule", "project", "goal")

# What happened, from the weakest to the strongest: a second touch of the same
# item in one turn keeps the stronger — created then edited is still created.
ACTIONS = ("modified", "created", "deleted")


@dataclass(frozen=True)
class Origin:
    """Where a write came from: the conversation it names, and the MCP tool that made it."""

    chat: str = ""
    tool: str = ""


ORIGIN: contextvars.ContextVar[Origin | None] = contextvars.ContextVar("ponos_origin", default=None)


def merged(held: list[dict[str, Any]], card: dict[str, Any]) -> None:
    """`card` put in `held`: one per item, the strongest action, the latest words."""
    for index, one in enumerate(held):
        if one["kind"] == card["kind"] and one["id"] == card["id"]:
            stronger = ACTIONS.index(card["action"]) >= ACTIONS.index(one["action"])
            # Deleted and made again is not a thing; created and then edited stays created.
            held[index] = {**card, "action": card["action"] if stronger else one["action"]}
            return
    held.append(card)


def snapshot(api: Any, kind: str, identifier: str, action: str) -> dict[str, Any] | None:
    """The card of one item as it stands: what the page draws, and keeps with the exchange."""
    bare = str(identifier).replace("-", "")
    card: dict[str, Any] = {
        "kind": kind,
        "id": bare,
        "action": action,
        "ref": "",
        "title": "",
        "project": "",
        "icon": {"kind": ""},
        "status": "",
    }
    if kind == "ticket":
        found = api.ticket(bare)
        card.update(
            ref=found.get("public_id") or "",
            title=found.get("title") or "",
            project=found.get("project") or "",
            icon=found.get("project_icon") or {"kind": ""},
            status=found.get("column") or "",
        )
    elif kind == "project":
        row = next((one for one in api.projects().values() if one["id"] == bare), None)
        if row is None:
            return None
        card.update(title=row["name"], icon=row.get("icon") or {"kind": ""})
    elif kind == "goal":
        row = next((one for one in api.goals()["goals"] if one["id"] == bare), None)
        if row is None:
            return None
        card.update(title=row["name"])
    elif kind == "schedule":
        row = next((one for one in api.schedules()["schedules"] if one["id"] == bare), None)
        if row is None:
            return None
        project: dict[str, Any] = next(
            (one for one in api.projects().values() if one["id"] == row.get("project_id")), {}
        )
        card.update(
            title=row["name"],
            project=row.get("project") or "",
            icon=project.get("icon") or {"kind": ""},
        )
    else:
        return None
    return card


def _identifier(args: tuple[Any, ...], kwargs: dict[str, Any]) -> str:
    first = args[0] if args else next(iter(kwargs.values()), "")
    return first if isinstance(first, str) else ""


def touching(
    kind: str, action: str
) -> Callable[
    [Callable[Concatenate[Any, P], R]],
    Callable[Concatenate[Any, P], R],
]:
    """Mark a method of `Api` as one that creates, changes or deletes a `kind` of item.

    Whatever the method does, it does the same; when its write has an
    `ORIGIN`, the item is also said to the conversation that asked for it. A
    snapshot that cannot be taken costs the card, never the write.
    """

    def decorate(method: Callable[Concatenate[Any, P], R]) -> Callable[Concatenate[Any, P], R]:
        @functools.wraps(method)
        def wrapper(self: Any, *args: P.args, **kwargs: P.kwargs) -> R:
            origin = ORIGIN.get()
            if origin is None:
                return method(self, *args, **kwargs)
            # A deleted item has no page afterwards: it is read before.
            before: dict[str, Any] | None = None
            if action == "deleted":
                before = _quietly(self, kind, _identifier(args, kwargs), action)
            result = method(self, *args, **kwargs)
            card = before
            if action != "deleted":
                made = result.get("id") if action == "created" and isinstance(result, dict) else ""
                card = _quietly(self, kind, str(made or _identifier(args, kwargs)), action)
            if card is not None:
                self.chat.touch(card, origin)
            return result

        return cast("Callable[Concatenate[Any, P], R]", wrapper)

    return decorate


def _quietly(api: Any, kind: str, identifier: str, action: str) -> dict[str, Any] | None:
    if not identifier:
        return None
    try:
        return snapshot(api, kind, identifier, action)
    except Exception:
        logger.exception("touches: no card for %s %s", kind, identifier, extra=log.FILE_ONLY)
        return None
