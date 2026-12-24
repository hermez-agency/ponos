"""How hard a ticket's session thinks: the levels `claude --effort` takes, and who may ask for the last.

Empty is not a level: nothing is passed, and Claude Code keeps its own default,
as before this column. There is no choice made for a ticket here, unlike its
model (models.py) — a level is only ever somebody's.

**`max` is a person's, as Fable is.** It is the one level that spends without
a ceiling, so it runs only when somebody chose it on the ticket by hand, in the
console. Written by anything else — MCP, the CLI a session can call, an `On`
prompt, a schedule — it is `xhigh`, capped when it is written, since nothing
afterwards can tell who wrote the column; and the sessions around a ticket that
refuse its Fable (a review, an `On` prompt) refuse its `max` the same way.

**A level the model does not take is Claude Code's to settle, and it does.**
Measured on 2.1.358, by reading the requests it sends: a model with no effort
at all (Haiku 4.5, Sonnet 4.5) is sent none, one without `xhigh` (Opus 4.6,
Sonnet 4.6) is sent `high`, a model it does not know (an OpenRouter slug) is
sent the level as written — and asked again without it when it refuses. No
session fails for it, so nothing is refused here: the console says it beside
the choice (`apps/console/src/lib/effort.ts`).
"""

from __future__ import annotations

# From the lightest to the heaviest, as `claude --effort` spells them.
LEVELS = ("low", "medium", "high", "xhigh", "max")

# What a `max` nobody chose by hand runs on instead: the heaviest of the others.
INSTEAD_OF_MAX = "xhigh"

# Claude Code reads it before `--effort`: left in the environment of the
# runner, it would silently win over the level chosen on the ticket.
VARIABLE = "CLAUDE_CODE_EFFORT_LEVEL"


def given(value: object) -> str:
    """The level somebody wrote, or "" for none — `ValueError` on one Claude Code does not know."""
    level = str(value or "").strip().lower()
    if level and level not in LEVELS:
        raise ValueError(f"unknown effort “{level}”: {', '.join(LEVELS)}, or empty for the default")
    return level


def known(value: object) -> str:
    """The level a column holds, "" when it is none: a session is never failed for its effort."""
    level = str(value or "").strip().lower()
    return level if level in LEVELS else ""


def allowed(level: str) -> str:
    """The level a session is given when no person chose it: `max` is `xhigh`."""
    return INSTEAD_OF_MAX if level == "max" else level
