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
    board_journal,
    config,
    db,
    ids,
    library,
    memory,
    notifications,
    page_files,
    pages,
    pause,
    preview,
    state,
    store,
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


def cards() -> dict[str, Any]:
    """A board with one card of each sort: what each wears is read by both consoles."""
    board = pages.Pages(config.BoardNames())
    shop = board.create_row("projects", "Boutique", {"Repository": "acme/shop"})
    board.set_picture(shop, "icon", store.Picture(emoji="🛒"))
    notes = board.create_row("projects", "Notes", {})
    board.set_picture(notes, "icon", store.Picture(url="https://pictures.example/a.png"))
    drawn = board.create_row("projects", "Dessins", {})
    board.set_picture(drawn, "icon", store.Picture(data=PICTURE, type="image/png"))
    goal = board.create_row("goals", "Vendre", {"Projets": [shop], "Statut": "En cours"})
    board.create_row("goals", "Abandonné", {"Statut": "Atteint"})
    code, words = ids.bare(shop), ids.bare(notes)

    def made(title: str, day: int = 5, **said: Any) -> str:
        said = {"project": code, "kind": "code", "status": "ready", **said}
        said = {"created_at": at(day), "edited_at": at(day), **said}
        return tickets.create(title, **said).id

    def ran(ticket: str, *spans: tuple[int, int | None, str, str, float | None]) -> None:
        with db.transaction() as connection:
            for start, end, status, code, cost in spans:
                connection.execute(
                    "INSERT INTO runs (ticket, title, project, kind, subtype, model, started_at,"
                    " ended_at, status, code, cost_usd)"
                    " VALUES (?, 'x', 'Boutique', 'code', 'bug', 'opus', ?, ?, ?, ?, ?)",
                    (ticket, at(9, start), at(9, end) if end else None, status, code, cost),
                )

    held = made("Prêt", subtype="bug", priority=80, goal=ids.bare(goal), effort="max")
    made("Prêt sans type", kind="", subtype="", model="claude-fable-5", day=4)
    made("bug: un titre qui le dit", subtype="", progress="fusion refusée")
    late = made("Daté", status="waiting", scheduled="2040-01-02T09:00:00+01:00")
    tickets.update(late, status="ready")
    behind = made("Après", priority=10)
    tickets.update(behind, after=[held, late, "f" * 32])
    noted = made("Noté", priority=90, project="", kind="writing")
    state.hold({noted: ("places", "2")})
    made("Brouillon", status="draft", progress="une ligne", project=words, kind="writing")
    made("Dessiné", status="draft", project=ids.bare(drawn), kind="")
    link = "ponos://session/abc-1?cwd=/x"
    going = made("En cours", status="progress", session=link, agent="ponos@ici")
    state.enter(going, "rebase", "main")
    ran(going, (8, None, "", "", None))
    asked = made("Bloqué", status="blocked", block="session.question")
    ran(asked, (8, 9, "blocked", "session.question", 0.5), (10, 11, "blocked", "x", 0.25))
    old = made("Bloqué d'avant", status="blocked", kind="writing")
    state.record({"id": old, "ticket": "x", "status": "failed", "code": "runner.crashed"})
    pull = "https://github.com/acme/shop/pull/7"
    review = made("Relecture", status="review", pull_request=pull, cost=1.5, duration=12.0)
    checks = [{"name": "core", "bucket": "fail", "link": "https://ci/1"}]
    row = {"url": pull, "head": "a", "state": "failed", "checks": checks, "since": 1.0}
    state.keep_ci(review, {**row, "asked": 2.0})
    state.keep_rework(review, 2, False)
    tickets.set_result(review, "# Livré\n\n- [x] **La page** [ici](https://x)\n> cité\n| a | b |\n")
    refused = made("Refusé", status="review")
    answered = made("Refusé, puis repris", status="review", edited_at="2040-01-01T00:00:00+00:00")
    report = board_journal.Report()
    for ticket in (refused, answered):
        report.note("conflict", "tickets", ticket, "x", "déplacé ailleurs")
    board_journal.write_journal(report)
    for number in range(53):
        closed = made(f"Fini {number:02d}", day=1 + number % 28, status="done", subtype="bug")
        if number < 6:
            ran(closed, (8, 9, "done", "", 1.0 + number / 8))
    made("Annulé", status="cancelled")
    return {"project": code, "notes": words, "held": held}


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


COMMANDS = {"seed": seed, "cards": cards, "serve": serve}

if __name__ == "__main__":
    said = COMMANDS[sys.argv[1]](*sys.argv[2:])  # type: ignore[operator]
    if sys.argv[1] != "serve":
        print(json.dumps(said))
