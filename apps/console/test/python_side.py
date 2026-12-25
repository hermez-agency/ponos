"""The Python console's half of the contract — see contract.test.ts.

Run by Vitest with a state of its own in `XDG_STATE_HOME`. `seed` fills a board through the
functions that write a real one, and says the ids it drew; `serve` is the installed console,
on a port of its own and without what `serve` starts beside it: the watch for a new version
goes to the network, and a board being compared must not move.
"""

from __future__ import annotations

import io
import json
import os
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "src"))

from ponos import (  # noqa: E402
    board_journal,
    config,
    db,
    disk,
    ideas,
    ids,
    library,
    memory,
    notifications,
    page_files,
    pages,
    pause,
    preview,
    project_settings,
    question,
    state,
    store,
    tickets,
    triggers,
    vault_store,
    voice,
    workflows,
)
from ponos.web import accounts, attachments, chats, console, oauth  # noqa: E402

PICTURE = b"\x89PNG\r\n\x1a\n" + b"\0" * 32


def at(day: int, hour: int = 12) -> str:
    return f"2026-11-{day:02d}T{hour:02d}:00:00+00:00"


def session_log(name: str, *events: dict[str, Any], half: bool = True) -> None:
    """A session's log: its events, then `half` a line, as one that is killed leaves it."""
    disk.private_dir(state.logs_dir())
    lines = [json.dumps(event, ensure_ascii=False) for event in events]
    log = state.logs_dir() / name
    written = "\n".join([*lines, *(['{"type": "assi'] if half else [])])
    with disk.open_private(log, "w") as opened:
        opened.write(written)
    # Long over: one just written would be read as a session in flight.
    os.utime(log, ns=(1_794_000_000_123_456_789, 1_794_000_000_123_456_789))


def ended(milliseconds: int) -> dict[str, Any]:
    return {"type": "result", "subtype": "success", "duration_ms": milliseconds, "result": "Fait."}


def assistant(*content: dict[str, Any]) -> dict[str, Any]:
    return {"type": "assistant", "uuid": "u-1", "message": {"content": list(content)}}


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
    workflows.end(gone.id, workflows.FAILED, "model-failed", "b")
    running = workflows.launch(kept.id, ticket=written.id, given=(("Brief", "texte"),))
    return {"workflow": kept.id, "run": running.id, "over": gone.id}


def conversations(project: str) -> dict[str, str]:
    """Three of them: one with all a message can hold, one from before parts, one stopped."""
    kept = attachments.Folder(console.attachments_dir(), "f" * 16).save(
        "écran 1.png", io.BytesIO(PICTURE), len(PICTURE), 99
    )
    call = {
        "type": "tool-call",
        "id": "toolu_1",
        "name": "Bash",
        "arguments": '{"command": "ls"}',
        "input": {"command": "ls"},
        "state": "input-complete",
        "metadata": {"providerExecuted": True},
    }
    card = {
        "kind": "ticket",
        "id": "a" * 32,
        "action": "created",
        "ref": "PON-1",
        "title": "Né ici",
    }
    asked = {
        "role": "you",
        "text": "Où en est « l’été » à 100 % ?",
        "at": at(8, 9),
        "id": "msg-1",
        "attachments": [kept.as_dict()],
    }
    answered = {
        "role": "workspace",
        "text": "Treize tickets.",
        "at": at(8, 10),
        "id": "ponos-1",
        "parts": [call, {"type": "text", "content": "Treize tickets."}],
        "seconds": 12.5,
        "cost": 0.0123,
        "touches": [{**card, "project": "", "icon": {"kind": ""}, "status": "draft"}],
    }
    row = {"folder": "f" * 16, "model": "opus", "claude": "s-1", "turns": 1, "renamed": True}
    talk = {"id": "aaaaaaaaaaaa", "title": "L’été", "project": project, "created": at(8), **row}
    chats.save({**talk, "messages": [asked, answered]})
    old = [("you", "Combien ?"), ("error", "claude not found in PATH"), ("stopped", ""), ("", "x")]
    before = [{"role": role, "text": text, "at": at(7)} for role, text in old]
    blank = {"folder": "", "claude": "", "turns": 2, "project": "", "created": at(7)}
    chats.save(
        {"id": "bbbbbbbbbbbb", "title": "Combien ?", "model": "a/b", **blank, "messages": before}
    )
    chats.save({"id": "cccccccccccc", "title": "Sans rien", "model": "", **blank, "messages": []})
    with db.transaction() as connection:
        for day, letter in ((8, "a"), (7, "b"), (6, "c")):
            connection.execute("UPDATE chats SET updated = ? WHERE id = ?", (at(day), letter * 12))
    return {"talk": talk["id"], "older": "b" * 12, "dropped": kept.id}


def seed() -> dict[str, Any]:
    board = pages.Pages(config.BoardNames())
    alpha = board.create_row("projects", "Été & Co", {}).replace("-", "")
    # Its columns as somebody named them, before the console wrote any.
    beta = board.create_row("projects", "beta", {"github": "acme/beta", "Dossier": ""})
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
        connection.execute("UPDATE runs SET reported = 'claude-opus-4-8' WHERE id = 1")
        for position, kind, tool, text, anchor in (
            (1, "said", "", "Je lis le dépôt.", "u-1"),
            (2, "tool", "Bash", "pnpm test", ""),
            (3, "error", "", "un test échoue", "u-2"),
            (4, "tool", "Edit", "src/a.ts", "u-3"),
            (5, "said", "", "Corrigé.", "u-4"),
        ):
            connection.execute(
                "INSERT INTO steps (run, position, at, kind, tool, text, anchor)"
                " VALUES (1, ?, ?, ?, ?, ?, ?)",
                (position, at(9, 10), kind, tool, text, anchor),
            )
    said = voice.Voice("fr")
    asked = question.parse("WHY: deux choix\nQUESTION: Où ?\nMODE: free\nRESULT: blocked — x")
    assert asked is not None
    report = said.report(said.verdict("blocked", "rien"), *said.question(asked))
    tickets.comment(second.id, f"{said.say('relayed', channel='Telegram')}.\nOui, vas-y.")
    tickets.comment(second.id, report, author=board.me())
    call = {"type": "tool_use", "id": "t", "name": "Bash", "input": {"command": "ls"}}
    session_log(
        "20261109-100000-1a2b3c4d.jsonl",
        {"type": "system", "subtype": "init", "model": "claude-opus-4-8"},
        assistant({"type": "text", "text": "Je lis.\nPuis j’écris."}, call),
        ended(90_000),
    )
    session_log("20261110-100000-ffffffff.jsonl", ended(1))
    with disk.open_private(state.logs_dir() / "ponos.log", "w") as opened:
        opened.write("un\ndeux\n\ntrois é\n")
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
    return {
        "project": alpha,
        "beta": ids.bare(beta),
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
        **mcp_keys(),
        **workflow(alpha),
        **conversations("Été & Co"),
    }


def mcp_keys() -> dict[str, str]:
    """Two keys of the MCP server: one that reads, one that writes."""
    return {
        "reading": oauth.local("Lecteur", write=False)[1],
        "writing": oauth.local("Auteur", write=True)[1],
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
    made("Brouillon", status="draft", progress="une ligne", on_change="préviens-moi", project=words)
    made("Dessiné", status="draft", project=ids.bare(drawn), kind="")
    link = "ponos://session/abc-1?cwd=/x"
    going = made("En cours", status="progress", session=link, agent="ponos@ici")
    state.enter(going, "rebase", "main")
    ran(going, (8, None, "", "", None))
    with db.transaction() as connection:
        connection.execute(
            "UPDATE runs SET reported = 'claude-opus-4-8' WHERE ticket = ?", (going,)
        )
    for name, milliseconds in (("20261108", 90_000), ("20261109", 150_000)):
        session_log(f"{name}-080000-{going[-8:]}.jsonl", ended(milliseconds), half=False)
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
    digest = ids.bare(board.create_row("schedules", "Digest", {}))
    born = made("Digest — 2026-11-05", status="draft")
    state.occurred(digest, "born", ticket=born, title="Digest — 2026-11-05")
    orphan = made("Né d’une récurrence partie", status="draft")
    state.occurred("e" * 32, "born", ticket=orphan, title="x")
    before = made("Né avant les liens", status="draft")
    for ticket, schedule, name in ((orphan, "e" * 32, "Partie"), (before, "", "Digest")):
        line = {"id": ticket, "ticket": "x", "status": "scheduled", "from": name}
        state.record({**line, "schedule": schedule})
    made("Digest — 2026-11-06", status="draft")
    made("Digest — 2026-12-24", status="draft")
    prompt = {"id": "a", "type": "prompt", "title": "Écrire", "text": "Écris."}
    kept = workflows.save("", "Rédaction", code, workflows.read_graph([prompt], []))
    workflows.launch(kept.id, ticket=made("Lancé", status="draft"), given=(("Brief", "texte"),))
    return {
        "project": code,
        "notes": words,
        "drawn": ids.bare(drawn),
        "held": held,
        "goal": ids.bare(goal),
        "digest": digest,
        "review": review,
        **mcp_keys(),
    }


def waiting() -> dict[str, Any]:
    """Tickets that wait for somebody, each stopped its own way, and ideas to sort."""
    board = pages.Pages(config.BoardNames())
    shop = ids.bare(board.create_row("projects", "Boutique", {}))
    away = ids.bare(board.create_row("projects", "Archivé", {"Shelved": True}))
    goal = ids.bare(board.create_row("goals", "Vendre", {"Projets": [shop], "Statut": "En cours"}))
    said = voice.Voice("fr")

    def blocked(title: str, answer: str = "", **more: Any) -> str:
        made = tickets.create(title, project=shop, status="blocked", kind="code", **more)
        asked = question.parse(answer)
        report = said.report(
            said.verdict("blocked", asked.done if asked else "rien"),
            *(said.question(asked) if asked else ["Les checks échouent encore."]),
        )
        tickets.comment(made.id, report, author=runner)
        return made.id

    runner = board.me()
    ask = "WHY: deux choix\nQUESTION: {}\nMODE: {}\n{}RESULT: blocked — x"
    options = "OPTION: Dokploy\nOPTION: Vercel\n"
    pull = "https://github.com/acme/shop/pull/7"
    review = tickets.create("Un bouton", project=shop, status="review", kind="code").id
    caveats = said.caveats(["aucune capture prise", "le tarif est à relire"])
    delivered = said.report(said.verdict("review", "PR #7"), "Ajoute un bouton.", pull, *caveats)
    tickets.comment(review, delivered, author=runner)
    kept = preview.folder(review)
    kept.mkdir(parents=True)
    for name in ("after-0.png", "before-0.png", "before-1.png"):
        (kept / name).write_bytes(PICTURE)
    (kept / "pages.txt").write_text("/accueil\n", encoding="utf-8")
    accepted = tickets.create("À valider", project=shop, status="review").id

    written = tickets.create("Rédigé", project=shop, status="review", kind="writing").id
    busy = tickets.create("En cours", project=shop, status="progress", kind="code").id
    with db.transaction() as connection:
        connection.execute(
            "INSERT INTO runs (ticket, title, started_at) VALUES (?, 'x', ?)", (busy, at(9))
        )

    def idea(title: str, kind: str = "ticket") -> dict[str, Any]:
        detail = {"where": "src", "done": ["Fait", "Testé"], "out": ["Le reste"]}
        about = {"title": title, "description": "Pour voir.\nVraiment."}
        return {**about, "kind": kind, "category": "ux", "score": 55, "detail": detail}

    ideas.record(shop, "haiku", 0.03, [idea("Mode sombre"), idea("Export CSV"), idea("Tutoriel")])
    ideas.record("", "haiku", 0.01, [idea("Un site", "project"), idea("Un journal")])
    ideas.written(shop, "Sans note")
    project_settings.set_ideas(shop, "Boutique", False)
    project_settings.set_ideas(away, "Archivé", True)
    return {
        "shop": shop,
        "away": away,
        "asked": blocked("Répondre", ask.format("Où ?", "choice", options)),
        "written": written,
        "options": blocked("Choisir", ask.format("Où ?", "choice", options)),
        "yes": blocked("Doublon", ask.format("Je ferme ce doublon ?", "yes-no", "")),
        "split": blocked(
            "Trop gros",
            "CATEGORY: split\n" + ask.format("On découpe ?", "choice", options),
            goal=goal,
        ),
        "conflict": blocked("Conflit", block="merge.conflict-decision", pull_request=pull),
        "crashed": blocked("Planté"),
        "given_up": blocked("Abandon"),
        "quiet": tickets.create("Mis de côté", status="blocked").id,
        "review": review,
        "accepted": accepted,
        "validated_by_lea": tickets.create("À valider aussi", project=shop, status="review").id,
        "ready": tickets.create("Prêt", status="ready").id,
        **mcp_keys(),
    }


def serve(code: str = "") -> None:
    """The console, until it is killed: its address on the first line."""
    from ponos.web import app, server, setup
    from ponos.web.api import Api

    # The demonstration ticket is written, and its session never started.
    setup.play = lambda ticket: None  # type: ignore[assignment]

    # A score takes a session: asked for, and never started.
    Api.ideas_later = lambda self, work: None  # type: ignore[method-assign]
    read = config.load()
    secret = server.token(read)
    entry = server.sign_in(read, secret)
    drawn = code if server.claimable(read, entry) else ""
    console = app.Console(("127.0.0.1", 0), Api(read), secret, entry, drawn)
    print(f"http://127.0.0.1:{console.server_address[1]}", flush=True)
    console.serve_forever()


COMMANDS = {"seed": seed, "cards": cards, "waiting": waiting, "serve": serve}

if __name__ == "__main__":
    said = COMMANDS[sys.argv[1]](*sys.argv[2:])  # type: ignore[operator]
    if sys.argv[1] != "serve":
        print(json.dumps(said))
