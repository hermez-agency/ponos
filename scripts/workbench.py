"""What the two consoles made of fixtures have in common: a real `ponos service run`, on nothing real.

`apps/console/e2e/console.py` is the console the browser tests open, and
`scripts/demo.py` the one you open to work on the interface. Their data differ —
one ticket per gesture to check against a board drawn to be looked at — and
must stay apart, or a prettier demo would move a test. What does not differ is
everything around the data, and it is here once: a configuration of its own
(its board a `ponos.db` of its own), a `XDG_STATE_HOME` and a `HOME` in a temporary
directory so that nothing reads the state of the console you run for yourself,
and a `claude`, a `gh` and a `systemctl` first in the PATH, so that nothing
reaches a session, GitHub, the machine's daemon or its keyring.

The caller writes the board and the local state (the journal, the bell) between
`stage` and `serve`, because those are written through `ponos` itself, and
`ponos` reads where its state is from the environment `stage` sets: `Seed` is
how a board is written there, ticket by ticket and page by page.
"""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

# The console is served by FastAPI (web/app.py), which the machine's python3 may
# not have: the checkout's environment does, once `uv sync` has made it.
VENV = ROOT / ".venv" / "bin" / "python"


def relaunch() -> None:
    """Start again under the checkout's `.venv` when `python3` has no FastAPI."""
    if (
        importlib.util.find_spec("fastapi") is None
        and VENV.is_file()
        and Path(sys.prefix).resolve() != VENV.parents[1].resolve()
    ):
        os.execv(VENV, [str(VENV), *sys.argv])


# The session a message to the workspace starts: what it does, said the way
# Claude Code's stream-json says it.
CLAUDE = """#!{python}
import json, os, pathlib, sys, time

args = sys.argv[1:]
# What the health band at the top of the dashboard asks: a Claude Code that is
# there, recent enough and signed in — nothing to fix on a board of fixtures.
if args == ["--version"]:
    print("2.1.0 (Claude Code)")
    sys.exit(0)
# Signed in, except for the first connection's console, whose test is about the
# sign-in it asks for.
if args[:2] == ["auth", "status"]:
    print(json.dumps({{"loggedIn": {signed}, "authMethod": "claude.ai", "email": "ada@example.com"}}))
    sys.exit(0)
resumed = "--resume" in args
session = args[args.index("--resume" if resumed else "--session-id") + 1]
filed = pathlib.Path.home() / ".claude" / "projects" / "-e2e" / f"{{session}}.jsonl"
filed.parent.mkdir(parents=True, exist_ok=True)
filed.touch()
prompt = sys.stdin.read()

def say(event):
    print(json.dumps(event), flush=True)
    time.sleep(0.6)

if prompt.startswith("Give a title to the conversation"):
    # The light model's summary of a conversation (web/titling.py): a title, whatever it was about.
    say({{"type": "result", "result": "Counting the tickets on the board", "session_id": session, "total_cost_usd": 0.001, "num_turns": 1}})
    sys.exit(0)

# The sessions of a daemon, where a workflow runs (workflows.spec.ts): the type
# of an untyped ticket, the way of an `if`, and a ticket's own writing.
if "say what kind of ticket it is" in prompt:
    said = json.dumps({{"type": "writing", "reason": "A text to write.", "confidence": "high", "alternative": ""}})
    say({{"type": "result", "result": said, "session_id": session, "total_cost_usd": 0.001, "num_turns": 1}})
    sys.exit(0)

if "You choose the way one step of a workflow goes" in prompt:
    said = json.dumps({{"choice": "yes", "reason": "The text announces a release."}})
    say({{"type": "result", "result": said, "session_id": session, "total_cost_usd": 0.001, "num_turns": 1}})
    sys.exit(0)

if "RESULT: ok" in prompt:
    pathlib.Path("ANSWER.md").write_text("Version 2 is out.\\n", encoding="utf-8")
    said = "RESULT: ok — written"
    say({{"type": "result", "result": said, "session_id": session, "total_cost_usd": 0.01, "num_turns": 1}})
    sys.exit(0)

if "proposing ideas" in prompt:
    # A batch of ten for the ideas deck: other words every time it is asked,
    # so that none is dropped as one already proposed.
    counter = pathlib.Path.home() / "ideas-asked"
    asked = int(counter.read_text()) if counter.exists() else 0
    counter.write_text(str(asked + 1))
    nouns = ["calendar", "invoice", "gallery", "newsletter", "dashboard", "inventory", "booking",
             "referral", "changelog", "playlist", "quotation", "timeline", "wishlist", "forum",
             "podcast", "glossary", "roadmap", "checkout", "sitemap", "feedback"]
    teams = ["sales", "support", "finance", "marketing", "legal"]
    batch = [
        {{"title": f"Build the {{nouns[n + 10 * (asked % 2)]}} module for {{teams[asked % 5]}}",
          "description": f"Because the {{nouns[n + 10 * (asked % 2)]}} is what people ask for.",
          "kind": "project" if n % 2 else "ticket", "where": "The web app.",
          "category": ["ux", "feature", "security", "technical"][n % 4],
          "score": [35, 88, 52, 71, 12, 64, 95, 40, 69, None][n],
          "score_reason": "Worth it for the people who asked.",
          "done": ["It works."], "out": ["Nothing else."]}}
        for n in range(10)
    ]
    time.sleep(1)
    say({{"type": "result", "result": json.dumps(batch), "session_id": session, "total_cost_usd": 0.01, "num_turns": 1}})
    sys.exit(0)

if "You are scoring ideas" in prompt:
    # An idea written by hand, scored by the light model: 75 each, green.
    import re
    numbers = [int(found) for found in re.findall(r"^(\\d+)\\. ", prompt.split("# Ideas to score", 1)[1], re.M)]
    scores = [{{"id": number, "score": 75, "score_reason": "Small and asked for."}} for number in numbers]
    say({{"type": "result", "result": json.dumps(scores), "session_id": session, "total_cost_usd": 0.001, "num_turns": 1}})
    sys.exit(0)

def use(name, call, **given):
    say({{"type": "assistant", "message": {{"content": [{{"type": "tool_use", "id": call, "name": name, "input": given}}]}}}})

def answered(call, content, failed=False):
    say({{"type": "user", "message": {{"content": [{{"type": "tool_result", "tool_use_id": call,
        "is_error": failed, "content": content}}]}}}})

if "fail-once" in prompt and not (pathlib.Path.home() / "failed-once").exists():
    # A turn that goes wrong the first time it is asked, and answers when tried again.
    (pathlib.Path.home() / "failed-once").write_text("1")
    say({{"type": "result", "is_error": True, "result": "The model is overloaded.", "session_id": session, "total_cost_usd": 0, "num_turns": 1}})
    sys.exit(1)

say({{"type": "assistant", "message": {{"content": [{{"type": "text", "text": "Let me look."}}]}}}})
use("Read", "toolu_read", file_path="/home/me/app/src/api.py")
answered("toolu_read", "def api():\\n    return board()")
use("Bash", "toolu_check", command="python3 -m app.check")
answered("toolu_check", "Exit code 1\\nTraceback (most recent call last): boom", failed=True)
if "make-a-ticket" in prompt:
    # The assistant writing through the console's HTTP API, as a script of its
    # own would — naming its conversation, so that the ticket is its card.
    import re, urllib.request
    chat = re.search(r"conversation's id is (\\w+)", prompt).group(1)
    request = urllib.request.Request(
        os.environ["PONOS_E2E_URL"] + "/api/tickets",
        data=json.dumps({{"title": "Written by the assistant", "ready": False}}).encode(),
        headers={{"Authorization": "Bearer " + os.environ["PONOS_E2E_TOKEN"], "X-Ponos": "1",
                 "X-Ponos-Chat": chat, "Content-Type": "application/json"}},
    )
    use("Bash", "toolu_post", command="curl -X POST /api/tickets")
    answered("toolu_post", urllib.request.urlopen(request).read().decode())
    say({{"type": "result", "result": "Done. I created the ticket.", "session_id": session, "total_cost_usd": 0.01, "num_turns": 2}})
    sys.exit(0)
if "slowly" in prompt:
    use("Bash", "toolu_sleep", command="sleep 600", description="Waits ten minutes")
    time.sleep(600)
if "hold-the-line" in prompt:
    time.sleep(4)
answer = ("Resumed, and done." if resumed else "Done.") + " The board has 13 tickets."
say({{"type": "result", "result": answer, "session_id": session, "total_cost_usd": 0.0123, "num_turns": 3}})
"""


# The daemon's systemd unit, which the dashboard's health band reads: a board of
# fixtures runs none, and on a machine with systemd but no daemon (GitHub's
# runners) the band would push the charts down and fail the tests that point at
# them.
SYSTEMCTL = """#!{python}
import sys

args = sys.argv[1:]
if "is-enabled" in args:
    print("enabled")
elif "show" in args:
    print("ActiveState=active")
    print("SubState=running")
    print("NRestarts=0")
"""

# A keyring that never answers: the vault's key goes to `vault.key`, under this
# console's own configuration directory — never into the keyring of the machine.
SECRET_TOOL = """#!{python}
import sys

sys.exit(1)
"""

# Who `gh api user` says it is; anything else it is asked fails, as a gh signed out would.
GH = """#!{python}
import json, sys

if sys.argv[1:3] == ["auth", "status"]:
    sys.exit(0)
if sys.argv[1:3] == ["api", "user"]:
    print(json.dumps({{"login": "ada", "name": "Ada Lovelace", "avatar_url": ""}}))
    sys.exit(0)
sys.exit(1)
"""


def said(text: str) -> dict[str, Any]:
    return {"type": "assistant", "message": {"content": [{"type": "text", "text": text}]}}


def tool(name: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": "assistant",
        "message": {"content": [{"type": "tool_use", "name": name, "input": payload}]},
    }


# What names an AI provider, its key or its address, in an environment.
PROVIDER_VARIABLES = (
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "OPENROUTER_API_KEY",
)


def stage(
    here: Path,
    *,
    token: str | None,
    signed: bool = True,
    newer: str = "",
) -> None:
    """Everything a console needs around its board, in `here`, and the environment that points at it.

    `token` None is a console nobody has claimed. `newer` is a commit the
    update check found, for the version at the top right to offer; empty, the
    checkout is the newest there is. Either way the console's own checks are
    off, so that nothing asks a remote.
    """
    config = here / "config.toml"
    config.write_text(
        # No desktop notification either: one from a console of fixtures lands
        # on your real desktop, about a ticket that does not exist, linked to
        # the real console's port.
        "[runner]\nauto_update = false\n\n[notify]\ndesktop = false\n",
        encoding="utf-8",
    )
    head = subprocess.run(
        ["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True
    ).stdout.strip()
    stamp = here / "state" / "ponos" / "update.json"
    stamp.parent.mkdir(parents=True)
    stamp.write_text(
        json.dumps(
            {
                "checked_at": 0,
                "current": head,
                "latest": newer or head,
                "tag": "",
                "behind": 2 if newer else 0,
                "commits": ["A second change", "A first change"] if newer else [],
            }
        )
    )
    bin = here / "bin"
    bin.mkdir()
    for name, script in (
        ("claude", CLAUDE),
        ("gh", GH),
        ("systemctl", SYSTEMCTL),
        ("secret-tool", SECRET_TOOL),
    ):
        (bin / name).write_text(
            script.format(python=sys.executable, signed=signed), encoding="utf-8"
        )
        (bin / name).chmod(0o755)
    (here / "home").mkdir()
    # Nor the key of the vault of the console you run for yourself.
    os.environ.pop("PONOS_VAULT_KEY", None)
    # Nor its desktop: with no session bus, even a configuration that turned
    # the notifications back on would have nowhere to post them.
    os.environ.pop("DBUS_SESSION_BUS_ADDRESS", None)
    # Nor its AI providers: a key in the environment configures the provider, and
    # the console then offers what an installation without one does not.
    for name in PROVIDER_VARIABLES:
        os.environ.pop(name, None)
    os.environ.update(
        PATH=f"{bin}{os.pathsep}{os.environ.get('PATH', '')}",
        HOME=str(here / "home"),
        # Beside the home, not in it: `~/.config/ponos` is what the TypeScript code takes for the installed one.
        XDG_CONFIG_HOME=str(here / "config"),
        PONOS_CONFIG=str(config),
        XDG_STATE_HOME=str(here / "state"),
        PYTHONPATH=str(ROOT / "src"),
    )
    if token is not None:
        os.environ["PONOS_E2E_TOKEN"] = token
        # In the vault of this state, where a secret lives — config.toml holds none.
        subprocess.run(
            [
                sys.executable,
                "-c",
                "import sys; from ponos import config; "
                "config.keep_secrets({'PONOS_WEB_TOKEN': sys.argv[1]})",
                token,
            ],
            check=True,
        )


def console(port: str) -> list[str]:
    """The command of the console asked for, on that port: the Python one, unless
    `PONOS_E2E_CONSOLE=typescript`."""
    # What the stand-in `claude` reaches the console by, when a conversation has it write.
    os.environ["PONOS_E2E_URL"] = f"http://127.0.0.1:{port}"
    if os.environ.get("PONOS_E2E_CONSOLE") == "typescript":
        # The console of `apps/console`, built, with this one behind it for the
        # routes it does not have yet: see `apps/console/e2e/bridge.ts`.
        # It opens a board that is up to date, and never migrates one.
        from ponos import db

        db.connect()
        db.close()
        bridge = ROOT / "apps" / "console" / "e2e" / "bridge.ts"
        return ["node", str(bridge), port, sys.executable, "service", "run"]
    return [sys.executable, "-m", "ponos", "service", "run", "--port", port]


def serve(port: str) -> None:
    command = console(port)
    os.execvp(command[0], command)


class Seed:
    """A board written into the `ponos.db` `stage` pointed at, the way the console reads it.

    A page is given as it used to be written in a file: a title, the board's
    own column names with their values, a body. Call it after `stage`, and
    close the database (`ponos.db.close()`) before `serve`.
    """

    def __init__(self) -> None:
        from ponos import config, ledger, pages

        settings = config.BoardNames()
        self.store = ledger.Ledger(pages.Pages(settings), settings)
        self.store.workspace(settings)

    def write(self, collection: str, front: dict[str, Any], body: str = "") -> None:
        """A page as its front matter said it: `id`, `title`, `created`, `icon`, and the board's columns."""
        columns = dict(front)
        id, title = columns.pop("id"), columns.pop("title")
        if collection == "tickets":
            self.ticket(
                id,
                title,
                body,
                created=columns.pop("created", ""),
                edited=columns.pop("edited", ""),
                **columns,
            )
        else:
            self.page(collection, id, title, body, icon=columns.pop("icon", ""), **columns)

    def ticket(
        self,
        id: str,
        title: str,
        body: str = "",
        *,
        created: str = "",
        edited: str = "",
        **properties: Any,
    ) -> None:
        from ponos import db, tickets

        born: dict[str, Any] = {"created_at": created} if created else {}
        tickets.create(title, id=id, **born)
        if properties:
            self.store.update("tickets", id, properties)
        if body:
            self.store.replace_markdown(id, body)
        if edited:
            # Last, because every write above stamps the ticket with the moment it was made.
            with db.transaction() as connection:
                connection.execute("UPDATE tickets SET edited_at = ? WHERE id = ?", (edited, id))

    def project(
        self, id: str, name: str, body: str = "", *, icon: str = "", **properties: Any
    ) -> None:
        self.page("projects", id, name, body, icon=icon, **properties)

    def page(
        self,
        collection: str,
        id: str,
        title: str,
        body: str = "",
        *,
        icon: str = "",
        **properties: Any,
    ) -> None:
        from ponos import store

        # The pages a ticket points at are the database's own here (see pages.py).
        self.store.backend.create_row(collection, title, properties, page_id=id)
        if body:
            self.store.replace_markdown(id, body)
        if icon:
            self.store.set_picture(id, "icon", store.Picture(emoji=icon))

    def say(self, ticket: str, text: str, *, at: str = "", by: str = "ponos") -> None:
        """A comment on a ticket, by default the runner's."""
        from ponos import db, tickets

        remark = tickets.comment(ticket, text, author=by)
        if at:
            with db.transaction() as connection:
                connection.execute(
                    "UPDATE ticket_comments SET at = ? WHERE id = ?", (at, remark.id)
                )

    def context(self, text: str) -> None:
        """The standing context every ticket is read with."""
        self.store.backend.set_context(text)
