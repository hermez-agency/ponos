"""The title a conversation earns once it has been going for a while.

The first message names a conversation for free (`chats.titled`), and for a
person who opens one by pasting an address that name is the address, cut in the
middle: nothing to find it by. After a couple of exchanges a light model reads
the beginning and says what it is about, and says it again now and then because
a conversation drifts. **A title a person wrote is never touched**: `renamed`
is set by the rename and is the only thing that stops this.

Everything here is pure; the call to the model, and what to do when it fails
(keep the title there is, say nothing), is `Chat._retitle`.
"""

from __future__ import annotations

import re
from typing import Any

# The first summary comes after this many exchanges, then every REPEAT.
FIRST = 2
REPEAT = 10

# What of the conversation the model is shown: its beginning, which names the
# subject, and not a transcript that costs more than the title is worth.
MESSAGES = 8
EACH = 600

# A title is a label of six to ten words; past this it was not one.
LENGTH = 100


def due(turns: int) -> bool:
    """Whether the exchange that just ended is one a title is made after."""
    return turns == FIRST or (turns > FIRST and turns % REPEAT == 0)


def prompt(messages: list[dict[str, Any]]) -> str:
    """What the model is asked: the beginning of the conversation, and a title."""
    lines = []
    for message in messages:
        role = message.get("role")
        if role not in ("you", "workspace"):
            continue
        text = " ".join(str(message.get("text") or "").split())
        if text:
            speaker = "User" if role == "you" else "Assistant"
            lines.append(f"{speaker}: {text[:EACH]}")
        if len(lines) >= MESSAGES:
            break
    return (
        "Give a title to the conversation below: six to ten words that say what it is "
        "about, in the language the user writes in. No quotation marks, no final "
        "period, no preamble — answer with the title alone.\n\n" + "\n".join(lines)
    )


def clean(answer: str) -> str:
    """The title out of an answer, or "" when it is not one."""
    line = next((part for part in answer.strip().splitlines() if part.strip()), "")
    line = re.sub(r"^(title|titre)\s*:\s*", "", line.strip(), flags=re.IGNORECASE)
    line = re.sub(r"\s+", " ", line).strip()
    line = line.strip("\"'“”«»`*#. ").strip()
    if not line or len(line) > LENGTH:
        return ""
    return line
