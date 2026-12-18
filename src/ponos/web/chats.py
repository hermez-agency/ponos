"""The conversations of the console, kept in `ponos.db` and not in a file.

The chat used to be one conversation in `chat.json`: a new one buried the old,
and the old stayed resumable only by an identifier nobody wrote down. A person
who talks to the workspace every day wants what Claude or ChatGPT give — the
list of what was said, and the way back into any of it — so each conversation is
a row, whole: its title, the model it runs on, the project it is about, the
Claude Code session behind it and the transcript the page draws.

**The transcript is one JSON column.** It is only ever read to be drawn or
searched, never queried by message, and a row per message would turn opening a
conversation into a join for nothing. Searching the content is a `LIKE` over
that column: slow on a very long history, and a long history is a few hundred
short conversations here.

**What `ponos.db` cannot read is not a reason to fail.** Every function answers
"nothing" on a database error, as the other notes the runner keeps for itself
do: a console whose conversations cannot be listed still talks.
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from typing import Any

from .. import db

# A title made of the first message is a label, not a quotation.
TITLE_LENGTH = 60


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def titled(text: str) -> str:
    """A title for a conversation, from what was first said in it."""
    line = next((part for part in text.strip().splitlines() if part.strip()), "")
    line = re.sub(r"\s+", " ", line).strip()
    if len(line) <= TITLE_LENGTH:
        return line
    return line[: TITLE_LENGTH - 1].rstrip() + "…"


def _summary(row: tuple[Any, ...]) -> dict[str, Any]:
    identifier, title, model, project, turns, updated, created = row
    return {
        "id": identifier,
        "title": title,
        "model": model,
        "project": project,
        "turns": turns,
        "updated": updated or created,
    }


def save(chat: dict[str, Any]) -> None:
    """Write one conversation, whole — created by the first time it is saved."""
    try:
        with db.transaction() as connection:
            connection.execute(
                "INSERT INTO chats (id, title, model, project, claude, turns, folder, created, updated, messages, renamed) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT (id) DO UPDATE SET title = excluded.title, model = excluded.model, "
                "project = excluded.project, claude = excluded.claude, turns = excluded.turns, "
                "folder = excluded.folder, updated = excluded.updated, messages = excluded.messages, "
                "renamed = excluded.renamed",
                (
                    chat["id"],
                    chat.get("title", ""),
                    chat.get("model", ""),
                    chat.get("project", ""),
                    chat.get("claude", ""),
                    int(chat.get("turns", 0)),
                    chat.get("folder", ""),
                    chat.get("created") or now(),
                    chat.get("updated") or now(),
                    json.dumps(chat.get("messages", []), ensure_ascii=False),
                    int(bool(chat.get("renamed", False))),
                ),
            )
    except db.ERRORS:
        pass


def load(identifier: str) -> dict[str, Any] | None:
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT id, title, model, project, claude, turns, folder, created, updated, messages, renamed "
                "FROM chats WHERE id = ?",
                (identifier,),
            ).fetchone()
    except db.ERRORS:
        return None
    return _chat(row) if row else None


def latest() -> dict[str, Any] | None:
    """The conversation spoken in last, which is the one the console reopens on."""
    try:
        with db.transaction(immediate=False) as connection:
            row = connection.execute(
                "SELECT id, title, model, project, claude, turns, folder, created, updated, messages, renamed "
                "FROM chats ORDER BY updated DESC, rowid DESC LIMIT 1"
            ).fetchone()
    except db.ERRORS:
        return None
    return _chat(row) if row else None


def _chat(row: tuple[Any, ...]) -> dict[str, Any]:
    (
        identifier,
        title,
        model,
        project,
        claude,
        turns,
        folder,
        created,
        updated,
        messages,
        renamed,
    ) = row
    try:
        said = json.loads(messages or "[]")
    except ValueError:
        said = []
    return {
        "id": identifier,
        "title": title,
        "model": model,
        "project": project,
        "claude": claude,
        "turns": turns,
        "folder": folder,
        "renamed": bool(renamed),
        "created": created,
        "updated": updated,
        "messages": said if isinstance(said, list) else [],
    }


def listing(query: str = "") -> list[dict[str, Any]]:
    """Every conversation, the latest first; those that mention `query` when there is one.

    `matched` says where the words were found — the title, or deeper in the
    transcript — because a title that does not contain them and a list that
    still shows the row would otherwise look like a mistake.
    """
    query = query.strip()
    try:
        with db.transaction(immediate=False) as connection:
            if query:
                like = (
                    "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
                )
                rows = connection.execute(
                    "SELECT id, title, model, project, turns, updated, created, "
                    "title LIKE ? ESCAPE '\\' FROM chats "
                    "WHERE title LIKE ? ESCAPE '\\' OR project LIKE ? ESCAPE '\\' OR messages LIKE ? ESCAPE '\\' "
                    "ORDER BY updated DESC, rowid DESC",
                    (like, like, like, like),
                ).fetchall()
            else:
                rows = connection.execute(
                    "SELECT id, title, model, project, turns, updated, created, 1 FROM chats "
                    "ORDER BY updated DESC, rowid DESC"
                ).fetchall()
    except db.ERRORS:
        return []
    found = []
    for *row, in_title in rows:
        said = _summary(tuple(row))
        if query:
            said["matched"] = "title" if in_title else "content"
        found.append(said)
    return found


def remove(identifier: str) -> bool:
    try:
        with db.transaction() as connection:
            return connection.execute("DELETE FROM chats WHERE id = ?", (identifier,)).rowcount > 0
    except db.ERRORS:
        return False


def recent_models(limit: int = 8) -> list[str]:
    """The models conversations were last run on, the latest first, each once."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT model FROM chats WHERE model <> '' GROUP BY model "
                "ORDER BY MAX(updated) DESC LIMIT ?",
                (limit,),
            ).fetchall()
    except db.ERRORS:
        return []
    return [row[0] for row in rows]


# What a prefix of an identifier must hold to name a conversation: shorter and
# it would name whichever was listed first.
PREFIX = 4


def resolve(given: str) -> tuple[dict[str, Any] | None, list[str]]:
    """The conversation an identifier names — whole, or by its first digits.

    The second value is the identifiers a prefix matches when it matches more
    than one, so that the command can say which, rather than pick.
    """
    given = given.strip().lower()
    found = load(given)
    if found is not None or len(given) < PREFIX:
        return found, []
    like = given.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT id FROM chats WHERE id LIKE ? ESCAPE '\\' ORDER BY updated DESC", (like,)
            ).fetchall()
    except db.ERRORS:
        return None, []
    if len(rows) == 1:
        return load(rows[0][0]), []
    return None, [row[0] for row in rows]


def transcript(chat: dict[str, Any], tools: bool = False) -> str:
    """A conversation as text to be read: who said what, without the noise of the tools.

    With `tools`, each call and what it answered is told between the messages —
    the calls are what made the conversation do something, and a reader who
    wants to know how an answer was reached needs them.
    """
    names = {
        "you": "User",
        "workspace": "Assistant",
        "error": "Error",
        "stopped": "Assistant (stopped)",
    }
    lines = [
        f"# {chat.get('title') or 'Untitled conversation'}",
        f"id: {chat['id']} · project: {chat.get('project') or '-'} · "
        f"model: {chat.get('model') or 'default'} · updated: {chat.get('updated') or ''}",
    ]
    for message in chat.get("messages", []):
        if not isinstance(message, dict):
            continue
        text = str(message.get("text") or "").strip()
        attached = [str(item.get("name", "")) for item in message.get("attachments") or []]
        if attached:
            text += ("\n" if text else "") + "[files: " + ", ".join(attached) + "]"
        if tools:
            for part in message.get("parts") or []:
                if part.get("type") == "tool-call":
                    lines += ["", f"  → {part.get('name', 'tool')} {part.get('arguments', '')}"]
                elif part.get("type") == "tool-result":
                    lines += ["", f"  ← {str(part.get('content', '')).strip()}"]
        if text:
            who = names.get(str(message.get("role")), str(message.get("role")))
            lines += ["", f"## {who} · {message.get('at', '')}", "", text]
    return "\n".join(lines)
