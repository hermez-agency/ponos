#!/usr/bin/env python3
"""What the TypeScript rewrite has to match, read off the Python rather than remembered.

`notes/reecriture-typescript/parite.md` lists everything Ponos is made of — its
modules, its routes, its MCP tools, its commands, its settings, its tables, its
suites — with, for each, whether it is ported, by which ticket and from which
commit. The lists are the code's own: this script draws them, and carries over
what people wrote beside each line. The Python goes on changing until the
switch, so a line it gained shows up as « à porter » with no ticket, and one it
lost goes.

    python3 scripts/parity.py            # bring the lists up to the code
    python3 scripts/parity.py --check    # say what differs, and exit 1
    python3 scripts/parity.py --moved    # what was ported, and has changed since

No job of the CI runs `--check`: a ticket of the Python product that adds a
route would turn red over a file it has no reason to know. The tickets of the
rewrite run it.
"""

from __future__ import annotations

import argparse
import ast
import importlib.util
import os
import re
import subprocess
import sys
import tempfile
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
_VENV = ROOT / ".venv" / "bin" / "python"
if (
    importlib.util.find_spec("fastapi") is None
    and _VENV.is_file()
    and Path(sys.prefix).resolve() != _VENV.parents[1].resolve()
):
    os.execv(_VENV, [str(_VENV), *sys.argv])

sys.path.insert(0, str(ROOT / "src"))

PARITY = ROOT / "notes" / "reecriture-typescript" / "parite.md"
HEAD = "| {} | {} | État | Ticket | Commit | Écart |\n| --- | --- | --- | --- | --- | --- |"
TODO = "à porter"
DONE = "porté"

# An item of a list, and what the code says of it.
Items = dict[str, str]
# What people wrote beside an item: its state, ticket, commit and difference.
Kept = tuple[str, str, str, str]


def _files(*patterns: str) -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "--", *patterns], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout
    return sorted(out.splitlines())


def _headline(path: str) -> str:
    said = ast.get_docstring(ast.parse((ROOT / path).read_text(encoding="utf-8"))) or ""
    return said.partition("\n")[0]


def modules() -> Items:
    return {name: _headline(name) for name in _files("src/ponos/**.py", "src/ponos/*.py")}


def scripts() -> Items:
    return {name: _headline(name) for name in _files("scripts/*.py", "apps/console/e2e/*.py")}


def suites() -> Items:
    """Each file of `tests/`, and how many cases it holds."""
    found: Items = {}
    for name in _files("tests/*.py"):
        cases = len(re.findall(r"^@case$", (ROOT / name).read_text(encoding="utf-8"), re.MULTILINE))
        found[name] = f"{cases} cas" if cases else "le harnais"
    return found


def routes() -> Items:
    from ponos.web import app
    from ponos.web import routes as api

    found: Items = {}
    for route in [*app.doors.routes, *api.router.routes]:
        known: Any = route
        model = getattr(known, "response_model", None)
        for method in sorted(getattr(known, "methods", None) or {"WS"}):
            found[f"{method} {known.path}"] = (
                f"{known.endpoint.__module__.removeprefix('ponos.')}.{known.name}"
                + (f" → {model.__name__}" if isinstance(model, type) else "")
            )
    found["GET /openapi.json"] = "le schéma, écrit par FastAPI"
    return dict(sorted(found.items(), key=lambda item: item[0].partition(" ")[::-1]))


def tools() -> Items:
    from ponos.web import mcp

    return {
        tool["name"]: ", ".join(
            f"{field}*" if field in tool["inputSchema"].get("required", ()) else field
            for field in tool["inputSchema"].get("properties", {})
        )
        for tool in mcp.TOOLS
    }


def commands() -> Items:
    from ponos.__main__ import build_parser

    found: Items = {}

    def walk(parser: argparse.ArgumentParser, name: str) -> None:
        said: list[str] = []
        for action in parser._actions:
            if isinstance(action, argparse._SubParsersAction):
                for word, child in action.choices.items():
                    walk(child, f"{name} {word}")
            elif not isinstance(action, argparse._HelpAction):
                said.append("/".join(action.option_strings) or f"<{action.dest}>")
        found[name] = ", ".join(said)

    walk(build_parser(), "ponos")
    return dict(sorted(found.items()))


def settings() -> Items:
    """Each key of `config.toml`, as `schema.py` reads it, then what a project says for itself."""
    from ponos import config, project_settings, schema

    found: Items = {}

    def walk(model: type[schema.Table], prefix: str) -> None:
        for name, field in model.model_fields.items():
            kind = field.annotation
            key = f"{prefix}{name}"
            if isinstance(kind, type) and issubclass(kind, schema.Table):
                walk(kind, f"{key}.")
            elif name == "browsers":
                walk(schema.BrowserProfileTable, "browsers.<nom>.")
            else:
                found[key] = _kind(kind)

    walk(schema.File, "")
    for table, name in config.SECRETS:
        found[f"{table}.{name}"] = "secret : le coffre ou l'environnement, jamais le fichier"
    source = ast.parse(Path(project_settings.__file__).read_text(encoding="utf-8"))
    for name in (n.name for n in source.body if isinstance(n, ast.FunctionDef)):
        if name.startswith("set_"):
            found[f"projet : {name.removeprefix('set_')}"] = "`project_settings`, dans ponos.db"
    return found


def _kind(annotation: Any) -> str:
    said = getattr(annotation, "__name__", "") if isinstance(annotation, type) else str(annotation)
    return re.sub(r"\b(?:typing|ponos|schema|config)\.", "", said)


def variables() -> Items:
    """The environment's own settings, and the module that names each first."""
    found: Items = {}
    for name in _files("src/ponos/**.py", "src/ponos/*.py"):
        for word in re.findall(r"\bPONOS_[A-Z_]*[A-Z]\b", (ROOT / name).read_text("utf-8")):
            found.setdefault(word, name)
    return dict(sorted(found.items()))


def tables() -> Items:
    """Each table of a `ponos.db` and a `vault.db` made here, with its columns."""
    import sqlite3

    from ponos import db, vault_store

    with tempfile.TemporaryDirectory() as folder:
        board = db.open_at(Path(folder) / "ponos.db")
        vault = sqlite3.connect(":memory:")
        vault.executescript(vault_store.SCHEMA)
        found: Items = {}
        for file, connection in (("ponos.db", board), ("vault.db", vault)):
            for (name,) in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
                " AND name NOT LIKE 'sqlite_%' ORDER BY name"
            ).fetchall():
                columns = connection.execute(f"PRAGMA table_info({name})").fetchall()
                found[f"{file} : {name}"] = ", ".join(column[1] for column in columns)
            connection.close()
    return found


# The lists of the page: the marker each stands under, its two columns, its source.
LISTS: dict[str, tuple[str, str, Callable[[], Items]]] = {
    "modules": ("Module", "Ce qu'il fait, dit par lui-même", modules),
    "scripts": ("Script", "Ce qu'il fait, dit par lui-même", scripts),
    "routes": ("Route", "Fonction → réponse", routes),
    "tools": ("Outil", "Champs (* : requis)", tools),
    "commands": ("Commande", "Arguments", commands),
    "settings": ("Clé", "Type", settings),
    "variables": ("Variable", "Lue par", variables),
    "tables": ("Table", "Colonnes", tables),
    "suites": ("Suite", "Taille", suites),
}

_BLOCK = r"(<!-- parity:{} -->\n).*?(<!-- /parity -->)"


def rows(page: str, name: str) -> dict[str, Kept]:
    """What the page says of each item of a list."""
    block = re.search(_BLOCK.format(name), page, re.DOTALL)
    found: dict[str, Kept] = {}
    for line in (block.group(0) if block else "").splitlines():
        cells = [cell.strip() for cell in re.split(r"(?<!\\)\|", line)[1:-1]]
        if len(cells) == 6 and cells[0].startswith("`"):
            found[cells[0].strip("`")] = (cells[2], cells[3], cells[4], cells[5])
    return found


def drawn(page: str, name: str, items: Items) -> str:
    """The page with one list brought up to `items`, what was written beside each kept."""
    kept = rows(page, name)
    first, second, _ = LISTS[name]
    lines = [HEAD.format(first, second)]
    for item, said in items.items():
        cells = (f"`{item}`", said.replace("|", "\\|"), *kept.get(item, (TODO, "", "", "")))
        lines.append(f"| {' | '.join(cells)} |".replace("|  |", "| |").replace("|  |", "| |"))
    text = "\n".join(lines) + "\n"
    return re.sub(
        _BLOCK.format(name), lambda m: m.group(1) + text + m.group(2), page, flags=re.DOTALL
    )


def tally(page: str) -> str:
    """The page with its count of what is ported, list by list."""
    lines = ["| Liste | Lignes | Portées | Ne se portent pas |", "| --- | --- | --- | --- |"]
    for name in LISTS:
        states = [state for state, *_ in rows(page, name).values()]
        without = sum(state not in (TODO, DONE, "en cours") for state in states)
        lines.append(f"| {name} | {len(states)} | {states.count(DONE)} | {without} |")
    text = "\n".join(lines) + "\n"
    return re.sub(
        _BLOCK.format("tally"), lambda m: m.group(1) + text + m.group(2), page, flags=re.DOTALL
    )


def differences(before: str, after: str) -> Iterator[str]:
    for name in LISTS:
        old, new = rows(before, name), rows(after, name)
        yield from (f"{name}: + {item}" for item in new if item not in old)
        yield from (f"{name}: - {item}" for item in old if item not in new)


def moved(page: str) -> Iterator[str]:
    """The ported files whose Python has commits the port has not seen."""
    for name in ("modules", "scripts", "suites"):
        for item, (state, _, commit, _) in rows(page, name).items():
            commit = commit.strip("`")
            if state != DONE or not commit:
                continue
            log = subprocess.run(
                ["git", "log", "--oneline", f"{commit}..HEAD", "--", item],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=True,
            ).stdout
            yield from (f"{item}: {line}" for line in log.splitlines())


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").partition("\n")[0])
    parser.add_argument("--check", action="store_true", help="say what differs, change nothing")
    parser.add_argument("--moved", action="store_true", help="what was ported and changed since")
    asked = parser.parse_args()
    page = PARITY.read_text(encoding="utf-8")
    if asked.moved:
        said = list(moved(page))
    else:
        after = page
        for name, (_, _, source) in LISTS.items():
            after = drawn(after, name, source())
        after = tally(after)
        said = list(differences(page, after))
        if not asked.check:
            PARITY.write_text(after, encoding="utf-8")
        elif after != page and not said:
            said = ["the lists say the same items in other words: run scripts/parity.py"]
    print("\n".join(said) or "nothing to say")
    return 1 if said and (asked.check or asked.moved) else 0


if __name__ == "__main__":
    raise SystemExit(main())
