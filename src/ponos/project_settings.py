"""What a project decides for itself, over what `config.toml` decides for all.

The configuration is one file for every project, and some decisions are not
the same on every project: merging unread is a convenience on a project of
your own and a mistake on a client's. So a project may hold its own answer to
a setting, and the runner reads that one first — the project's when it has
one, the file's otherwise. A project that says nothing behaves exactly as it
did before there were project settings at all.

**Here, not on the board.** A setting of Ponos's is not something to add a
column to somebody's database for, nor something a board should
have to carry in its pages. It lives in `ponos.db`, beside what the
runner keeps about its own work — see migration 16 in db.py — and survives a
restart the way the history does.

**One switch says whether the project decides at all.** Owning a setting is a
decision of its own, apart from what the setting says: a project that has its
own automatic validation with every type off is a project that wants every
ticket read, whatever the file says tomorrow. So "its own" is the presence of
the entry, and the values inside it are taken as they are — never merged with
the file's, which would turn a switch left off into "whatever the file says".

**A database that cannot be read validates nothing.** Every other note the
runner keeps for itself falls back on "as if it were not there"; this one
cannot, because a project that asked to be read would then be merged on the
strength of the global switch. Not validating is the side a mistake can be
undone from: the ticket waits in review, as it would have without any setting.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from . import db, planning, tickets
from . import diagnostic as diagnostic_module
from . import preview as preview_module
from .config import BROWSERS, Config
from .kinds import KINDS

# The keys a project may hold: one JSON object, the settings beside each other.
VALIDATION = "validation"
# Whether ideas are found for it on a schedule, against what the file says for
# all — see idea_schedule.py. A boolean: absent, the file decides.
IDEAS = "ideas"
# Its local CI before the pull request — see local_ci.py: `enabled`, a boolean
# when the project says its own word against `runner.local_ci`, and `command`,
# what runs it. Either may be absent.
LOCAL_CI = "local_ci"
# Whether its branches are read by a self-review before their pull request —
# see review.py. A boolean: absent, `runner.self_review` decides.
SELF_REVIEW = "self_review"
# The shell command run in each fresh worktree before its session — see
# worktree_setup.py. A string: absent, the repository's `.ponos/setup.sh` if it
# has one.
SETUP = "setup"
# What is started to photograph the project's pages before and after a ticket —
# see preview.py: `command`, `url` and `pages`. Absent, nothing is ever started.
PREVIEW = "preview"
# When its tickets are ticked « Plan d'abord » by themselves — see planning.py:
# `priority`, the lowest score planned first, and `subtypes`. Absent, none is.
PLAN = "plan"
# The browser its external tickets act in — see browser.py: "ponos" or
# "chrome". Absent, `browser.default` decides.
BROWSER = "browser"
# What its diagnostics may reach, and where their fix tickets land — see
# diagnostic.py: `mcp`, `hosts`, `urls` and `ready`. Absent, nothing beyond the
# repository and Ponos, and fix tickets in the drafts.
DIAGNOSTIC = "diagnostic"
# Where its repository is on this machine — see projects.py: a string. Absent,
# the page's `path` property.
PATH = "path"
# The keys the vault gives its sessions — see vault.py: `{VARIABLE: item}`.
VAULT = "vault"


def key(project: str) -> str:
    """A project's page id as the table keys it: no dashes, lower case."""
    return project.replace("-", "").strip().lower()


def _read(project: str) -> dict[str, Any]:
    with db.transaction(immediate=False) as connection:
        row = connection.execute(
            "SELECT settings FROM project_settings WHERE project = ?", (key(project),)
        ).fetchone()
    if not row:
        return {}
    try:
        settings = json.loads(row[0] or "{}")
    except ValueError:
        return {}
    return settings if isinstance(settings, dict) else {}


def validation(project: str) -> dict[str, bool] | None:
    """The project's own automatic validation, type by type — or None, the file's.

    Raises `db.ERRORS` when the database cannot be read: the caller decides
    which side to fall on, and the runner falls on not validating.
    """
    if not key(project):
        return None
    own = _read(project).get(VALIDATION)
    if not isinstance(own, dict):
        return None
    return {kind: bool(own.get(kind, False)) for kind in KINDS}


def set_validation(project: str, name: str, values: dict[str, bool] | None) -> None:
    """Give a project its own automatic validation, or hand it back to the file (None)."""

    def change(settings: dict[str, Any]) -> None:
        if values is None:
            settings.pop(VALIDATION, None)
        else:
            settings[VALIDATION] = {kind: bool(values.get(kind, False)) for kind in KINDS}

    _write(project, name, change)


def ideas(project: str) -> bool | None:
    """Whether ideas are found for the project on a schedule, if it says — None, the file's word."""
    if not key(project):
        return None
    own = _read(project).get(IDEAS)
    return own if isinstance(own, bool) else None


def set_ideas(project: str, name: str, value: bool | None) -> None:
    """Say yes or no for the project, or hand the question back to the file (None)."""

    def change(settings: dict[str, Any]) -> None:
        if value is None:
            settings.pop(IDEAS, None)
        else:
            settings[IDEAS] = value

    _write(project, name, change)


def every_ideas() -> dict[str, bool]:
    """What each project that says its own word about ideas says, by project id."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute("SELECT project, settings FROM project_settings").fetchall()
    except db.ERRORS:
        return {}
    said: dict[str, bool] = {}
    for project, settings in rows:
        try:
            held = json.loads(settings or "{}")
        except ValueError:
            continue
        if isinstance(held, dict) and isinstance(held.get(IDEAS), bool):
            said[str(project)] = held[IDEAS]
    return said


def local_ci(project: str) -> dict[str, Any]:
    """The project's own word on its local CI: `enabled` (bool or None, the file's) and `command`.

    Nothing readable is a project that said nothing: the file's switch, and no
    command — the side that changes nothing from what the runner did before.
    """
    own: object = None
    if key(project):
        try:
            own = _read(project).get(LOCAL_CI)
        except db.ERRORS:
            own = None
    held = own if isinstance(own, dict) else {}
    enabled = held.get("enabled")
    command = held.get("command")
    return {
        "enabled": enabled if isinstance(enabled, bool) else None,
        "command": command.strip() if isinstance(command, str) else "",
    }


def set_local_ci(project: str, name: str, enabled: bool | None, command: str) -> None:
    """Say yes or no for the project (None hands it back to the file), and what runs its CI."""

    def change(settings: dict[str, Any]) -> None:
        held: dict[str, Any] = {}
        if enabled is not None:
            held["enabled"] = enabled
        if command.strip():
            held["command"] = command.strip()
        if held:
            settings[LOCAL_CI] = held
        else:
            settings.pop(LOCAL_CI, None)

    _write(project, name, change)


def self_review(project: str) -> bool | None:
    """Whether the project's branches are reviewed before their pull request — None, the file's.

    Nothing readable is a project that said nothing: the file's switch, the
    side that changes nothing from what the runner does for every project.
    """
    if not key(project):
        return None
    try:
        own = _read(project).get(SELF_REVIEW)
    except db.ERRORS:
        return None
    return own if isinstance(own, bool) else None


def set_self_review(project: str, name: str, value: bool | None) -> None:
    """Say yes or no for the project, or hand the question back to the file (None)."""

    def change(settings: dict[str, Any]) -> None:
        if value is None:
            settings.pop(SELF_REVIEW, None)
        else:
            settings[SELF_REVIEW] = value

    _write(project, name, change)


def browser(project: str) -> str | None:
    """The browser the project's external tickets use, if it says — None, the file's word."""
    if not key(project):
        return None
    try:
        own = _read(project).get(BROWSER)
    except db.ERRORS:
        return None
    return own if own in BROWSERS else None


def set_browser(project: str, name: str, value: str | None) -> None:
    """Name the project's browser, or hand the choice back to the file (None)."""
    if value is not None and value not in BROWSERS:
        raise ValueError(f"a browser is one of {', '.join(BROWSERS)}")

    def change(settings: dict[str, Any]) -> None:
        if value is None:
            settings.pop(BROWSER, None)
        else:
            settings[BROWSER] = value

    _write(project, name, change)


def path(project: str) -> str:
    """Where the project's repository is, by its own word — "" when it says none."""
    if not key(project):
        return ""
    try:
        own = _read(project).get(PATH)
    except db.ERRORS:
        return ""
    return own.strip() if isinstance(own, str) else ""


def set_path(project: str, name: str, value: str) -> None:
    """Say where the project's repository is, or hand it back to the file (empty)."""

    def change(settings: dict[str, Any]) -> None:
        if value.strip():
            settings[PATH] = value.strip()
        else:
            settings.pop(PATH, None)

    _write(project, name, change)


def vault(project: str) -> dict[str, str]:
    """The keys the project's sessions are given, `{VARIABLE: item}` — empty when it says none."""
    if not key(project):
        return {}
    try:
        own = _read(project).get(VAULT)
    except db.ERRORS:
        return {}
    if not isinstance(own, dict):
        return {}
    return {str(name): str(item) for name, item in own.items() if str(name) and str(item)}


def set_vault(project: str, name: str, entries: dict[str, str]) -> None:
    """Give the project's sessions these keys (replacing its own), or none (empty)."""

    def change(settings: dict[str, Any]) -> None:
        kept = {
            variable.strip(): item.strip()
            for variable, item in entries.items()
            if variable.strip() and item.strip()
        }
        if kept:
            settings[VAULT] = kept
        else:
            settings.pop(VAULT, None)

    _write(project, name, change)


def every_vault() -> dict[str, dict[str, str]]:
    """What each project that grants keys of its own grants, by project name as saved."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT project, name, settings FROM project_settings ORDER BY name COLLATE NOCASE"
            ).fetchall()
    except db.ERRORS:
        return {}
    granted: dict[str, dict[str, str]] = {}
    for project, name, _ in rows:
        entries = vault(str(project))
        if entries:
            granted[str(name)] = entries
    return granted


def setup(project: str) -> str:
    """The command the project runs in a fresh worktree, "" when it has none of its own.

    Nothing readable is a project that said nothing: no command, and the
    repository's own `.ponos/setup.sh` — the side that changes nothing from
    what the runner did before.
    """
    if not key(project):
        return ""
    try:
        own = _read(project).get(SETUP)
    except db.ERRORS:
        return ""
    return own.strip() if isinstance(own, str) else ""


def set_setup(project: str, name: str, command: str) -> None:
    """Give the project a command to prepare its worktrees with, or none (empty)."""

    def change(settings: dict[str, Any]) -> None:
        if command.strip():
            settings[SETUP] = command.strip()
        else:
            settings.pop(SETUP, None)

    _write(project, name, change)


def preview(project: str) -> preview_module.Setting:
    """The project's preview, or an empty one — and an empty one starts nothing."""
    if not key(project):
        return preview_module.Setting()
    try:
        return preview_module.parse(_read(project).get(PREVIEW))
    except db.ERRORS:
        return preview_module.Setting()


def set_preview(project: str, name: str, setting: preview_module.Setting) -> None:
    """Give the project a preview, or none (an empty setting)."""

    def change(settings: dict[str, Any]) -> None:
        if setting:
            settings[PREVIEW] = setting.as_dict()
        else:
            settings.pop(PREVIEW, None)

    _write(project, name, change)


def plan(project: str) -> planning.Rule:
    """The project's rule for « Plan d'abord », or an empty one — which ticks nothing."""
    if not key(project):
        return planning.Rule()
    try:
        return planning.rule(_read(project).get(PLAN))
    except db.ERRORS:
        return planning.Rule()


def set_plan(project: str, name: str, rule: planning.Rule) -> None:
    """Give the project a rule for « Plan d'abord », or none (an empty rule)."""

    def change(settings: dict[str, Any]) -> None:
        if rule:
            settings[PLAN] = rule.as_dict()
        else:
            settings.pop(PLAN, None)

    _write(project, name, change)


def diagnostic(project: str) -> diagnostic_module.Access:
    """What the project's diagnostics may reach — none, and drafts, when it says nothing.

    Nothing readable is a project that declared nothing: a diagnostic that
    reaches less than it could asks a question, which is the side to fall on.
    """
    if not key(project):
        return diagnostic_module.Access()
    try:
        return diagnostic_module.parse(_read(project).get(DIAGNOSTIC))
    except db.ERRORS:
        return diagnostic_module.Access()


def set_diagnostic(project: str, name: str, access: diagnostic_module.Access) -> None:
    """Give the project's diagnostics their accesses, or none (an empty one)."""

    def change(settings: dict[str, Any]) -> None:
        if access:
            settings[DIAGNOSTIC] = access.as_dict()
        else:
            settings.pop(DIAGNOSTIC, None)

    _write(project, name, change)


def _write(project: str, name: str, change: Callable[[dict[str, Any]], None]) -> None:
    """Change one project's settings object, and drop the row when nothing is left in it."""
    if not key(project):
        raise ValueError("only a project with a page can have settings of its own")
    with db.transaction() as connection:
        row = connection.execute(
            "SELECT settings FROM project_settings WHERE project = ?", (key(project),)
        ).fetchone()
        try:
            settings = json.loads(row[0]) if row else {}
        except ValueError:
            settings = {}
        if not isinstance(settings, dict):
            settings = {}
        change(settings)
        if settings:
            connection.execute(
                "INSERT INTO project_settings (project, name, settings) VALUES (?, ?, ?) "
                "ON CONFLICT (project) DO UPDATE SET name = excluded.name, settings = excluded.settings",
                (key(project), name, json.dumps(settings, sort_keys=True)),
            )
        else:
            connection.execute("DELETE FROM project_settings WHERE project = ?", (key(project),))


def owning_validation() -> list[dict[str, str]]:
    """The projects with their own automatic validation: their id and their name, as saved."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT project, name, settings FROM project_settings ORDER BY name COLLATE NOCASE"
            ).fetchall()
    except db.ERRORS:
        return []
    owning = []
    for project, name, settings in rows:
        try:
            held = json.loads(settings or "{}")
        except ValueError:
            continue
        if isinstance(held, dict) and isinstance(held.get(VALIDATION), dict):
            owning.append({"id": str(project), "name": str(name)})
    return owning


def owning_setup() -> list[dict[str, str]]:
    """The projects with a setup command of their own: their id, their name and the command."""
    try:
        with db.transaction(immediate=False) as connection:
            rows = connection.execute(
                "SELECT project, name, settings FROM project_settings ORDER BY name COLLATE NOCASE"
            ).fetchall()
    except db.ERRORS:
        return []
    owning = []
    for project, name, settings in rows:
        try:
            held = json.loads(settings or "{}")
        except ValueError:
            continue
        if isinstance(held, dict) and isinstance(held.get(SETUP), str) and held[SETUP].strip():
            owning.append({"id": str(project), "name": str(name), "command": held[SETUP].strip()})
    return owning


# What a ticket may say about its own validation, as `tickets.Record.validation`.
FORCED = "forced"
FREE = "free"
OVERRIDES = ("", FORCED, FREE)


def override(value: object) -> str:
    """What a ticket, or what makes one, says of its validation: "" (inherit), "forced" or "free"."""
    word = str(value or "").strip().lower()
    word = {"inherit": "", "inherited": "", "on": FORCED, "off": FREE}.get(word, word)
    if word not in OVERRIDES:
        raise ValueError(f"unknown validation “{value}”: inherit, forced or free")
    return word


def forced_validation(config: Config, kind: str, project: str, ticket: str = "") -> str:
    """Whose decision it is to validate a ticket of that type on that project.

    "ticket", "project" or "global" when it is validated without waiting for
    anybody — which of them said so is what the ticket's report says — and ""
    when it waits for its review. The ticket's own word first, read now so that
    a change made during its session is the one acted on; then the project's
    own switches when it has them, even against the file's, in either
    direction; the file's otherwise. The ticket's word is about its type only:
    it counts for the four types that may be forced, as the others never are.
    """
    if not kind:
        return ""
    try:
        record = tickets.get(ticket) if ticket else None
        if record is not None and record.validation == FORCED:
            return "ticket"
        if record is not None and record.validation == FREE:
            return ""
        own = validation(project)
    except db.ERRORS:
        return ""
    if own is not None:
        return "project" if own.get(kind, False) else ""
    return "global" if config.runner.forces_validation(kind) else ""
