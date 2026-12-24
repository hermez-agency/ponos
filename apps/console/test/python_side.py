"""The Python console's half of the contract — see contract.test.ts.

Run by Vitest with a state of its own in `XDG_STATE_HOME`. `seed` fills a board through the
functions that write a real one, and says the ids it drew; `serve` is the installed console,
on a port of its own and without what `serve` starts beside it: the watch for a new version
goes to the network, and a board being compared must not move.
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "src"))

from ponos import (  # noqa: E402
    config,
    db,
    library,
    memory,
    notifications,
    page_files,
    pages,
    pause,
    preview,
    state,
    tickets,
    triggers,
    vault_store,
    workflows,
)
from ponos.web import accounts, oauth  # noqa: E402

PICTURE = b"\x89PNG\r\n\x1a\n" + b"\0" * 32


def at(day: int, hour: int = 12) -> str:
    return f"2026-11-{day:02d}T{hour:02d}:00:00+00:00"


def workflow(project: str) -> dict[str, str]:
    graph = workflows.read_graph(
        [
            {"id": "a", "type": "prompt", "title": "Écrire", "text": "Écris."},
            {"id": "b", "type": "if", "text": "Est-ce bon ?"},
            {"id": "c", "type": "prompt", "text": "Publie\nla page"},
        ],
        [
            {"source": "a", "output": "next", "target": "b"},
            {"source": "b", "output": "yes", "target": "c"},
        ],
    )
    kept = workflows.save("", "Rédaction", project, graph)
    workflows.save("", "éclair", "", graph)
    schedule = pages.new_id()
    gone = workflows.launch(kept.id, schedule=schedule)
    written = tickets.create("Écrire", project=project, status="done")
    workflows.keep(gone.id, workflows.Step("a", workflows.DONE, written.id, True, "next"))
    workflows.keep(gone.id, workflows.Step("b", workflows.FAILED, output="yes", reason="non"))
    workflows.end(gone.id, workflows.FAILED, "step-failed", "b")
    running = workflows.launch(kept.id, ticket=written.id, given=(("Brief", "texte"),))
    return {"workflow": kept.id, "run": running.id, "over": gone.id}


def seed() -> dict[str, Any]:
    board = pages.Pages(config.BoardNames())
    alpha = board.create_row("projects", "Été & Co", {}).replace("-", "")
    board.create_row("projects", "beta", {})
    board.set_context("Réponds en français.\n\n- Des phrases courtes.")

    made = [
        tickets.create(f"Ticket {day}", project=alpha, created_at=at(day), edited_at=at(day))
        for day in range(1, 8)
    ]
    first, second = made[0], made[1]
    tickets.update(first.id, status="ready")
    tickets.comment(second.id, "une remarque", author="Salva")
    state.record(
        {"id": first.id, "ticket": "Ticket 1", "status": "done", "pull_request": "https://x/pull/1"}
    )
    with db.transaction() as connection:
        for status, reason in (("done", ""), ("blocked", "il manque une clé")):
            connection.execute(
                "INSERT INTO runs (ticket, title, started_at, ended_at, status, reason, cost_usd)"
                " VALUES (?, 'x', ?, ?, ?, ?, 0.5)",
                (second.id, at(9, 10), at(9, 11), status, reason),
            )
    notifications.add("review", first.id, "Ticket 1")
    notifications.add("blocked", second.id, "Ticket 2 — « prêt »")
    notifications.read(1)

    memory.add("Le dépôt se teste avec pnpm.", "project", alpha)
    memory.add("Salva préfère les phrases courtes.", "preference", "")
    memory.propose("Une proposition à relire.", "reference", source="session", ref=first.id)

    goal = board.create_row("goals", "Vendre", {}).replace("-", "")
    hook, key = triggers.create({"name": "Sentry", "preset": "sentry", "project": alpha})
    triggers.create({"name": "Autre", "preset": "generic", "kind": "code", "subtype": "bug"})

    data = "été".encode()
    files = [
        library.save("devis été (1).pdf", io.BytesIO(data), len(data), 99, project_list=[alpha]),
        library.save("notes.txt", io.BytesIO(data), len(data), 99, tag_list="Été, zoo"),
        library.save("logo.png", io.BytesIO(PICTURE), len(PICTURE), 99, description="Le logo"),
    ]

    entry = vault_store.create(
        "npm token", "token", {"value": "npm-façade-123456"}, ["Été & Co"], "Publier", by="Salva"
    )
    vault_store.create("Umami", "login", {"user": "bob", "password": "un mot de passe"}, ["*"])
    vault_store.used(["NPM_TOKEN"], first.id, "Été & Co")

    kept = preview.folder(first.id)
    kept.mkdir(parents=True, exist_ok=True)
    (kept / "accueil-1.png").write_bytes(PICTURE)
    page_file = pages.new_id()
    page_files.directory().mkdir(parents=True, exist_ok=True)
    (page_files.directory() / f"{page_file.replace('-', '')}.png").write_bytes(PICTURE)

    accounts.record(first.id, accounts.owner("salva@example.com"), "moved", "ready")
    pause.begin("drain", by="Salva")

    client = oauth.register(
        {"client_name": "claude.ai", "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"]}
    )
    _, reading = oauth.local("Lecteur", write=False)
    return {
        "project": alpha,
        "ticket": first.id,
        "public": first.public_id,
        "second": second.id,
        "goal": goal,
        "hook": hook.id,
        "key": key,
        "files": [one["id"] for one in files],
        "entry": entry["id"],
        "page_file": page_file,
        "client": client["client_id"],
        "reading": reading,
        **workflow(alpha),
    }


def serve(code: str = "") -> None:
    """The console, until it is killed: its address on the first line."""
    from ponos.web import app, server
    from ponos.web.api import Api

    read = config.load()
    secret = server.token(read)
    entry = server.sign_in(read, secret)
    drawn = code if server.claimable(read, entry) else ""
    console = app.Console(("127.0.0.1", 0), Api(read), secret, entry, drawn)
    print(f"http://127.0.0.1:{console.server_address[1]}", flush=True)
    console.serve_forever()


COMMANDS = {"seed": seed, "serve": serve}

if __name__ == "__main__":
    said = COMMANDS[sys.argv[1]](*sys.argv[2:])  # type: ignore[operator]
    if sys.argv[1] != "serve":
        print(json.dumps(said))
