"""What packaging/proof/rehearsal.sh compares: two boards, and what two consoles say of one.

    compare.py boards <before.db> <after.db>     the rows lost, changed and added, table by table
    compare.py pages <directory> <console> <state>   what the console answers, address by address
    compare.py answers <directory> <directory>   where two of those differ
    compare.py ticket <board.db>                 a ticket to write on

Standard library: it runs in the container. A row lost in a table of somebody's work, or an
address one console serves and the other does not, ends it with 1; the rest is printed, for
a daemon at work moves its own tables and a page says what time it is.
"""

from __future__ import annotations

import json
import sqlite3
import sys
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

# What nobody would forgive to find shorter; the others are caches, holds and sign-ins.
WORK = (
    *("board_pages", "chats", "history", "ideas", "images", "memories", "project_settings"),
    *("runs", "skills", "spending", "steps", "ticket_comments", "ticket_results", "tickets"),
    "workflows",
)


def opened(path: str) -> sqlite3.Connection:
    return sqlite3.connect(f"{Path(path).as_uri()}?mode=ro", uri=True)


def rows(board: sqlite3.Connection, table: str) -> Counter[str]:
    return Counter(map(repr, board.execute(f'SELECT * FROM "{table}"')))


def boards(before: str, after: str) -> int:
    one, other = opened(before), opened(after)
    names = "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
    tables = [name for (name,) in one.execute(names)]
    if tables != [name for (name,) in other.execute(names)]:
        print("  ✗ the two boards have not the same tables")
        return 1
    if other.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        print("  ✗ the board is damaged")
        return 1
    held = lost = 0
    for table in tables:
        was, now = rows(one, table), rows(other, table)
        held += was.total()
        gone, came = (was - now).total(), (now - was).total()
        if gone or came:
            print(f"  · {table}: {was.total()} rows, {gone} no longer as they were, {came} new")
        if table in WORK and now.total() < was.total():
            print(f"  ✗ {table} has {was.total() - now.total()} row(s) less")
            lost += 1
    if not lost:
        print(f"  ✓ {held} rows in {len(tables)} tables, none of anybody's work lost")
    return bool(lost)


def addresses(state: str) -> list[str]:
    board = opened(f"{state}/ponos.db")

    def some(query: str) -> list[str]:
        return [str(value) for (value,) in board.execute(query)]

    asked = [
        *("board", "me", "runner", "context", "goals", "projects", "projects/check", "settings"),
        *("memories", "memories?status=proposed", "library", "workflows", "skills", "ideas"),
        *("schedules", "triggers", "vault", "accounts", "notifications", "machine", "mcp"),
        *("activity", "activity?per_page=200", "history", "statistics", "logs"),
        *("chat", "chat/sessions", "spending.csv?from=2026-11-01&to=2027-01-01"),
    ]
    # The newest, the longest discussed and the oldest: what the years left differs.
    picked = [
        *some("SELECT id FROM tickets ORDER BY created_at DESC LIMIT 40"),
        *some("SELECT ticket FROM ticket_comments GROUP BY 1 ORDER BY count(*) DESC LIMIT 20"),
        *some("SELECT id FROM tickets ORDER BY created_at LIMIT 20"),
    ]
    for ticket in dict.fromkeys(picked):
        asked += [f"tickets/{ticket}{page}" for page in ("", "/runs", "/talk", "/audit")]
    asked += [f"runs/{run}/steps" for run in some("SELECT id FROM runs ORDER BY id DESC LIMIT 20")]
    asked += [f"chat/{chat}" for chat in some("SELECT id FROM chats LIMIT 20")]
    projects = some("SELECT DISTINCT project FROM tickets WHERE project != '' ORDER BY 1")
    for project in projects:
        asked += [f"projects/{project}{page}" for page in ("", "/brief", "/notes")]
    return [f"/api/{address}" for address in asked]


def pages(target: str, console: str, state: str) -> int:
    token = Path(state, "web", "token").read_text(encoding="utf-8").strip()
    folder = Path(target)
    folder.mkdir(parents=True, exist_ok=True)
    said = {}
    for address in addresses(state):
        request = urllib.request.Request(
            console + address, headers={"Authorization": f"Bearer {token}"}
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as answer:
                status, body = answer.status, answer.read()
        except urllib.error.HTTPError as error:
            status, body = error.code, error.read()
        try:
            read = json.loads(body)
        except ValueError:
            read = body.decode("utf-8", "replace")
        said[address] = {"status": status, "body": read}
    (folder / "answers.json").write_text(json.dumps(said, ensure_ascii=False), encoding="utf-8")
    counted = Counter(answer["status"] for answer in said.values())
    print(f"  · {len(said)} addresses asked: {dict(counted)}")
    return 0


def apart(one: Any, other: Any, where: str = "") -> list[str]:
    """The paths at which the two differ, a list's places all named alike."""
    if isinstance(one, dict) and isinstance(other, dict):
        return [
            path
            for key in {**one, **other}
            for path in (
                apart(one[key], other[key], f"{where}.{key}")
                if key in one and key in other
                else [f"{where}.{key} ({'only after' if key in other else 'only before'})"]
            )
        ]
    if isinstance(one, list) and isinstance(other, list) and len(one) == len(other):
        pairs = zip(one, other, strict=True)
        return [path for left, right in pairs for path in apart(left, right, f"{where}[]")]
    return [] if one == other else [where or "."]


def answers(before: str, after: str) -> int:
    one, other = (
        json.loads(Path(folder, "answers.json").read_text(encoding="utf-8"))
        for folder in (before, after)
    )
    refused, differing, same = 0, Counter[str](), 0
    for address, said in one.items():
        then = other.get(address)
        if then is None:
            continue
        if then["status"] != said["status"]:
            print(f"  ✗ {address}: {said['status']} before, {then['status']} after")
            refused += 1
            continue
        paths = set(apart(said["body"], then["body"]))
        same += not paths
        kind = "/".join(part if len(part) < 12 else "…" for part in address.split("/"))
        differing.update(f"{kind}  {path}" for path in paths)
    print(f"  · {same} of {len(one)} answers are the same to the letter; the others differ at")
    for path, count in sorted(differing.items()):
        print(f"      {path}" + (f"  ×{count}" if count > 1 else ""))
    return bool(refused)


def ticket(board: str) -> int:
    print(opened(board).execute("SELECT id FROM tickets WHERE status = 'done'").fetchone()[0])
    return 0


VERBS: dict[str, Callable[..., int]] = {
    "boards": boards,
    "pages": pages,
    "answers": answers,
    "ticket": ticket,
}

if __name__ == "__main__":
    sys.exit(VERBS[sys.argv[1]](*sys.argv[2:]))
