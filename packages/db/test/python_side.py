"""The Python's half of the tests that share a board with the rewrite — see interop.test.ts.

Run by Vitest with a state of its own in `XDG_STATE_HOME`: one command, one JSON answer.
The rows are made of what the schema says and of nothing else, by the same rule as in
`interop.test.ts`, so that a table a migration adds is covered the day it is added.
"""

from __future__ import annotations

import io
import json
import sqlite3
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "src"))

from ponos import (  # noqa: E402
    config,
    conversation,
    db,
    diagnostic,
    library,
    memory,
    notes,
    pages,
    passwords,
    planning,
    preview,
    project_settings,
    skills,
    state,
    store,
    tickets,
    transfer,
    vault_store,
)
from ponos.ledger import Ledger  # noqa: E402

ROWS = 2


def tables(connection: sqlite3.Connection) -> list[str]:
    found = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        " AND name != 'migrations' ORDER BY name"
    )
    return [str(row[0]) for row in found]


def value(connection: sqlite3.Connection, table: str, column: str, row: int) -> Any:
    """What `column` holds on that row: the parent's own value when it points at one."""
    for link in connection.execute(f"PRAGMA foreign_key_list({table})").fetchall():
        if link[3] == column:
            return value(connection, link[2], link[4] or "id", row)
    kind = next(
        str(found[2])
        for found in connection.execute(f"PRAGMA table_info({table})").fetchall()
        if found[1] == column
    )
    if kind == "INTEGER":
        return row
    if kind == "REAL":
        return row + 0.25
    return f"{column} é {row}".encode() if kind == "BLOB" else f"{column} é {row}"


def fill() -> None:
    with db.transaction() as connection:
        connection.execute("PRAGMA defer_foreign_keys = ON")
        for table in tables(connection):
            connection.execute(f"DELETE FROM {table}")
        for table in tables(connection):
            names = [str(row[1]) for row in connection.execute(f"PRAGMA table_info({table})")]
            for row in range(1, ROWS + 1):
                # `places` holds one row, numbered 1 by a CHECK.
                if table == "places" and row > 1:
                    continue
                quoted = ", ".join(f'"{name}"' for name in names)
                connection.execute(
                    f"INSERT INTO {table} ({quoted}) VALUES ({', '.join('?' * len(names))})",
                    [value(connection, table, name, row) for name in names],
                )


def dump() -> dict[str, list[dict[str, Any]]]:
    with db.transaction(immediate=False) as connection:
        found: dict[str, list[dict[str, Any]]] = {}
        for table in tables(connection):
            cursor = connection.execute(f"SELECT * FROM {table} ORDER BY rowid")
            names = [column[0] for column in cursor.description]
            found[table] = [
                {
                    name: one.hex() if isinstance(one, bytes) else one
                    for name, one in zip(names, row, strict=True)
                }
                for row in cursor.fetchall()
            ]
        return found


def vault_fill() -> None:
    vault_store.create(
        "npm token",
        "token",
        {"value": "npm-façade-123456"},
        ["Zoé", "leadz"],
        "Publier",
        "2030-01-31",
        by="python",
        url="npmjs.com",
    )
    vault_store.create("Umami", "login", {"user": "bob", "password": 'pa"ss\\word é'}, ["*"])
    vault_store.create("Mémo", "note", {"value": "ligne 1\nligne 2"}, [])
    vault_store.keep_own({"SLACK_BOT_TOKEN": "xoxb-python-secret"})
    vault_store.used(["NPM_TOKEN"], "ticket-1", "leadz")


def vault_dump() -> dict[str, Any]:
    entries = vault_store.listing()
    return {
        "entries": entries,
        "history": {entry["name"]: vault_store.history(entry["id"]) for entry in entries},
        "values": {
            variable: vault_store.read(variable)
            for entry in entries
            for variable in entry["variables"]
        },
        "granted": vault_store.granted("LEADZ"),
        "addresses": vault_store.addresses("leadz"),
        "own": vault_store.own(),
        "problem": vault_store.problem(),
    }


def schedule() -> None:
    """Hold the scheduler's place until a line comes in."""
    with state.scheduling():
        print("held", flush=True)
        sys.stdin.readline()


def writing() -> None:
    """Be in the middle of a write until a line comes in."""
    with db.transaction() as connection:
        connection.execute("INSERT INTO claims VALUES ('from-python', 'ready')")
        print("held", flush=True)
        sys.stdin.readline()


def try_schedule() -> str:
    try:
        with state.scheduling():
            return "taken"
    except state.Busy:
        return "busy"


def ticket(identifier: str) -> dict[str, Any]:
    names = config.BoardNames()
    board = Ledger(pages.Pages(names), names)
    page = board.page(identifier)
    found = tickets.get(identifier)
    assert found is not None
    return {
        "title": page.title,
        "status": store.read(page, names.prop("status")),
        "type": store.read(page, names.prop("type")),
        "after": store.read(page, names.prop("after")),
        "text": board.blocks_text(identifier),
        "comments": [one.text for one in board.comments(identifier)],
        "versions": [one.text for one in tickets.results(identifier)],
    }


PROJECT = "0123456789abcdef0123456789abcdef"


def settings_fill() -> None:
    own, name = project_settings, "Brevo"
    own.set_validation(PROJECT, name, {"code": True})
    own.set_ideas(PROJECT, name, False)
    own.set_local_ci(PROJECT, name, True, "make ci")
    own.set_self_review(PROJECT, name, True)
    own.set_browser(PROJECT, name, "chrome")
    own.set_path(PROJECT, name, "~/été")
    own.set_vault(PROJECT, name, {"NPM_TOKEN": "hermez/npm"})
    own.set_setup(PROJECT, name, "make setup")
    own.set_preview(
        PROJECT, name, preview.Setting("make run", "http://localhost:3000", ("/", "/a"))
    )
    own.set_plan(PROJECT, name, planning.Rule(75, ["feature"]))
    host = diagnostic.Host("root@example.org:22", "SSH_KEY", "prod")
    own.set_diagnostic(
        PROJECT, name, diagnostic.Access(("sentry",), (host,), ("https://a.dev",), True)
    )


def settings_dump() -> dict[str, Any]:
    own = project_settings
    return {
        "validation": own.validation(PROJECT),
        "ideas": own.ideas(PROJECT),
        "local_ci": own.local_ci(PROJECT),
        "self_review": own.self_review(PROJECT),
        "browser": own.browser(PROJECT),
        "path": own.path(PROJECT),
        "vault": own.vault(PROJECT),
        "setup": own.setup(PROJECT),
        "preview": own.preview(PROJECT).as_dict(),
        "plan": own.plan(PROJECT).as_dict(),
        "diagnostic": own.diagnostic(PROJECT).as_dict(),
    }


def library_keep() -> dict[str, Any]:
    data = "été".encode()
    return library.save(
        "devis.pdf", io.BytesIO(data), len(data), 99, tag_list="Été", project_list=["A-B"]
    )


def remembered(ticket: str) -> dict[str, Any]:
    """What the other program kept, read here; then the same things, said again, refused."""
    fact, note = "Le client lit le français — seulement.", "Lancer les tests avec TMPDIR."
    made = skills.listing()[0]
    return {
        "memories": memory.for_prompt("proj-x"),
        "again": memory.propose(fact.upper(), "project", "proj-x"),
        "notes": notes.read("proj-x"),
        "noted": notes.propose("proj-x", "X", note.lower()),
        "skill": [made["name"], made["scope"], made["files"], skills.get(made["id"])["markdown"]],
        "session": conversation.Threads().session_of(ticket, "d1"),
        "answers": conversation.Threads().answered_lately(ticket),
        "stopped": conversation.Threads().stopped_after(ticket),
        "added": memory.add("Écrit par le Python.", "reference")["id"],
    }


def transfer_export(path: str) -> dict[str, Any]:
    _, blob, manifest = transfer.export(transfer.KEYS)
    Path(path).write_bytes(blob)
    return manifest


def transfer_import(path: str, mode: str) -> dict[str, Any]:
    archive = transfer.read(Path(path).read_bytes())
    return transfer.run(archive, mode=mode, apply=True, confirmed=True)


COMMANDS = {
    "transfer-export": transfer_export,
    "transfer-import": transfer_import,
    "remembered": remembered,
    "settings-fill": settings_fill,
    "settings-dump": settings_dump,
    "library-keep": library_keep,
    "library-prompt": lambda: library.for_prompt("ab"),
    "library-listing": library.listing,
    "digest": passwords.digest,
    "matches": passwords.matches,
    "config-edit": lambda path, key: config.edit(Path(path), [("claude", "api_key", key)]),
    "config-token": lambda path: config.load(Path(path)).web.token,
    "fill": fill,
    "dump": dump,
    "vault-fill": vault_fill,
    "vault-dump": vault_dump,
    "vault-rotate": lambda: vault_store.rotate()[0],
    "schedule": schedule,
    "writing": writing,
    "try-schedule": try_schedule,
    "scheduler": state.scheduler,
    "ticket": ticket,
}

if __name__ == "__main__":
    answer = COMMANDS[sys.argv[1]](*sys.argv[2:])  # type: ignore[operator]
    if sys.argv[1] not in ("schedule", "writing"):
        print(json.dumps(answer))
