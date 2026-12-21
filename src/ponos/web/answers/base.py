"""What every answer is made of: the base model, `omitted()` and the types several domains share."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.config import JsonDict


def _undefaulted(schema: JsonDict) -> None:
    schema.pop("default", None)


def omitted(**field: Any) -> Any:
    """A key the answer may leave out: see the package's docstring."""
    return Field(default=None, json_schema_extra=_undefaulted, **field)


class Shape(BaseModel):
    """One shape the API answers in."""

    # `model` and `model_label` are what the page has always read: the
    # namespace Pydantic keeps for itself is not the API's concern.
    model_config = ConfigDict(use_attribute_docstrings=True, protected_namespaces=())


ColumnKey = Literal[
    "draft",
    "waiting",
    "ready",
    "running",
    "blocked",
    "paused",
    "review",
    "validated",
    "done",
    "cancelled",
]


TicketKind = Literal["code", "publication", "writing", "external", "diagnostic"]


IdeaStatus = Literal["proposed", "kept", "discarded", "ticket"]


UpgradePhase = Literal[
    "idle", "waiting", "downloading", "installing", "restarting", "done", "failed"
]
