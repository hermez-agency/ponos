"""`web/touches.py`: the writes of an agent, noticed where the console makes them."""

from __future__ import annotations

from typing import Any

from support import case

from ponos.web import touches


class _Chat:
    def __init__(self) -> None:
        self.cards: list[tuple[dict[str, Any], touches.Origin]] = []

    def touch(self, card: dict[str, Any], origin: touches.Origin) -> None:
        self.cards.append((card, origin))


class _Api:
    chat: _Chat

    def __init__(self) -> None:
        self.chat = _Chat()
        self.gone = False

    def ticket(self, identifier: str) -> dict[str, Any]:
        if self.gone:
            raise LookupError(identifier)
        return {"public_id": "PON-9", "title": "Nine", "project": "Ponos", "column": "draft"}

    @touches.touching("ticket", "created")
    def create_ticket(self, title: str) -> dict[str, Any]:
        return {"id": "b" * 32, "title": title}

    @touches.touching("ticket", "deleted")
    def delete_ticket(self, page_id: str) -> dict[str, Any]:
        self.gone = True
        return {"id": page_id}


@case
def a_write_is_a_touch_only_when_somebody_said_where_it_came_from() -> None:
    api = _Api()
    api.create_ticket("by hand")
    assert api.chat.cards == []
    token = touches.ORIGIN.set(touches.Origin(chat="abc"))
    try:
        made = api.create_ticket("by the assistant")
    finally:
        touches.ORIGIN.reset(token)
    assert made["title"] == "by the assistant"
    [(card, origin)] = api.chat.cards
    assert origin.chat == "abc"
    assert (card["id"], card["action"], card["ref"], card["title"], card["status"]) == (
        "b" * 32,
        "created",
        "PON-9",
        "Nine",
        "draft",
    )


@case
def a_deleted_item_is_read_before_it_goes() -> None:
    api = _Api()
    token = touches.ORIGIN.set(touches.Origin(tool="delete_task"))
    try:
        api.delete_ticket("c" * 32)
    finally:
        touches.ORIGIN.reset(token)
    [(card, _)] = api.chat.cards
    assert card["action"] == "deleted" and card["title"] == "Nine"


@case
def a_card_that_cannot_be_read_costs_the_card_and_not_the_write() -> None:
    api = _Api()
    api.gone = True
    token = touches.ORIGIN.set(touches.Origin(chat="abc"))
    try:
        assert api.create_ticket("x")["id"] == "b" * 32
    finally:
        touches.ORIGIN.reset(token)
    assert api.chat.cards == []


@case
def the_strongest_action_of_an_item_is_the_one_kept() -> None:
    held: list[dict[str, Any]] = []
    base = {"kind": "ticket", "id": "d" * 32, "title": "T"}
    touches.merged(held, {**base, "action": "created"})
    touches.merged(held, {**base, "action": "modified", "title": "T2"})
    assert [(card["action"], card["title"]) for card in held] == [("created", "T2")]
    touches.merged(held, {**base, "action": "deleted"})
    touches.merged(held, {**base, "id": "e" * 32, "action": "modified"})
    assert [card["action"] for card in held] == ["deleted", "modified"]
