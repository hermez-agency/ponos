"""`web/mcp.py`: the MCP server, its keys, and the MCP tab."""

from __future__ import annotations

import contextlib
import io
import json
import threading
import time
from email.message import Message
from pathlib import Path
from types import ModuleType
from typing import TYPE_CHECKING, Any

from support import _board, _ideas_api, _time_passes, case

from ponos import config as C
from ponos import db, projectless, state, store, voice
from ponos import http as http_module
from ponos.__main__ import main as cli_main

if TYPE_CHECKING:
    from ponos.web import api as web_api
    from ponos.web import oauth as web_oauth

# -- the MCP server ----------------------------------------------------------


def _mcp_call(
    api: web_api.Api, grant: web_oauth.Grant, name: str, /, **arguments: Any
) -> dict[str, Any]:
    from ponos.web import mcp as web_mcp

    answer = web_mcp.handle(
        api,
        grant,
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
        },
    )
    result: dict[str, Any] = answer["result"]
    return result


@case
def an_mcp_client_lists_what_waits_creates_a_task_and_answers_a_question(state_home: Path) -> None:
    """The three gestures the connector exists for, on a board made of files.

    Nothing in what comes back names a page, a database or a property: a task,
    a project, a status. A task created goes through `create_ticket`, an answer
    is the comment the console's discussion writes, under the question — and
    every write is in the journal, with its client.
    """
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        project = board.create_row("projects", "Usine", {"Repository": "user/usine"})
        settings = C.BoardNames()
        blocked = board.create_row(
            "tickets", "Choisir l'hébergeur", {"statut": settings.state("blocked")}
        )
        board.update("tickets", blocked, {"Project": [project]})
        board.comment(blocked, f"{voice.MARKS['blocked']} Bloqué.\nQuestion : Dokploy ou Vercel ?")
        board.create_row("tickets", "Autre chose", {"statut": settings.state("ready")})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        projects = _mcp_call(api, grant, "list_projects")["structuredContent"]["projects"]
        assert [(item["name"], item["repository"]) for item in projects] == [
            ("Usine", "user/usine")
        ]

        waiting = _mcp_call(api, grant, "list_tasks", waiting_for_you=True)["structuredContent"]
        assert [task["title"] for task in waiting["tasks"]] == ["Choisir l'hébergeur"]
        task = waiting["tasks"][0]
        assert (
            task["project"] == "Usine" and task["status"] == "blocked" and task["waiting_for_you"]
        )
        assert "url" not in task, "a task is not a page of the board"

        detail = _mcp_call(api, grant, "get_task", task=task["short"])["structuredContent"]
        assert "Dokploy ou Vercel" in detail["question"]
        assert detail["conversation"][-1]["from"] == "ponos"
        assert {"mission", "result", "journal"} <= set(detail) and "description" not in detail

        created = _mcp_call(
            api,
            grant,
            "create_task",
            title="Brancher le domaine",
            description="Sur Dokploy.",
            project="usine",
            type="code",
            priority=80,
        )
        assert not created["isError"], created
        made = board.page(created["structuredContent"]["id"])
        assert made.title == "Brancher le domaine"
        assert store.read(made, "Project") == [project]
        assert store.read(made, "statut") == "draft", "a draft unless ready is asked for"
        assert "Sur Dokploy." in board.blocks_text(made.id)

        launched = _mcp_call(api, grant, "create_task", title="Lance-toi", status="ready")
        assert launched["isError"], "create_task writes a draft: launching is launch_task's"

        chained = _mcp_call(
            api,
            grant,
            "create_task",
            title="Enchaîner",
            model="opus",
            on="Quand elle passe à done, crée la tâche de déploiement.",
        )
        assert not chained["isError"], chained
        chained_page = board.page(chained["structuredContent"]["id"])
        assert store.read(chained_page, "Model") == "opus"
        assert (
            store.read(chained_page, "On")
            == "Quand elle passe à done, crée la tâche de déploiement."
        )

        # A task made through MCP cannot give itself Fable: only the console's
        # own creation (a person) does.
        grand = _mcp_call(api, grant, "create_task", title="Se faire Fable", model="fable")
        assert not grand["isError"], grand
        assert store.read(board.page(grand["structuredContent"]["id"]), "Model") == "opus"
        by_hand = api.create_ticket("À la main", model="fable", by_hand=True)
        assert store.read(board.page(by_hand["id"]), "Model") == "fable"
        quiet = api.create_ticket("Sans la main", model="fable")
        assert store.read(board.page(quiet["id"]), "Model") == "opus"

        # Scheduled for later, in the words a person types, and said back as a date.
        dated = _mcp_call(api, grant, "create_task", title="Plus tard", scheduled="+2d")
        assert not dated["isError"], dated
        moment = dated["structuredContent"]["scheduled"]
        assert moment and store.read(board.page(dated["structuredContent"]["id"]), "Scheduled") == (
            moment
        )
        past = _mcp_call(api, grant, "create_task", title="Trop tard", scheduled="2020-01-01")
        assert past["isError"] and "already passed" in past["content"][0]["text"]

        unknown = _mcp_call(api, grant, "create_task", title="X", project="Nulle part")
        assert unknown["isError"] and "Usine" in unknown["content"][0]["text"]

        refused = _mcp_call(
            api, grant, "answer_question", task=created["structuredContent"]["id"], answer="oui"
        )
        assert refused["isError"], "only a blocked task is answered"

        answered = _mcp_call(
            api, grant, "answer_question", task=task["id"], answer="Dokploy", ready=True
        )
        assert not answered["isError"], answered
        said = board.comments(blocked)[-1].text
        assert said.endswith("Dokploy") and said != "Dokploy", "relayed, as the console's answer is"
        assert api.outbox.marks()[task["id"]].column == "ready"

        journal_lines = web_mcp.calls()
        assert [line["tool"] for line in journal_lines] == [
            "answer_question",
            "answer_question",
            *["create_task"] * 7,
        ]
        assert journal_lines[0]["outcome"] == "ok" and journal_lines[0]["name"] == "claude.ai"
        assert journal_lines[1]["outcome"].startswith("refused")
        assert all(line["client"] == "c-1" and line["at"] for line in journal_lines)


@case
def an_mcp_client_launches_tasks_only_once_confirmed(state_home: Path) -> None:
    """launch_task in its two calls, as the console's « Launch » would move them.

    Without confirm, a preview and nothing on the board: what would start, at
    which model and for how much, and what is refused with its reason. With it,
    each kept task goes to ready the way the console moves a card — the history
    names the client, the ticket says it was launched from the assistant, and
    the journal has both calls. The setting off, even the preview is refused.
    """
    from ponos import estimates
    from ponos.web import accounts
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        project = board.create_row("projects", "Usine", {"Repository": "user/usine"})
        settings = C.BoardNames()
        draft = board.create_row("tickets", "Brancher le domaine", {"statut": "draft"})
        board.update("tickets", draft, {"Project": [project], "Model": "opus", "Type": "Code"})
        paused = board.create_row("tickets", "Reprendre", {"statut": settings.state("paused")})
        aside = board.create_row("tickets", "Mis de côté", {"statut": settings.state("blocked")})
        asking = board.create_row(
            "tickets",
            "Choisir l'hébergeur",
            {"statut": settings.state("blocked"), "Blocage": "merge.refused"},
        )
        running = board.create_row("tickets", "En cours", {"statut": settings.state("running")})
        closed = board.create_row("tickets", "Fini", {"statut": settings.state("done")})
        api = _ideas_api(board)
        grant = web_oauth.Grant(
            client="c-1", name="Claude Code", scopes=frozenset({"read", "write"})
        )
        every = [draft, paused, aside, asking, running, closed]

        listed = {tool["name"]: tool for tool in web_mcp.listed(grant)}
        assert "launch_task" in listed and "confirm" in listed["launch_task"]["description"]
        assert "launch_task" not in {
            tool["name"]
            for tool in web_mcp.listed(
                web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
            )
        }, "a read-only client is not shown it"

        # Five code tickets of the project that ran: enough for the window's estimate.
        ran = [
            estimates.Done(f"t{cost}", "Usine", "code", "", "opus", float(cost), 60.0)
            for cost in range(1, 6)
        ]
        known = estimates.tickets
        estimates.tickets = lambda runs=None: ran  # a double: the journal's tickets
        try:
            preview = _mcp_call(api, grant, "launch_task", tasks=[*every, "deadbeef"])
        finally:
            estimates.tickets = known
        assert not preview["isError"], preview
        said = preview["structuredContent"]
        assert said["preview"] and not said["launched"]
        assert [task["title"] for task in said["tasks"]] == [
            "Brancher le domaine",
            "Reprendre",
            "Mis de côté",
        ]
        first = said["tasks"][0]
        assert (first["project"], first["model"]) == ("Usine", "opus"), first
        guess = estimates.estimate("Usine", "code", "", "opus", ticket=draft, done=ran)
        assert guess and first["estimate_usd"] == guess["cost"] == 3.0, first
        assert said["tasks"][1]["estimate_usd"] is None, "no type, no estimate — and not a zero"
        assert said["cost"] == {
            "estimate_usd": 3.0,
            "estimate_high_usd": guess["cost_high"],
            "estimated": 1,
            "without_estimate": 2,
        }, "summed as the « Launch N tickets? » window sums it"
        reasons = {item["title"] or item["task"]: item["reason"] for item in said["refused"]}
        assert set(reasons) == {"Choisir l'hébergeur", "En cours", "Fini", "deadbeef"}, reasons
        assert "answer_question" in reasons["Choisir l'hébergeur"]
        assert "session" in reasons["En cours"] and "terminée" in reasons["Fini"]
        assert not api.outbox.marks(), "a preview moves nothing"
        assert not accounts.journal(draft)

        launched = _mcp_call(api, grant, "launch_task", tasks=[*every], confirm=True)
        assert not launched["isError"], launched
        assert launched["structuredContent"]["launched"]
        marks = api.outbox.marks()
        assert {key for key, mark in marks.items() if mark.column == "ready"} == {
            ticket.replace("-", "") for ticket in (draft, paused, aside)
        }, marks
        entry = accounts.journal(draft)[0]
        assert (entry["who"], entry["action"], entry["detail"]) == (
            "Claude Code",
            "launched",
            "assistant",
        )
        assert entry["at"]
        assert board.comments(draft)[-1].text.endswith("(Claude Code)")
        assert not accounts.journal(running), "a refused task is not touched"

        nothing = _mcp_call(api, grant, "launch_task", tasks=[running], confirm=True)
        assert nothing["isError"] and "session" in nothing["content"][0]["text"]

        api._config.web.assistant_launches = False
        off = _mcp_call(api, grant, "launch_task", tasks=[draft])
        assert off["isError"] and "désactivé" in off["content"][0]["text"]

        journal_lines = web_mcp.calls()
        assert [line["tool"] for line in journal_lines] == ["launch_task"] * 4
        assert journal_lines[0]["outcome"].startswith("refused")
        assert journal_lines[2]["outcome"] == "ok"
        assert '"confirm": true' in journal_lines[2]["arguments"]


# -- changing, moving, commenting on and deleting a task ----------------------


@case
def an_mcp_client_edits_a_task_after_the_fact_by_any_form_of_its_id(state_home: Path) -> None:
    """update_task: only the fields given change, an empty one clears, the rules are the console's.

    The task is found by its public id, its long id and its short id alike; a
    task in progress keeps its title, mission, type and project but not its
    score; a finished one no longer changes its date; a refusal writes nothing.
    """
    from ponos import tickets
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        project = board.create_row("projects", "Usine", {"Repository": "user/usine"})
        board.create_row("projects", "Atelier", {"Repository": "user/atelier"})
        settings = C.BoardNames()
        first = board.create_row("tickets", "Premier", {"statut": "draft", "Project": [project]})
        running = board.create_row("tickets", "En cours", {"statut": settings.state("running")})
        closed = board.create_row("tickets", "Fini", {"statut": settings.state("done")})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        public = tickets.get(first).public_id  # type: ignore[union-attr]
        assert public

        done = _mcp_call(
            api,
            grant,
            "update_task",
            task=public.lower(),
            title="Premier, corrigé",
            description="Une mission **réécrite**.",
            on="Quand elle passe à review, dis-le.",
            priority=80,
            model="fable",
            effort="max",
            type="code",
            subtype="bug",
            validation="forced",
            project="atelier",
        )
        assert not done["isError"], done
        assert set(done["structuredContent"]["changed"]) == {
            "title",
            "body",
            "on",
            "priority",
            "model",
            "effort",
            "validation",
            "project",
            "kind",
            "subtype",
        }
        page = board.page(first)
        assert page.title == "Premier, corrigé"
        assert store.read(page, "On") == "Quand elle passe à review, dis-le."
        assert store.read(page, "Model") == "opus", "a client never gives Fable"
        assert store.read(page, "Effort") == "xhigh", "nor the maximum effort"
        assert store.read(page, "Type") == "Code" and store.read(page, "Project") != [project]
        record = tickets.get(first)
        assert record is not None
        assert (record.mission, record.priority, record.validation, record.subtype) == (
            "Une mission **réécrite**.",
            80,
            "forced",
            "Bug",
        )
        assert record.status == "draft", "no status moved"

        # Absent stays, empty clears.
        cleared = _mcp_call(api, grant, "update_task", task=first, on="", project="")
        assert not cleared["isError"], cleared
        page = board.page(first)
        assert not store.read(page, "On") and store.read(page, "Project") == [projectless.ID]
        assert board.page(first).title == "Premier, corrigé"
        assert tickets.get(first).priority == 80  # type: ignore[union-attr]

        # By the long and by the short id as well.
        assert not _mcp_call(api, grant, "update_task", task=first.replace("-", ""), priority=10)[
            "isError"
        ]
        assert not _mcp_call(
            api, grant, "update_task", task=first.replace("-", "")[-8:], priority=20
        )["isError"]

        # Refused, in words, and nothing written: bad values, nothing to change.
        for bad in (
            {"title": "  "},
            {"type": "poem"},
            {"scheduled": "2001-01-01 09:00"},
            {"project": "Inconnu"},
            {},
        ):
            refused = _mcp_call(api, grant, "update_task", task=first, **bad)
            assert refused["isError"], bad
        assert board.page(first).title == "Premier, corrigé"

        # A task in progress: the session was given its mission, not its score.
        held = _mcp_call(api, grant, "update_task", task=running, title="Autre", priority=70)
        assert held["isError"] and "in progress" in held["content"][0]["text"]
        assert board.page(running).title == "En cours" and tickets.get(running).priority == 50  # type: ignore[union-attr]
        assert not _mcp_call(api, grant, "update_task", task=running, priority=70)["isError"]
        assert tickets.get(running).priority == 70  # type: ignore[union-attr]

        # A finished task no longer takes a date.
        late = _mcp_call(api, grant, "update_task", task=closed, scheduled="+2d")
        assert late["isError"]

        # The tool belongs to the write scope, and the journal has the refusals.
        reader = web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
        denied = _mcp_call(api, reader, "update_task", task=first, priority=1)
        assert denied["isError"] and "lecture" in denied["content"][0]["text"]
        assert tickets.get(first).priority == 20  # type: ignore[union-attr]
        assert any(line["tool"] == "update_task" for line in web_mcp.calls())


@case
def an_on_prompt_added_after_the_fact_runs_at_the_next_change_of_status(state_home: Path) -> None:
    """update_task with an « On » starts watching from the status the ticket has then.

    Without it the daemon would meet the ticket for the first time at its new
    status — a starting point, never a change — and the first move would be lost.
    """
    from ponos import transitions
    from ponos.web import oauth as web_oauth

    with _board() as board:
        ticket = board.create_row("tickets", "Premier", {"statut": "draft"})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        assert not _mcp_call(api, grant, "update_task", task=ticket, on="Si review, avertis.")[
            "isError"
        ]
        bare = ticket.replace("-", "")
        # The board moves before the daemon ever looked at the ticket.
        found, old = transitions.observe(bare, "review", title="Premier", depth_limit=3)
        assert found and old == "draft", "the first change is a change"
        assert [(row["old"], row["new"]) for row in transitions.pending(10)] == [
            ("draft", "review")
        ]

        # A ticket already watched keeps the starting point it had.
        again = board.create_row("tickets", "Second", {"statut": "draft"})
        transitions.observe(again.replace("-", ""), "draft", title="Second", depth_limit=3)
        board.update("tickets", again, {"statut": "ready"})
        assert not _mcp_call(api, grant, "update_task", task=again, on="Autre.")["isError"]
        found, old = transitions.observe(
            again.replace("-", ""), "ready", title="Second", depth_limit=3
        )
        assert found and old == "draft", "a pending change is not swallowed by a new prompt"


@case
def an_mcp_client_moves_comments_and_deletes_a_task_with_the_consoles_rules(
    state_home: Path,
) -> None:
    """move_task, comment_task and delete_task on a board in `ponos.db`."""
    from ponos import tickets
    from ponos.web import oauth as web_oauth

    with _board() as board:
        settings = C.BoardNames()
        draft = board.create_row("tickets", "Brouillon", {"statut": "draft"})
        running = board.create_row("tickets", "En cours", {"statut": settings.state("running")})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        public = tickets.get(draft).public_id  # type: ignore[union-attr]

        # move_task: by public id, refused toward a launch, guarded by `from`.
        moved = _mcp_call(api, grant, "move_task", task=public, status="paused")
        assert not moved["isError"], moved
        assert moved["structuredContent"]["from"] == "draft"
        assert {mark.column for mark in api.outbox.marks().values()} == {"paused"}
        for status in ("ready", "running", "done"):
            assert _mcp_call(api, grant, "move_task", task=draft, status=status)["isError"]
        raced = _mcp_call(
            api, grant, "move_task", task=draft, status="cancelled", **{"from": "review"}
        )
        assert raced["isError"] and "rien n'a bougé" in raced["content"][0]["text"]
        guarded = _mcp_call(
            api, grant, "move_task", task=draft, status="cancelled", **{"from": "paused"}
        )
        assert not guarded["isError"], guarded

        # comment_task: the comment is on the ticket, secrets masked.
        said = _mcp_call(api, grant, "comment_task", task=public, text="Un mot.")
        assert not said["isError"], said
        assert any("Un mot." in remark.text for remark in board.comments(draft))
        assert _mcp_call(api, grant, "comment_task", task=draft, text="  ")["isError"]

        # delete_task: a preview writes nothing, a running task is refused, confirm deletes.
        preview = _mcp_call(api, grant, "delete_task", task=public)
        assert not preview["isError"], preview
        assert preview["structuredContent"]["deleted"] is False
        assert preview["structuredContent"]["task"]["title"] == "Brouillon"
        assert tickets.get(draft) is not None and board.comments(draft)
        refused = _mcp_call(api, grant, "delete_task", task=running, confirm=True)
        assert refused["isError"] and tickets.get(running) is not None
        gone = _mcp_call(api, grant, "delete_task", task=public, confirm=True)
        assert not gone["isError"], gone
        assert gone["structuredContent"]["deleted"] is True
        assert tickets.get(draft) is None
        missing = _mcp_call(api, grant, "delete_task", task=public, confirm=True)
        assert missing["isError"]

        # A client that reads only may do none of the four.
        reader = web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
        for name, arguments in (
            ("update_task", {"priority": 1}),
            ("move_task", {"status": "paused"}),
            ("comment_task", {"text": "x"}),
            ("delete_task", {"confirm": True}),
        ):
            answer = _mcp_call(api, reader, name, task=running, **arguments)
            assert answer["isError"] and tickets.get(running) is not None, name
        assert tickets.get(running).priority == 50  # type: ignore[union-attr]


# -- the goals ----------------------------------------------------------------


def _git_repo(folder: Path, origin: str = "") -> Path:
    import subprocess

    subprocess.run(["git", "init", "-q", str(folder)], check=True)
    if origin:
        subprocess.run(["git", "-C", str(folder), "remote", "add", "origin", origin], check=True)
    return folder


@case
def an_mcp_client_creates_a_project_from_a_folder_a_repository_or_nothing(state_home: Path) -> None:
    """The console's circuit: a folder names its repository, a repository is cloned, neither is a
    document — and every refusal leaves nothing behind, clone included."""
    import shutil
    import tempfile

    from ponos import git, projects
    from ponos.web import oauth as web_oauth

    with _board() as board, tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        api = _ideas_api(board)
        api.runner.resolver = projects.Resolver(root)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        def call(tool: str, /, **arguments: Any) -> dict[str, Any]:
            return _mcp_call(api, grant, tool, **arguments)

        # A folder already on the disk: its repository is read in its origin.
        poc = _git_repo(
            root / "cqrs-boundaries-poc", "git@github.com:SalvadorCardona/cqrs-boundaries-poc.git"
        )
        made = call("create_project", name="cqrs poc", path=str(poc), icon="🧪")
        assert not made["isError"], made
        shown = made["structuredContent"]
        assert shown["kind"] == "code" and shown["path"] == str(poc)
        assert shown["repository"] == "https://github.com/SalvadorCardona/cqrs-boundaries-poc"
        listed = call("list_projects")["structuredContent"]["projects"]
        assert [(one["name"], one["icon"]) for one in listed] == [("cqrs poc", "🧪")]
        assert api.create_ticket("Un ticket", project=shown["id"])["id"]

        # A document project: neither a path nor a repository.
        doc = call(
            "create_project", name="Notes", description="Des notes.", brief="# Voix\n\nCourt."
        )
        assert doc["structuredContent"]["kind"] == "document", doc
        assert board.blocks_text(doc["structuredContent"]["id"]) == "# Voix\n\nCourt."

        # A GitHub repository: cloned under the root, with a fake `git clone`.
        cloned: list[str] = []

        def fake_clone(repository: str, into: Path, accounts: object = None) -> None:
            cloned.append(repository)
            _git_repo(into, f"https://github.com/{repository}.git")

        real = git.clone
        git.clone = fake_clone
        try:
            fresh = call("create_project", name="Jeu", repository="owner/jeu")
            assert not fresh["isError"], fresh
            assert cloned == ["owner/jeu"]
            assert fresh["structuredContent"]["path"] == str(root / "jeu")
            assert fresh["structuredContent"]["repository"] == "https://github.com/owner/jeu"
            assert (root / "jeu" / ".git").is_dir()

            # A clone already on the disk is used, not made again.
            again = call(
                "create_project", name="Jeu bis", repository="https://github.com/owner/jeu"
            )
            assert not again["isError"] and cloned == ["owner/jeu"], again

            # A folder of that name with another origin: refused, and left alone.
            _git_repo(root / "autre", "https://github.com/someone/else.git")
            clash = call("create_project", name="Autre", repository="owner/autre")
            assert clash["isError"] and "someone/else" in clash["content"][0]["text"]
            assert cloned == ["owner/jeu"]

            # A clone that fails: refused, no folder, no page.
            def failing(repository: str, into: Path, accounts: object = None) -> None:
                into.mkdir(parents=True)
                (into / "half").write_text("x")
                raise git.GitError(f"{repository} could not be cloned into {into} — not found")

            git.clone = failing
            before = len(call("list_projects")["structuredContent"]["projects"])
            lost = call("create_project", name="Perdu", repository="owner/perdu")
            assert lost["isError"] and "not found" in lost["content"][0]["text"]
            assert not (root / "perdu").exists()
            assert len(call("list_projects")["structuredContent"]["projects"]) == before

            # A name taken after the clone would be a clone to take back: it is checked first.
            git.clone = fake_clone
            taken = call("create_project", name="CQRS POC", repository="owner/prise")
            assert taken["isError"] and not (root / "prise").exists()
        finally:
            git.clone = real

        plain = root / "plain"
        plain.mkdir()
        for bad in (
            {"name": "  "},
            {"name": "Notes"},
            {"name": "X", "path": str(root / "nowhere")},
            {"name": "X", "path": str(plain)},
            {"name": "X", "path": "relatif/dossier"},
            {"name": "X", "repository": "gitlab.com/a/b"},
            {"name": "X", "path": str(poc), "repository": "a/b"},
            {"name": "X", "site": "exemple.com"},
            {"name": "X", "icon": "pas un emoji"},
        ):
            assert call("create_project", **bad)["isError"], bad
        names = [one["name"] for one in call("list_projects")["structuredContent"]["projects"]]
        assert sorted(names) == ["Jeu", "Jeu bis", "Notes", "cqrs poc"]
        shutil.rmtree(root / "plain")

    from ponos.web import mcp as web_mcp

    offered = {tool["name"] for tool in web_mcp.TOOLS}
    assert not offered & {"delete_project", "remove_project"}


@case
def an_mcp_client_updates_only_the_fields_of_a_project_it_gives(state_home: Path) -> None:
    import tempfile

    from ponos import projects
    from ponos.web import oauth as web_oauth

    with _board() as board, tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        board.create_row("projects", "Autre", {})
        api = _ideas_api(board)
        api.runner.resolver = projects.Resolver(root)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        def call(tool: str, /, **arguments: Any) -> dict[str, Any]:
            return _mcp_call(api, grant, tool, **arguments)

        made = call("create_project", name="Notes", description="Avant.")["structuredContent"]

        changed = call("update_project", project="notes", description="Après.", icon="📝")
        assert not changed["isError"], changed
        row = next(one for one in api.all_projects()["projects"] if one["id"] == made["id"])
        assert (
            row["description"] == "Après." and row["name"] == "Notes" and row["kind"] == "document"
        )
        assert call("list_projects")["structuredContent"]["projects"][1]["icon"] == "📝"

        # Giving a folder makes it a code project, its repository read from its origin.
        repo = _git_repo(root / "notes", "https://github.com/owner/notes.git")
        coded = call("update_project", project=made["id"], path=str(repo), name="Notes 2")
        assert not coded["isError"], coded
        assert coded["structuredContent"]["kind"] == "code"
        assert coded["structuredContent"]["name"] == "Notes 2"
        assert coded["structuredContent"]["repository"] == "https://github.com/owner/notes"

        for bad in (
            {"project": made["id"]},
            {"project": "inconnu", "description": "x"},
            {"project": made["id"], "name": "autre"},
            {"project": made["id"], "name": " "},
            {"project": made["id"], "path": str(root / "nowhere")},
            {"project": made["id"], "path": ""},
            {"project": made["id"], "repository": "gitlab.com/a/b"},
            {"project": made["id"], "site": "exemple.com"},
        ):
            assert call("update_project", **bad)["isError"], bad
        # Its own name is not "taken".
        assert not call("update_project", project=made["id"], name="notes 2")["isError"]


@case
def an_mcp_client_creates_and_updates_goals_but_cannot_delete_them(state_home: Path) -> None:
    """The console's own circuit: same validations, partial updates, and no deletion tool."""
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        board.create_row("projects", "Usine", {"Repository": "user/usine"})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        made = _mcp_call(
            api,
            grant,
            "create_goal",
            name="Lancer la v2",
            description="Sortir la v2.",
            criterion="Dix clients",
            due="2027-03-01",
            priority=80,
            projects=["usine"],
        )
        assert not made["isError"], made
        goal_id = made["structuredContent"]["id"]
        listed = _mcp_call(api, grant, "list_goals")["structuredContent"]["goals"]
        (one,) = listed
        assert one["id"] == goal_id and one["name"] == "Lancer la v2"
        assert (one["description"], one["criterion"], one["due"]) == (
            "Sortir la v2.",
            "Dix clients",
            "2027-03-01",
        )
        assert one["priority"] == 80 and one["projects"] == ["Usine"] and one["active"]

        # Only the fields given change.
        changed = _mcp_call(api, grant, "update_goal", goal="lancer la v2", priority=20)
        assert not changed["isError"], changed
        (one,) = _mcp_call(api, grant, "list_goals")["structuredContent"]["goals"]
        assert one["priority"] == 20 and one["criterion"] == "Dix clients"
        assert one["projects"] == ["Usine"] and one["due"] == "2027-03-01"

        off = _mcp_call(api, grant, "update_goal", goal=goal_id, active=False)
        assert not off["isError"], off
        (one,) = _mcp_call(api, grant, "list_goals")["structuredContent"]["goals"]
        assert one["active"] is False

        for bad in (
            {"name": "  "},
            {"name": "X", "priority": 101},
            {"name": "X", "priority": -1},
            {"name": "X", "projects": ["Inconnu"]},
            {"name": "X", "due": "demain"},
            {"name": "X", "due": "2027-13-45"},
        ):
            assert _mcp_call(api, grant, "create_goal", **bad)["isError"], bad
        assert len(_mcp_call(api, grant, "list_goals")["structuredContent"]["goals"]) == 1
        for bad in (
            {"goal": goal_id},
            {"goal": "f" * 32, "priority": 5},
            {"goal": goal_id, "name": ""},
            {"goal": goal_id, "priority": 500},
            {"goal": goal_id, "projects": ["Inconnu"]},
            {"goal": goal_id, "due": "bientôt"},
        ):
            assert _mcp_call(api, grant, "update_goal", **bad)["isError"], bad

    names = {tool["name"] for tool in web_mcp.TOOLS}
    assert not names & {"delete_goal", "remove_goal", "trash_goal"}


@case
def an_mcp_client_lists_the_goals_and_creates_a_task_for_one(state_home: Path) -> None:
    """A goal named as a person names it, in any case — and a task that serves it.

    How far a goal has gone is the console's count: done, out of every task but
    those given up. A goal nobody has is refused with the ones there are.
    """
    from ponos.web import oauth as web_oauth

    with _board() as board:
        project = board.create_row("projects", "Usine", {"Repository": "user/usine"})
        launch = board.create_row(
            "goals",
            "Lancer la v1",
            {"Statut": "actif", "Échéance": "2026-12-31", "Projets": [project]},
        )
        board.create_row("goals", "Ranger", {"Statut": "atteint"})
        settings = C.BoardNames()
        for title, column in (("Fait", "done"), ("En cours", "running"), ("Laissé", "cancelled")):
            ticket = board.create_row("tickets", title, {"statut": settings.state(column)})
            board.update("tickets", ticket, {"Objectif": [launch]})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        listed = _mcp_call(api, grant, "list_goals")["structuredContent"]
        goals = {goal["name"]: goal for goal in listed["goals"]}
        assert set(goals) == {"Lancer la v1", "Ranger"}, listed
        goal = goals["Lancer la v1"]
        assert goal["active"] and goal["status"] == "actif" and goal["due"] == "2026-12-31"
        assert goal["projects"] == ["Usine"]
        assert (goal["progress"]["done"], goal["progress"]["total"]) == (1, 2), goal
        assert not goals["Ranger"]["active"] and goals["Ranger"]["progress"]["total"] == 0

        tasks = _mcp_call(api, grant, "list_tasks")["structuredContent"]["tasks"]
        assert {task["title"]: task["goal"] for task in tasks}["Fait"] == "Lancer la v1"

        created = _mcp_call(
            api, grant, "create_task", title="Brancher le domaine", goal="lancer LA V1"
        )
        assert not created["isError"], created
        made = created["structuredContent"]
        assert made["goal"] == "Lancer la v1"
        assert store.read(board.page(made["id"]), "Objectif") == [goal["id"]]
        api._goals_at = 0.0  # the index the cards are named from, read again
        detail = _mcp_call(api, grant, "get_task", task=made["id"])["structuredContent"]
        assert detail["goal"] == "Lancer la v1", detail

        unknown = _mcp_call(api, grant, "create_task", title="X", goal="Conquérir le monde")
        assert unknown["isError"], unknown
        said = unknown["content"][0]["text"]
        assert "Conquérir le monde" in said and "Lancer la v1" in said
        assert "X" not in [task.title for task in board.query("tickets")], "nothing created"


@case
def an_mcp_client_ties_tasks_to_a_goal_and_unties_one(state_home: Path) -> None:
    """Several tasks to a goal, one released: before and after said, an unknown name refuses all."""
    from ponos.web import oauth as web_oauth

    with _board() as board:
        launch = board.create_row("goals", "Lancer la v1", {"Statut": "actif"})
        board.create_row("goals", "Ranger", {"Statut": "actif"})
        tickets = [board.create_row("tickets", name, {}) for name in ("Un", "Deux", "Trois")]
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))

        tied = _mcp_call(api, grant, "set_task_goal", tasks=tickets[:2], goal="lancer la v1")
        assert not tied["isError"], tied
        rows = tied["structuredContent"]["tasks"]
        assert [(row["title"], row["before"], row["after"]) for row in rows] == [
            ("Un", "", "Lancer la v1"),
            ("Deux", "", "Lancer la v1"),
        ], rows
        for ticket in tickets[:2]:
            assert store.read(board.page(ticket), "Objectif") == [launch]
        assert store.read(board.page(tickets[2]), "Objectif") == []
        goals = {
            g["name"]: g for g in _mcp_call(api, grant, "list_goals")["structuredContent"]["goals"]
        }
        assert goals["Lancer la v1"]["progress"]["total"] == 2, goals

        # Short id, moved to another goal (by id), with the goal it leaves said.
        api._goals_at = 0.0
        other = goals["Ranger"]["id"]
        moved = _mcp_call(api, grant, "set_task_goal", tasks=[tickets[0][:8]], goal=other)
        assert not moved["isError"], moved
        (row,) = moved["structuredContent"]["tasks"]
        assert (row["before"], row["after"]) == ("Lancer la v1", "Ranger"), row

        # Released: an empty goal.
        api._goals_at = 0.0
        freed = _mcp_call(api, grant, "set_task_goal", tasks=[tickets[1]], goal="")
        assert not freed["isError"], freed
        (row,) = freed["structuredContent"]["tasks"]
        assert (row["before"], row["after"]) == ("Lancer la v1", ""), row
        assert store.read(board.page(tickets[1]), "Objectif") == []

        # Unknown goal, unknown task, no task: refused, and nothing written.
        for bad in (
            {"tasks": [tickets[2]], "goal": "Conquérir le monde"},
            {"tasks": [tickets[2], "f" * 32], "goal": "Ranger"},
            {"tasks": [], "goal": "Ranger"},
            {"tasks": [tickets[2]]},
        ):
            assert _mcp_call(api, grant, "set_task_goal", **bad)["isError"], bad
        assert store.read(board.page(tickets[2]), "Objectif") == []


# -- deciding on a card that waits on you -------------------------------------


@case
def an_mcp_client_lists_the_solutions_of_a_blocked_task_and_applies_one(state_home: Path) -> None:
    from ponos.web import oauth as web_oauth

    settings = C.BoardNames()
    with _board() as board:
        blocked = board.create_row(
            "tickets", "Install Tailscale", {"statut": settings.state("blocked")}
        )
        board.comment(
            blocked,
            f"{voice.MARKS['blocked']} Bloqué\nAction manuelle requise : il faut l'installer à la main\nC'est fait ?",
        )
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        listed = _mcp_call(api, grant, "list_solutions", task=blocked)["structuredContent"]
        assert listed["category"] == "manual" and listed["declared"]
        assert listed["reason"] == "il faut l'installer à la main"
        assert listed["solutions"][0]["key"] == "answer"
        applied = _mcp_call(api, grant, "apply_solution", task=blocked, solution="done-retry")
        assert not applied["isError"], applied
        assert board.comments(blocked)[-1].text.startswith(
            ("Répondu depuis MCP.", "Answered from MCP.")
        )
        assert api.outbox.marks()[blocked].column == "ready"
        wrong = _mcp_call(api, grant, "apply_solution", task=blocked, solution="validate")
        assert wrong["isError"]


@case
def an_mcp_client_sorts_ideas_without_deleting_any(state_home: Path) -> None:
    from ponos.web import oauth as web_oauth

    with _board() as board:
        project = board.create_row("projects", "Usine", {})
        api = _ideas_api(board)
        grant = web_oauth.Grant(
            client="c-1", name="Claude Code", scopes=frozenset({"read", "write"})
        )
        idea = _mcp_call(api, grant, "create_idea", title="Un mode sombre", project="Usine")[
            "structuredContent"
        ]
        assert idea["status"] == "proposed" and idea["kind"] == "ticket"
        assert _mcp_call(
            api, grant, "create_idea", title="Un club", project="Usine", kind="project"
        )["isError"]
        sorted_one = _mcp_call(
            api,
            grant,
            "create_idea",
            title="Un audit des jetons",
            project="Usine",
            category="security",
        )["structuredContent"]
        assert sorted_one["category"] == "security" and idea["category"] == ""
        assert _mcp_call(
            api, grant, "create_idea", title="Un tag", project="Usine", category="marketing"
        )["isError"]
        listed = _mcp_call(api, grant, "list_ideas", project="Usine")["structuredContent"]["ideas"]
        assert [item["title"] for item in listed] == ["Un mode sombre", "Un audit des jetons"]
        assert _mcp_call(api, grant, "list_ideas")["structuredContent"]["ideas"] == [], (
            "the workspace's are apart"
        )

        thrown = _mcp_call(api, grant, "set_idea_state", idea=idea["id"], state="discard")[
            "structuredContent"
        ]
        assert thrown["status"] == "discarded"
        back = _mcp_call(api, grant, "set_idea_state", idea=idea["id"], state="new")[
            "structuredContent"
        ]
        assert back["status"] == "proposed"
        kept = _mcp_call(api, grant, "set_idea_state", idea=idea["id"], state="keep")[
            "structuredContent"
        ]
        assert kept["status"] == "kept" and not kept["task"], "keeping writes nothing on the board"
        made = _mcp_call(api, grant, "set_idea_state", idea=idea["id"], state="ticket")[
            "structuredContent"
        ]
        assert made["status"] == "ticket" and made["task"]
        ticket = board.page(made["task"])
        assert ticket.title == "Un mode sombre" and store.read(ticket, "Project") == [project]


@case
def a_read_only_mcp_client_sees_and_can_call_no_tool_that_writes(state_home: Path) -> None:
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        api = _ideas_api(board)
        reader = web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
        listed = web_mcp.handle(api, reader, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        names = {tool["name"] for tool in listed["result"]["tools"]}
        assert names == {
            "whoami",
            "list_projects",
            "list_tasks",
            "get_task",
            "runner_status",
            "list_ideas",
            "list_goals",
            "list_schedules",
            "list_solutions",
            "list_memories",
            "list_library",
            "get_library_file",
            "list_skills",
        }
        assert all(tool["annotations"]["readOnlyHint"] for tool in listed["result"]["tools"])
        me = _mcp_call(api, reader, "whoami")["structuredContent"]
        assert me["client"] == "lecteur" and me["access"] == "lecture seule", me
        refused = _mcp_call(api, reader, "create_task", title="Rien")
        assert refused["isError"] and "lecture" in refused["content"][0]["text"]
        assert api.board()["tickets"] == [], "nothing was written"
        assert web_mcp.calls()[0]["outcome"].startswith("refused"), (
            "a refused write is journalled too"
        )
        state.record({"id": "x", "status": "done", "project": "Usine", "cost_usd": 1.25})
        state.record({"id": "y", "status": "done", "cost_usd": 0.5})
        # Today's figure is what the sessions were written down as costing as
        # they ended, the history's is the tickets': a run writes both.
        state.spend(1.25, "x")
        state.spend(0.5, "y")
        status = _mcp_call(api, reader, "runner_status", days=7)["structuredContent"]
        assert status["spend"]["period_usd"] == 1.75 and status["spend"]["today_usd"] == 1.75
        assert [item["project"] for item in status["spend"]["by_project"]] == [
            "Usine",
            "(sans projet)",
        ]
        assert status["daemon"] == "stopped" and status["sessions"] == []


@case
def an_mcp_client_proposes_a_memory_that_waits_to_be_accepted(state_home: Path) -> None:
    from ponos import memory
    from ponos.web import oauth as web_oauth

    with _board() as board:
        board.create_row("projects", "Usine", {})
        api = _ideas_api(board)
        grant = web_oauth.Grant(
            client="c-1", name="Claude Code", scopes=frozenset({"read", "write"})
        )
        made = _mcp_call(api, grant, "propose_memory", text="Le client lit le français.")
        assert not made["isError"] and made["structuredContent"]["status"] == "proposed", made
        again = _mcp_call(api, grant, "propose_memory", text="le client lit le français")
        assert again["isError"], "a known fact is not proposed twice"
        assert memory.for_prompt() == [], "a proposal is read by no session"
        listed = _mcp_call(api, grant, "list_memories")["structuredContent"]["memories"]
        assert [(item["text"], item["status"]) for item in listed] == [
            ("Le client lit le français.", "proposed")
        ]
        memory.accept(made["structuredContent"]["id"])
        assert memory.for_prompt() == ["[preference] Le client lit le français."]


@case
def an_mcp_client_lists_the_library_and_reads_a_files_metadata_not_its_content(
    state_home: Path,
) -> None:
    from ponos import library
    from ponos.web import oauth as web_oauth

    with _board() as board:
        usine = board.create_row("projects", "Usine", {})
        board.create_row("projects", "Atelier", {})
        api = _ideas_api(board)
        reader = web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
        data = b"%PDF-1.4 charte"
        kept = library.save(
            "charte.pdf",
            io.BytesIO(data),
            len(data),
            1 << 20,
            description="La charte",
            tag_list="marque",
            project_list=[usine],
        )
        listed = _mcp_call(api, reader, "list_library")["structuredContent"]["files"]
        assert [(item["name"], item["scope"]) for item in listed] == [("charte.pdf", ["Usine"])]
        assert listed[0]["path"] == str(library.path_of(kept))
        assert _mcp_call(api, reader, "list_library", project="Usine")["structuredContent"]["files"]
        assert not _mcp_call(api, reader, "list_library", project="Atelier")["structuredContent"][
            "files"
        ], "a file for one project is not listed for another"
        one = _mcp_call(api, reader, "get_library_file", id=kept["id"])
        assert not one["isError"] and one["structuredContent"]["description"] == "La charte"
        assert "PDF-1.4" not in json.dumps(one), "the content is never sent"
        assert _mcp_call(api, reader, "get_library_file", id=999)["isError"]


@case
def an_mcp_client_writes_schedules_that_are_born_off_and_cannot_turn_them_on(
    state_home: Path,
) -> None:
    """The console's own circuit, minus the switch: no tool activates, launches or deletes."""
    from ponos import state
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        board.create_row("projects", "Leadz Ninja", {"Repository": "user/leadz"})
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        assert _mcp_call(api, grant, "list_schedules")["structuredContent"] == {"schedules": []}

        made = _mcp_call(
            api,
            grant,
            "create_schedule",
            name="Article de blog",
            cadence="Weekly",
            day="Wednesday",
            at="09:00",
            project="leadz ninja",
            type="code",
            model="opus",
            priority=70,
            description="Écris l'article.",
        )
        assert not made["isError"], made
        created = made["structuredContent"]
        assert created["active"] is False and created["first_occurrence_once_active"]

        listed = _mcp_call(api, grant, "list_schedules")["structuredContent"]["schedules"]
        (one,) = listed
        assert one["id"] == created["id"] and one["project"] == "Leadz Ninja"
        assert (one["cadence"], one["day"], one["at"]) == ("Weekly", "Wednesday", "09:00")
        assert (one["type"], one["model"], one["priority"]) == ("code", "opus", 70)
        assert one["active"] is False and one["to_review"] is True
        assert one["description"] == "Écris l'article." and one["tickets_born"] == "ready"

        # Asked to be active: no such argument, so refused, and nothing is turned on.
        refused = _mcp_call(api, grant, "create_schedule", name="X", cadence="Daily", active=True)
        assert refused["isError"] and "active" in refused["content"][0]["text"]
        for bad in (
            {"name": "X", "cadence": "Fortnightly"},
            {"name": "X", "cadence": "Daily", "project": "Nulle part"},
            {"name": "X", "cadence": "Daily", "type": "poem"},
            {"name": "X", "cadence": "Daily", "priority": 101},
            {"name": " ", "cadence": "Daily"},
            {"cadence": "Daily"},
        ):
            assert _mcp_call(api, grant, "create_schedule", **bad)["isError"], bad
        assert len(_mcp_call(api, grant, "list_schedules")["structuredContent"]["schedules"]) == 1

        changed = _mcp_call(
            api, grant, "update_schedule", schedule=created["id"], at="07:30", name="Blog"
        )
        assert not changed["isError"], changed
        assert changed["structuredContent"]["at"] == "07:30"
        assert changed["structuredContent"]["name"] == "Blog"
        assert changed["structuredContent"]["active"] is False
        for bad in (
            {"schedule": created["id"], "active": True},
            {"schedule": created["id"]},
            {"schedule": "f" * 32, "at": "08:00"},
            {"schedule": created["id"], "cadence": "Never"},
        ):
            assert _mcp_call(api, grant, "update_schedule", **bad)["isError"], bad

        # A person turns it on from the console: it is no longer "to review".
        api.save_schedule(created["id"], {"active": True})
        assert created["id"] not in state.schedules_to_review()
        assert api.schedules()["schedules"][0]["review"] is False

    names = {tool["name"] for tool in web_mcp.TOOLS}
    assert not names & {"activate_schedule", "launch_schedule", "delete_schedule"}


@case
def no_mcp_tool_runs_a_command_and_the_only_one_that_deletes_asks_to_be_confirmed() -> None:
    """The whole list, written down: a tool added is a decision, not a drift.

    One tool launches tasks, `launch_task`, and one deletes one, `delete_task`:
    both only in a second call that says `confirm`.
    """
    from ponos.web import mcp as web_mcp

    names = [tool["name"] for tool in web_mcp.TOOLS]
    assert set(names) == set(web_mcp.HANDLERS)
    assert names == [
        "whoami",
        "list_projects",
        "list_tasks",
        "get_task",
        "runner_status",
        "pause_runner",
        "resume_runner",
        "list_ideas",
        "list_goals",
        "create_project",
        "update_project",
        "create_goal",
        "update_goal",
        "set_task_goal",
        "create_task",
        "update_task",
        "move_task",
        "comment_task",
        "delete_task",
        "list_schedules",
        "create_schedule",
        "update_schedule",
        "launch_task",
        "answer_question",
        "list_solutions",
        "apply_solution",
        "create_idea",
        "list_memories",
        "propose_memory",
        "list_library",
        "get_library_file",
        "list_skills",
        "set_idea_state",
    ]
    writes = [tool["name"] for tool in web_mcp.TOOLS if tool["scope"] == "write"]
    assert writes == [
        "pause_runner",
        "resume_runner",
        "create_project",
        "update_project",
        "create_goal",
        "update_goal",
        "set_task_goal",
        "create_task",
        "update_task",
        "move_task",
        "comment_task",
        "delete_task",
        "create_schedule",
        "update_schedule",
        "launch_task",
        "answer_question",
        "apply_solution",
        "create_idea",
        "propose_memory",
        "set_idea_state",
    ]
    created = next(tool for tool in web_mcp.TOOLS if tool["name"] == "create_task")
    assert "status" not in created["inputSchema"]["properties"], (
        "a task created by a client is a draft: launching it is launch_task's"
    )
    launch = next(tool for tool in web_mcp.TOOLS if tool["name"] == "launch_task")
    assert launch["inputSchema"].get("required") == ["tasks"], "confirm is never assumed"
    deleting = next(tool for tool in web_mcp.TOOLS if tool["name"] == "delete_task")
    assert deleting["inputSchema"].get("required") == ["task"], "confirm is never assumed"
    moving = next(tool for tool in web_mcp.TOOLS if tool["name"] == "move_task")
    assert not {"ready", "running", "validated", "done"} & set(
        moving["inputSchema"]["properties"]["status"]["enum"]
    ), "a move that starts a session or merges is launch_task's and apply_solution's"
    for tool in web_mcp.TOOLS:
        assert len(tool["description"]) > 80, f"{tool['name']}: a description Claude can choose by"
        assert tool["title"] and len(tool["title"]) < 40, (
            f"{tool['name']}: a title a person reads in a list"
        )
    titles = [tool["title"] for tool in web_mcp.TOOLS]
    assert len(set(titles)) == len(titles), "two tools Claude would show under one name"


@case
def the_mcp_connector_says_its_name_and_who_holds_the_key(state_home: Path) -> None:
    """What Claude shows once the address is pasted, and the first call to try.

    The icon is served from the site, never from the console: Claude fetches
    it without a key, and a console's files are behind its sign-in.
    """
    from ponos.web import mcp as web_mcp
    from ponos.web import oauth as web_oauth

    with _board() as board:
        board.create_row("projects", "Usine", {"Repository": "user/usine"})
        board.create_row(
            "tickets", "Choisir l'hébergeur", {"statut": C.BoardNames().state("blocked")}
        )
        api = _ideas_api(board)
        api._config.web.email = "moi@example.com"
        writer = web_oauth.Grant(
            client="c-1", name="claude.ai", scopes=frozenset({"read", "write"})
        )
        hello = web_mcp.handle(
            api,
            writer,
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {"protocolVersion": "2025-11-25"},
            },
        )["result"]["serverInfo"]
        assert (
            hello["name"] == "ponos"
            and hello["title"] == "Ponos"
            and hello["websiteUrl"] == "https://the-ponos.app"
        )
        assert hello["description"] and all(
            icon["src"].startswith("https://the-ponos.app/") for icon in hello["icons"]
        )
        answer = web_mcp.handle(
            api,
            writer,
            {
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {"name": "whoami", "arguments": {}},
            },
            "https://ponos.example",
        )["result"]
        me = answer["structuredContent"]
        assert not answer["isError"]
        assert me["console"] == "https://ponos.example" and me["email"] == "moi@example.com"
        assert me["client"] == "claude.ai" and me["access"] == "lecture et écriture"
        assert me["projects"] == 1 and me["waiting_for_you"] == 1 and me["board"] == "ponos.db"
        assert web_mcp.calls() == [], "reading who you are is no write"
        refused = _mcp_call(api, writer, "whoami", qui="moi")
        assert refused["isError"], "whoami takes no argument"


@case
def the_mcp_server_is_reached_through_oauth_with_pkce_and_its_own_keys(state_home: Path) -> None:
    """Discovery, registration, consent, code, token, tools — over HTTP.

    The console's own token is not a key to `/mcp`; consent asks for it when
    the browser is signed out; write is granted only when ticked; a code is
    good once, and only with its verifier.
    """
    import base64
    import hashlib
    import urllib.error
    import urllib.request
    from urllib.parse import parse_qs, urlencode, urlparse

    from ponos.web import app as web_app
    from ponos.web import oauth as web_oauth

    class Stay(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args: Any, **kwargs: Any) -> None:
            return None

    opener = urllib.request.build_opener(Stay)

    with _board() as board:
        board.create_row("tickets", "Un ticket", {"statut": C.BoardNames().state("blocked")})
        api = _ideas_api(board)
        api._config.web.token = "tok"
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        threading.Thread(target=console.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{console.server_address[1]}"

        def ask(
            path: str,
            data: bytes | None = None,
            headers: dict[str, str] | None = None,
            method: str | None = None,
        ) -> tuple[int, Message, bytes]:
            request = urllib.request.Request(
                base + path, data=data, headers=headers or {}, method=method
            )
            try:
                with opener.open(request, timeout=5) as response:
                    return response.status, response.headers, response.read()
            except urllib.error.HTTPError as error:
                return error.code, error.headers, error.read()

        def rpc(
            token: str, method: str, params: dict[str, Any] | None = None
        ) -> tuple[int, Message, bytes]:
            body = json.dumps(
                {"jsonrpc": "2.0", "id": 7, "method": method, "params": params or {}}
            ).encode()
            return ask(
                "/mcp",
                body,
                {"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            )

        try:
            code, headers, _ = rpc("tok", "tools/list")
            assert code == 401, "the console's token opens the console, not the MCP server"
            assert "resource_metadata=" in headers["WWW-Authenticate"]
            # Any first contact gets the 401 that makes Claude offer "Connect", as Leadz answers it.
            code, headers, _ = ask("/mcp")
            assert code == 401 and headers["WWW-Authenticate"] == (
                f'Bearer resource_metadata="{base}/.well-known/oauth-protected-resource/mcp"'
            ), "a GET without a key: a 401, not a 405"
            resource = json.loads(ask("/.well-known/oauth-protected-resource/mcp")[2])
            assert resource["resource"] == f"{base}/mcp" and resource["scopes_supported"] == [
                "read",
                "write",
            ]
            server = json.loads(ask("/.well-known/oauth-authorization-server")[2])
            assert server["code_challenge_methods_supported"] == ["S256"]

            code, _, body = ask(
                "/oauth/register",
                json.dumps({"redirect_uris": ["http://evil.example/cb"]}).encode(),
                {"Content-Type": "application/json"},
            )
            assert code == 400, "a code is never sent in clear across a network"
            code, _, body = ask(
                "/oauth/register",
                json.dumps(
                    {
                        "client_name": "claude.ai",
                        "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"],
                    }
                ).encode(),
                {"Content-Type": "application/json"},
            )
            assert code == 201, body
            client_id = json.loads(body)["client_id"]

            verifier = "v" * 50
            challenge = (
                base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
                .rstrip(b"=")
                .decode()
            )
            params = {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": "https://claude.ai/api/mcp/auth_callback",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "scope": "read write",
                "state": "s-1",
            }
            code, _, page = ask("/oauth/authorize?" + urlencode(params))
            assert code == 200 and b"claude.ai" in page and b'name="token"' in page, (
                "signed out: the token is asked"
            )
            assert b'name="write"' in page

            code, _, _ = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "nope"}).encode(),
                {"Content-Type": "application/x-www-form-urlencoded"},
            )
            assert code == 401
            code, _, page = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "tok"}).encode(),
                {"Content-Type": "application/x-www-form-urlencoded", "Origin": base},
            )
            assert code == 429 and b"too many attempts" in page, (
                "a wrong token is waited out, on this page too"
            )
            _time_passes(console, 1)
            code, _, _ = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "tok"}).encode(),
                {
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Origin": "http://evil.example",
                },
            )
            assert code == 403, "a consent posted from another page"

            # Write left unticked: read only.
            code, headers, _ = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "tok"}).encode(),
                {"Content-Type": "application/x-www-form-urlencoded", "Origin": base},
            )
            assert code == 302, code
            back = urlparse(headers["Location"])
            assert back.netloc == "claude.ai"
            given = parse_qs(back.query)
            assert given["state"] == ["s-1"] and given["iss"] == [base]

            def exchange(**form: str) -> tuple[int, Message, bytes]:
                return ask(
                    "/oauth/token",
                    urlencode(form).encode(),
                    {"Content-Type": "application/x-www-form-urlencoded"},
                )

            code, _, body = exchange(
                grant_type="authorization_code",
                code=given["code"][0],
                client_id=client_id,
                redirect_uri=params["redirect_uri"],
                code_verifier="w" * 50,
            )
            assert code == 400 and json.loads(body)["error"] == "invalid_grant", (
                "the wrong verifier"
            )
            code, _, body = exchange(
                grant_type="authorization_code",
                code=given["code"][0],
                client_id=client_id,
                redirect_uri=params["redirect_uri"],
                code_verifier=verifier,
            )
            assert code == 400, "a code refused once is spent"

            code, headers, _ = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "tok"}).encode(),
                {"Content-Type": "application/x-www-form-urlencoded", "Origin": base},
            )
            fresh = parse_qs(urlparse(headers["Location"]).query)["code"][0]
            code, _, body = exchange(
                grant_type="authorization_code",
                code=fresh,
                client_id=client_id,
                redirect_uri=params["redirect_uri"],
                code_verifier=verifier,
            )
            assert code == 200, body
            tokens = json.loads(body)
            assert tokens["scope"] == "read" and tokens["token_type"] == "Bearer"

            code, _, body = rpc(
                tokens["access_token"], "initialize", {"protocolVersion": "2025-06-18"}
            )
            assert code == 200 and json.loads(body)["result"]["protocolVersion"] == "2025-06-18"
            code, _, _ = ask(
                "/mcp",
                json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}).encode(),
                {"Authorization": f"Bearer {tokens['access_token']}"},
            )
            assert code == 202
            listed = json.loads(rpc(tokens["access_token"], "tools/list")[2])["result"]["tools"]
            assert "create_task" not in {tool["name"] for tool in listed}
            assert (
                ask("/mcp", headers={"Authorization": f"Bearer {tokens['access_token']}"})[0] == 405
            ), "no stream"
            # A client that names where it runs is not refused for it: the key is the lock.
            code, _, body = ask(
                "/mcp",
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": 8,
                        "method": "tools/call",
                        "params": {"name": "whoami"},
                    }
                ).encode(),
                {
                    "Authorization": f"Bearer {tokens['access_token']}",
                    "Content-Type": "application/json",
                    "Origin": "https://claude.ai",
                },
            )
            assert code == 200, code
            me = json.loads(body)["result"]["structuredContent"]
            assert (
                me["console"] == base
                and me["client"] == "claude.ai"
                and me["access"] == "lecture seule"
            )
            answer = json.loads(
                rpc(
                    tokens["access_token"],
                    "tools/call",
                    {"name": "list_tasks", "arguments": {"waiting_for_you": True}},
                )[2]
            )
            assert [task["title"] for task in answer["result"]["structuredContent"]["tasks"]] == [
                "Un ticket"
            ]
            answer = json.loads(
                rpc(
                    tokens["access_token"],
                    "tools/call",
                    {"name": "create_task", "arguments": {"title": "Non"}},
                )[2]
            )
            assert answer["result"]["isError"], "read only cannot create"

            # A refresh turns over; the old one is spent.
            code, _, body = exchange(
                grant_type="refresh_token",
                refresh_token=tokens["refresh_token"],
                client_id=client_id,
            )
            assert code == 200 and json.loads(body)["scope"] == "read"
            code, _, _ = exchange(
                grant_type="refresh_token",
                refresh_token=tokens["refresh_token"],
                client_id=client_id,
            )
            assert code == 400

            # Write, ticked this time; then taken back.
            code, headers, _ = ask(
                "/oauth/authorize",
                urlencode({**params, "decision": "allow", "token": "tok", "write": "1"}).encode(),
                {"Content-Type": "application/x-www-form-urlencoded", "Origin": base},
            )
            writer = parse_qs(urlparse(headers["Location"]).query)["code"][0]
            code, _, body = exchange(
                grant_type="authorization_code",
                code=writer,
                client_id=client_id,
                redirect_uri=params["redirect_uri"],
                code_verifier=verifier,
            )
            assert json.loads(body)["scope"] == "read write"
            written = json.loads(body)["access_token"]
            listed = json.loads(rpc(written, "tools/list")[2])["result"]["tools"]
            assert "create_task" in {tool["name"] for tool in listed}
            assert web_oauth.revoke(client_id) >= 2
            assert rpc(written, "tools/list")[0] == 401, "revoked"

            # Refused: no redirect to an address the client did not register.
            code, headers, _ = ask(
                "/oauth/authorize?"
                + urlencode({**params, "redirect_uri": "https://evil.example/cb"})
            )
            assert code == 400 and "Location" not in headers
            code, headers, _ = ask(
                "/oauth/authorize?" + urlencode({**params, "code_challenge_method": "plain"})
            )
            assert code == 302 and "error=invalid_request" in headers["Location"]
        finally:
            console.shutdown()
            console.server_close()


@case
def the_consent_page_names_where_the_key_goes_whatever_the_client_calls_itself(
    state_home: Path,
) -> None:
    """Registration is open: a client may call itself "Claude" and send the code anywhere.

    The page shows the host the code goes to, escaped, says a client is new
    until it has been let in once, and leaves write unticked.
    """
    from ponos.web import oauth as web_oauth
    from ponos.web import server as web_server

    registered = web_oauth.register(
        {"client_name": "Claude", "redirect_uris": ["https://claude.ai@evil.example/cb"]}
    )
    params = {
        "response_type": "code",
        "client_id": registered["client_id"],
        "redirect_uri": "https://claude.ai@evil.example/cb",
        "code_challenge": "c" * 43,
        "code_challenge_method": "S256",
        "scope": "read write",
    }
    asked = web_oauth.asked(params)
    page = web_server.consent_page("en", asked, params, "")
    assert "<strong>Claude</strong> asks" in page
    assert "sends the key to <strong>evil.example</strong>" in page, (
        "the real host, not the name nor what sits before an @"
    )
    assert "never been allowed here before" in page
    assert '<input type="checkbox" name="write" value="1">' in page, "write is not ticked"
    assert "starts a session on the spot" not in page
    assert "every right on this machine" in page

    french = web_server.consent_page("fr", asked, params, "")
    assert "envoie la clé à <strong>evil.example</strong>" in french
    assert "jamais été autorisé" in french

    web_oauth.code(asked, (web_oauth.READ,))
    again = web_server.consent_page("en", asked, params, "")
    assert "never been allowed" not in again, "a client let in once is not new any more"

    hidden = web_oauth.register(
        {"client_name": "<b>x</b>", "redirect_uris": ["http://127.0.0.1:4711/cb"]}
    )
    local = {**params, "client_id": hidden["client_id"], "redirect_uri": "http://127.0.0.1:4711/cb"}
    shown = web_server.consent_page("en", web_oauth.asked(local), local, "")
    assert "&lt;b&gt;x&lt;/b&gt;" in shown and "<b>x</b>" not in shown
    assert "<strong>127.0.0.1:4711</strong>" in shown


@case
def the_mcp_metadata_names_the_public_address_behind_a_proxy_that_says_nothing(
    state_home: Path,
) -> None:
    """`web.url`, as Leadz's DEFAULT_URI: a tunnel adds no X-Forwarded-Proto.

    Without it the addresses claude.ai reads would all be `http://`, and it
    refuses them; with it, Claude Code on this machine still reads the
    loopback address it typed.
    """
    import urllib.request

    from ponos.web import app as web_app

    with _board() as board:
        api = _ideas_api(board)
        api._config.web.token = "tok"
        api._config.web.host = "0.0.0.0"  # a wider bind: the Host check is the token's then
        api._config.web.url = "https://ponos.example"
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        threading.Thread(target=console.serve_forever, daemon=True).start()
        port = console.server_address[1]

        def metadata(host: str) -> dict[str, Any]:
            request = urllib.request.Request(
                f"http://127.0.0.1:{port}/.well-known/oauth-protected-resource/mcp",
                headers={"Host": host},
            )
            with urllib.request.urlopen(request, timeout=5) as response:
                said: dict[str, Any] = json.loads(response.read())
                return said

        try:
            outside = metadata("abc.lhr.life")
            assert outside["resource"] == "https://ponos.example/mcp", outside
            assert outside["authorization_servers"] == ["https://ponos.example"]
            here = metadata(f"127.0.0.1:{port}")
            assert here["resource"] == f"http://127.0.0.1:{port}/mcp", here
        finally:
            console.shutdown()
            console.server_close()


@case
def a_loopback_console_answers_the_name_web_url_gives_it_and_no_other(state_home: Path) -> None:
    """`tailscale serve` relays to 127.0.0.1 and keeps the tailnet name as Host.

    That name is the one `web.url` says, exactly: not any `*.ts.net`, which
    another page could point at this machine as well as it could any domain.
    """
    import urllib.error
    import urllib.request

    from ponos.web import app as web_app

    with _board() as board:
        api = _ideas_api(board)
        api._config.web.token = "tok"
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        threading.Thread(target=console.serve_forever, daemon=True).start()
        port = console.server_address[1]

        def status(host: str) -> int:
            request = urllib.request.Request(
                f"http://127.0.0.1:{port}/.well-known/oauth-protected-resource/mcp",
                headers={"Host": host},
            )
            try:
                with urllib.request.urlopen(request, timeout=5) as response:
                    answered: int = response.status
                    return answered
            except urllib.error.HTTPError as error:
                return error.code

        try:
            assert status("laptop.tail1234.ts.net") == 403, "no web.url: only this machine's names"
            assert status(f"127.0.0.1:{port}") == 200
            api._config.web.url = "https://laptop.tail1234.ts.net"
            assert status("laptop.tail1234.ts.net") == 200
            assert status("laptop.tail1234.ts.net:443") == 200
            assert status("other.tail1234.ts.net") == 403, "another machine of the same tailnet"
            assert status("evil.example") == 403
            assert status(f"127.0.0.1:{port}") == 200
        finally:
            console.shutdown()
            console.server_close()


@case
def a_local_mcp_token_is_drawn_once_and_kept_as_a_digest(state_home: Path) -> None:
    from ponos.web import oauth as web_oauth

    identifier, token = web_oauth.local("Claude Code", write=False)
    grant = web_oauth.check(token)
    assert grant is not None and grant.scope == "read" and grant.name == "Claude Code"
    with db.transaction(immediate=False) as connection:
        stored = [row[0] for row in connection.execute("SELECT hash FROM mcp_tokens")]
    assert token not in stored and web_oauth.digest(token) in stored
    assert [client["scope"] for client in web_oauth.clients()] == ["read"]
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        assert cli_main(["mcp", "revoke", identifier]) == 0
    assert web_oauth.check(token) is None
    assert web_oauth.check("") is None


def _connected(web_oauth: ModuleType, name: str = "claude.ai") -> tuple[str, dict[str, Any]]:
    """A connector registered and through the consent: its id, and its first pair."""
    import base64
    import hashlib

    client_id = web_oauth.register(
        {"client_name": name, "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"]}
    )["client_id"]
    verifier = "v" * 64
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    )
    asked = web_oauth.asked(
        {
            "client_id": client_id,
            "response_type": "code",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
    )
    given = web_oauth.code(asked, web_oauth.SCOPES)
    pair = web_oauth.exchange(
        {
            "grant_type": "authorization_code",
            "code": given,
            "client_id": client_id,
            "code_verifier": verifier,
        }
    )
    return client_id, pair


@case
def a_refresh_token_that_comes_back_after_it_turned_over_takes_its_client_with_it(
    state_home: Path,
) -> None:
    """A refresh token turns over at each use: one presented twice was copied.

    Whoever got there first holds a live pair — the thief or the connector,
    nobody can tell — so the second use revokes every key of the client, the
    pair the first one drew included. Another client keeps its own.
    """
    from ponos.web import oauth as web_oauth

    client_id, first = _connected(web_oauth)
    other_id, other = _connected(web_oauth, "another")
    stolen = first["refresh_token"]
    turned = web_oauth.exchange(
        {"grant_type": "refresh_token", "refresh_token": stolen, "client_id": client_id}
    )
    assert web_oauth.check(turned["access_token"]) is not None
    try:
        web_oauth.exchange(
            {"grant_type": "refresh_token", "refresh_token": stolen, "client_id": client_id}
        )
    except web_oauth.OAuthError as error:
        assert error.error == "invalid_grant"
    else:
        raise AssertionError("a refresh token used twice is refused")
    assert web_oauth.check(turned["access_token"]) is None, "the pair it was turned into goes"
    try:
        web_oauth.exchange(
            {
                "grant_type": "refresh_token",
                "refresh_token": turned["refresh_token"],
                "client_id": client_id,
            }
        )
    except web_oauth.OAuthError:
        pass
    else:
        raise AssertionError("and so does the refresh token drawn with it")
    assert web_oauth.check(other["access_token"]) is not None, "another client is not touched"
    listed = {client["id"]: client["scope"] for client in web_oauth.clients()}
    assert listed[client_id] == "" and listed[other_id] == "read write"


@case
def signing_out_everywhere_signs_the_oauth_connectors_out_and_names_the_drawn_tokens(
    state_home: Path,
) -> None:
    """`service run --sign-out-everywhere` used to draw a new key for the cookies alone.

    A connector kept its refresh token — ninety days, renewed at each use, so
    for ever. Every client that came in over OAuth is signed out now; a token
    drawn with `ponos mcp token` stays, as the console's token does, and the
    command names it with the line that takes it back.
    """
    from ponos.web import oauth as web_oauth

    client_id, pair = _connected(web_oauth)
    local_id, local_token = web_oauth.local("Claude Code", write=False)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        assert cli_main(["service", "run", "--sign-out-everywhere"]) == 0
    said = out.getvalue()
    assert web_oauth.check(pair["access_token"]) is None, "the connector answers no more"
    try:
        web_oauth.exchange(
            {
                "grant_type": "refresh_token",
                "refresh_token": pair["refresh_token"],
                "client_id": client_id,
            }
        )
    except web_oauth.OAuthError:
        pass
    else:
        raise AssertionError("nor does it draw a new pair")
    assert "2 key(s) taken back" in said, said
    assert web_oauth.check(local_token) is not None, "a token drawn here stays"
    assert f"ponos mcp revoke {local_id}" in said, said


@case
def registering_is_counted_per_address_and_answered_429_past_the_hour_s_quota(
    state_home: Path,
) -> None:
    """`/oauth/register` is open to anybody and writes a row each time.

    Twenty an hour from one address, then `429` with `Retry-After` — and no
    row for the refused one; another address, or the next hour, registers
    again.
    """
    import urllib.error
    import urllib.request

    from ponos.web import app as web_app
    from ponos.web import attempts as web_attempts
    from ponos.web import oauth as web_oauth

    quota = web_attempts.Quota(2, 3600, clock=lambda: 0.0)
    assert quota.take("a") == 0 and quota.take("a") == 0
    assert quota.take("a") == 3600, "the third waits for the end of the window"
    assert quota.take("b") == 0, "another address has its own"
    quota.clock = lambda: 3600.0
    assert quota.take("a") == 0, "and the next window starts afresh"

    with _board() as board:
        api = _ideas_api(board)
        api._config.web.token = "tok"
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        threading.Thread(target=console.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{console.server_address[1]}"
        body = json.dumps({"redirect_uris": ["https://x.example/cb"]}).encode()

        def register(forwarded: str) -> tuple[int, Message]:
            request = urllib.request.Request(
                base + "/oauth/register",
                data=body,
                headers={"Content-Type": "application/json", "X-Forwarded-For": forwarded},
            )
            try:
                with urllib.request.urlopen(request, timeout=5) as response:
                    return response.status, response.headers
            except urllib.error.HTTPError as error:
                return error.code, error.headers

        try:
            for _ in range(web_oauth.REGISTRATIONS_PER_HOUR):
                assert register("203.0.113.7")[0] == 201
            code, headers = register("203.0.113.7")
            assert code == 429 and int(headers.get("Retry-After", "")) > 3500, (code, headers)
            assert len(web_oauth.clients()) == web_oauth.REGISTRATIONS_PER_HOUR
            assert register("198.51.100.9")[0] == 201, "another address is not held back"
        finally:
            console.shutdown()
            console.server_close()


@case
def the_purge_forgets_expired_keys_and_the_clients_that_hold_none(state_home: Path) -> None:
    """Each registration is a row and each refresh a pair: neither is kept for ever.

    A day after it expired, a code or a token goes; a registered client with
    no key left goes once it is a day old. A client just registered stays, as
    do a connected one, a revoked refresh token not yet expired — it is what
    tells a copied one — and a token drawn with `ponos mcp token`.
    """
    from datetime import timedelta

    from ponos.web import oauth as web_oauth

    abandoned = web_oauth.register({"redirect_uris": ["https://x.example/cb"]})["client_id"]
    fresh = web_oauth.register({"redirect_uris": ["https://x.example/cb"]})["client_id"]
    connected, pair = _connected(web_oauth)
    turned = web_oauth.exchange(
        {
            "grant_type": "refresh_token",
            "refresh_token": pair["refresh_token"],
            "client_id": connected,
        }
    )
    local_id, local_token = web_oauth.local("Claude Code", write=False)
    long_ago = "2026-01-01T00:00:00+00:00"
    with db.transaction() as connection:
        connection.execute(
            "UPDATE mcp_clients SET created_at = ? WHERE id IN (?, ?, ?)",
            (long_ago, abandoned, connected, local_id),
        )
        # The first pair: its access token expired two days ago.
        connection.execute(
            "UPDATE mcp_tokens SET expires_at = ? WHERE hash = ?",
            (
                web_oauth._stamp(web_oauth._now() - timedelta(days=2)),
                web_oauth.digest(pair["access_token"]),
            ),
        )
    assert web_oauth.purge() == 2, "the abandoned client and the expired access token"
    with db.transaction(immediate=False) as connection:
        ids = {row[0] for row in connection.execute("SELECT id FROM mcp_clients")}
        hashes = {row[0] for row in connection.execute("SELECT hash FROM mcp_tokens")}
    assert ids == {fresh, connected, local_id}, ids
    assert web_oauth.digest(pair["access_token"]) not in hashes
    assert web_oauth.digest(pair["refresh_token"]) in hashes, "a spent refresh token is kept"
    assert web_oauth.check(turned["access_token"]) is not None
    assert web_oauth.check(local_token) is not None
    assert web_oauth.purge() == 0


@case
def a_batch_of_mcp_messages_is_masked_as_one_message_is(state_home: Path) -> None:
    """A JSON-RPC batch leaves through the same mask as a single answer."""
    import urllib.request

    from ponos import vault
    from ponos.web import app as web_app
    from ponos.web import oauth as web_oauth

    _, token = web_oauth.local("Claude Code", write=False)
    vault.forget()
    with _board() as board:
        # Written by hand on the ticket, before the vault knew the value.
        board.create_row(
            "tickets",
            "Publier avec npm_supersecret_42",
            {"statut": C.BoardNames().state("blocked")},
        )
        vault.remember("npm_supersecret_42")
        api = _ideas_api(board)
        console = web_app.Console(("127.0.0.1", 0), api, "tok")
        threading.Thread(target=console.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{console.server_address[1]}"
        call = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "list_tasks", "arguments": {"waiting_for_you": True}},
        }

        def post(message: object) -> bytes:
            request = urllib.request.Request(
                base + "/mcp",
                json.dumps(message).encode(),
                {"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(request, timeout=5) as response:
                read: bytes = response.read()
                return read

        try:
            one, batch = post(call), post([call])
        finally:
            console.shutdown()
            console.server_close()
            vault.forget()
    assert b"npm_supersecret_42" not in one and "••••".encode() in one, one
    assert b"npm_supersecret_42" not in batch and "••••".encode() in batch, batch


# -- why a ticket stopped -----------------------------------------------------


@case
def the_mcp_tab_reads_claude_mcp_list_without_its_keys_and_tests_the_401_a_live_server_gives() -> (
    None
):
    """`claude mcp list` is the source of the servers, and what it prints may hold a key.

    A URL keeps its host and path, a command its program; a server that wants
    signing in is neither ok nor failing. The test asks the way a client does,
    without a key, and each way the answer can be wrong is a code.
    """
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from ponos.web import mcp_setup

    listed = mcp_setup.parse(
        "Checking MCP server health...\n\n"
        "linear: https://mcp.linear.app/mcp?key=SECRET (HTTP) - ✓ Connected\n"
        "github: https://api.example.com/mcp - ⚠ Needs authentication\n"
        "local: npx -y @x/server --token=SECRET - ✗ Failed to connect\n"
    )
    assert [(one["name"], one["state"]) for one in listed] == [
        ("linear", "ok"),
        ("github", "auth"),
        ("local", "error"),
    ], listed
    assert listed[0]["target"] == "https://mcp.linear.app/mcp" and listed[2]["target"] == "npx", (
        listed
    )
    assert "SECRET" not in json.dumps(listed)

    answers = {"/mcp": 401, "/gone/mcp": 404, "/moved/mcp": 421}
    announced = {"resource": ""}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            status = answers.get(self.path, 404)
            self.send_response(status)
            if status == 401:
                self.send_header(
                    "WWW-Authenticate",
                    f'Bearer resource_metadata="http://{self.headers["Host"]}/meta"',
                )
            self.end_headers()

        def do_GET(self) -> None:
            body = json.dumps(
                {"resource": announced["resource"] or f"http://{self.headers['Host']}/mcp"}
            ).encode()
            self.send_response(200)
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f"http://127.0.0.1:{server.server_address[1]}"
        assert mcp_setup.probe(f"{base}/mcp")["ok"] is True
        assert mcp_setup.probe(f"{base}/gone/mcp")["code"] == "not-found"
        assert mcp_setup.probe(f"{base}/moved/mcp")["code"] == "misrouted"
        announced["resource"] = "https://elsewhere.example/mcp"
        mismatch = mcp_setup.probe(f"{base}/mcp")
        assert (
            mismatch["code"] == "address-mismatch" and mismatch["seen"] == announced["resource"]
        ), mismatch
    finally:
        server.shutdown()
        server.server_close()
    assert mcp_setup.probe("")["code"] == "no-address"
    # Asked again, as every request is, before it is said: without the pauses.
    http_module.sleep = lambda seconds: None
    try:
        assert mcp_setup.probe("http://127.0.0.1:1/mcp")["code"] == "unreachable"
    finally:
        http_module.sleep = time.sleep
    overview = mcp_setup.overview("http://127.0.0.1:8787", "https://p.example/")
    assert (
        overview["local"] == "http://127.0.0.1:8787/mcp"
        and overview["public"] == "https://p.example/mcp"
    )


@case
def the_console_lists_the_skills_with_those_of_the_repositories_and_the_clashes(
    state_home: Path,
) -> None:
    import subprocess
    import tempfile

    from ponos import skills
    from ponos.web import oauth as web_oauth

    with tempfile.TemporaryDirectory() as folder, _board() as board:
        repository = Path(folder) / "usine"
        subprocess.run(["git", "init", "-q", str(repository)], check=True)
        (repository / ".claude/skills/revue").mkdir(parents=True)
        (repository / ".claude/skills/revue/SKILL.md").write_text(
            "---\nname: revue\ndescription: Celle du dépôt.\n---\n", encoding="utf-8"
        )
        project = board.create_row(
            "projects", "Usine", {"Repository": "user/usine", "Path": str(repository)}
        )
        skills.create("revue", "Celle de Ponos.", "x\n")
        skills.create("libre", "Sans conflit.", "x\n", [project])
        api = _ideas_api(board)

        shown = api.skills()
        by_name = {item["name"]: item for item in shown["skills"]}
        assert [clash["project_name"] for clash in by_name["revue"]["conflicts"]] == ["Usine"]
        assert by_name["libre"]["conflicts"] == [] and by_name["libre"]["scope_names"] == ["Usine"]
        assert [(item["name"], item["project_name"]) for item in shown["repositories"]] == [
            ("revue", "Usine")
        ]

        reader = web_oauth.Grant(client="c-2", name="lecteur", scopes=frozenset({"read"}))
        listed = _mcp_call(api, reader, "list_skills")["structuredContent"]
        assert [item["name"] for item in listed["skills"]] == ["libre", "revue"]
        assert listed["skills"][1]["conflicts"] == ["Usine"]
        assert listed["repositories"] == [
            {"name": "revue", "description": "Celle du dépôt.", "project": "Usine"}
        ]


@case
def a_schedule_serves_a_goal_by_name_or_id_and_says_when_it_is_gone(state_home: Path) -> None:
    """`goal` on create_schedule and update_schedule, as create_task takes it: a name or an
    id, empty to let it go. The goal's page lists the schedule, and a goal deleted is signalled."""
    from ponos.web import oauth as web_oauth

    with _board() as board:
        api = _ideas_api(board)
        grant = web_oauth.Grant(client="c-1", name="claude.ai", scopes=frozenset({"read", "write"}))
        goal = api.create_goal("Hermez se voit", {})["id"]

        made = _mcp_call(
            api, grant, "create_schedule", name="Blog", cadence="Daily", goal="hermez se voit"
        )
        assert not made["isError"], made
        schedule = made["structuredContent"]["id"]
        (one,) = _mcp_call(api, grant, "list_schedules")["structuredContent"]["schedules"]
        assert one["goal"] == "Hermez se voit" and one["goal_lost"] is False
        row = api.goals()["goals"][0]
        assert row["recurrences"] == [{"id": schedule, "name": "Blog", "active": False}]

        refused = _mcp_call(api, grant, "update_schedule", schedule=schedule, goal="Nulle part")
        assert refused["isError"] and "Hermez se voit" in refused["content"][0]["text"]
        assert api.schedule(schedule)["goal_id"] == goal

        # Deleted: the schedule is still there, and says its goal is not.
        api.delete_goal(goal)
        gone = api.schedule(schedule)
        assert gone["goal_lost"] is True and gone["problem"] == ""
        (listed,) = _mcp_call(api, grant, "list_schedules")["structuredContent"]["schedules"]
        assert listed["goal_lost"] is True

        # An empty string lets it go; an id points at a goal as well as its name.
        other = api.create_goal("Autre", {})["id"]
        by_id = _mcp_call(api, grant, "update_schedule", schedule=schedule, goal=other)
        assert by_id["structuredContent"]["goal"] == "Autre"
        cleared = _mcp_call(api, grant, "update_schedule", schedule=schedule, goal="")
        assert cleared["structuredContent"]["goal"] == ""
        assert api.schedule(schedule)["goal_id"] == ""
        assert api.goals()["goals"][0]["recurrences"] == []
