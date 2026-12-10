"""Ponos moved whole to another machine — a laptop to a server, and back.

`ponos export` is what a person carries to a drawer or hands to somebody: by
category, merged on arrival, and never a secret (see transfer.py). Moving the
one installation that runs your tickets is another thing. Nothing is to be
chosen and nothing merged: the machine that arrives must be the one that left,
its vault included — the tokens of the channels, the keys the projects are
given —, or the first morning on the server is spent typing them again. So a
migration is not an export with more ticked: it is **the files themselves**,
`ponos.db` and `vault.db` copied by SQLite while nobody writes them, the vault's
key beside them, the files the pages and the library carried, and
`config.toml`. One `.tar.gz`, private from its first byte, that holds every
secret: it is carried and deleted, not kept.

**What stays behind is what the other machine makes again.** The clones are
cloned again from GitHub by the first ticket that needs one (projects.py); the
logs, the runs' scratch, the caches are this machine's. The worktrees are the
one thing that could hold work nobody pushed — a blocked ticket's diff — so
`check` lists those, and the export says so, rather than carrying them.

**Only between two quiet machines.** The export refuses while a session runs or
the daemon holds its place: a ticket half done on the laptop would be half done
on neither. The import refuses while the daemon or the console of the machine it
writes to is up, since both hold `ponos.db` open; and it leaves Ponos *paused*,
so that nothing starts before somebody has looked — one instance working at a
time, and the person decides when the second one starts.

**Some of the configuration belongs to the machine.** Where the clones live,
what the console listens on and is reached at, the extras its environment is
built with, its desktop and its browser profiles: those keep the values of the
machine the archive arrives on. A project's `path` that leads to no repository
there, while the project names its GitHub repository, is dropped — the clone
will be made under `workspace_root`, and a path pointing nowhere would only be
reported as stale at every ticket. One without a GitHub repository keeps it:
that clone has to be copied by hand, and `check` says which.

**What replaced is kept.** Everything the import overwrites is first moved into
`before-migration-<moment>/` in the state directory, so an import is undone by
moving it back; and going back to the first machine is the same two commands
the other way round.
"""

from __future__ import annotations

import io
import json
import os
import re
import shutil
import socket
import sqlite3
import tarfile
import tempfile
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from . import __version__, db, disk, git, pause, schedules, state, vault_store
from . import config as config_module

KIND = "ponos-migration"
FORMAT = 1

MANIFEST = "manifest.json"
DATABASE = "ponos.db"
VAULT = "vault.db"
KEY = "vault.key"
CONFIG = "config.toml"
# Beside the databases in the state directory, carried as they are.
FOLDERS = ("page-files", "library", "images")
FILES = ("channels.json",)

# What belongs to the machine rather than to the person: kept from the one the
# archive arrives on, whatever the archive says — see the module's docstring.
MACHINE_KEYS = (
    ("runner", "workspace_root"),
    ("web", "host"),
    ("web", "port"),
    ("web", "url"),
    ("install", "extras"),
)
MACHINE_TABLES = ("machine", "browsers")

# The names a ticket's text used for the browsers before Playwright MCP: Claude
# in Chrome, its tools, and the deviceId it chose a Chrome by. A recurrence, a
# context page or a skill that still says one of them sends a session after a
# browser the server does not have.
OUTDATED = re.compile(
    r"device[ _-]?id|claude[ -]in[ -]chrome|mcp__claude-in-chrome"
    r"|list_connected_browsers|select_browser|switch_browser|navigateurs-chrome"
    r"|google-chrome(?:-stable)?",
    re.IGNORECASE,
)

# The page properties a project says its clone and its repository with.
_PATHS = ("Path", "path")
_REPOSITORIES = ("github", "Repository", "repo")


class MigrationError(Exception):
    """A migration that cannot be made — said in words a person can act on."""


def filename(moment: datetime | None = None) -> str:
    return f"ponos-migration-{(moment or datetime.now(UTC)).strftime('%Y-%m-%d-%H%M')}.tar.gz"


# -- what stands in the way ------------------------------------------------------


@dataclass
class Worktree:
    path: Path
    branch: str
    # "clean", "uncommitted" (changes not committed), "unpushed" (commits no
    # remote has) or "unreadable".
    state: str

    @property
    def unsaved(self) -> bool:
        return self.state != "clean"


def worktrees() -> list[Worktree]:
    """The tickets' worktrees on this machine, and whether one holds work nobody pushed."""
    root = config_module.state_dir() / "worktrees"
    try:
        folders = sorted(path for path in root.iterdir() if path.is_dir())
    except OSError:
        return []
    found: list[Worktree] = []
    for folder in folders:
        branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], folder, timeout=30)
        status = git.git(["status", "--porcelain"], folder, timeout=60)
        ahead = git.git(["rev-list", "--count", "HEAD", "--not", "--remotes"], folder, timeout=60)
        if not (branch.ok and status.ok and ahead.ok):
            found.append(Worktree(folder, "", "unreadable"))
        elif status.out:
            found.append(Worktree(folder, branch.out, "uncommitted"))
        elif ahead.out.strip() not in ("", "0"):
            found.append(Worktree(folder, branch.out, "unpushed"))
        else:
            found.append(Worktree(folder, branch.out, "clean"))
    return found


def daemon() -> int:
    """The pid of the daemon holding its place on this machine, 0 when none does."""
    return int(state.scheduler().get("pid") or 0)


def console_answers(port: int) -> bool:
    """Whether a console listens on this machine's port — and so holds `ponos.db` open."""
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except OSError:
        return False


def blockers(running: Iterable[str]) -> list[str]:
    """What stops an export now, one sentence each; empty when nothing does."""
    found = [f"a session is running: {label}" for label in running]
    pid = daemon()
    if pid:
        found.append(
            f"the daemon is running (pid {pid}): `ponos service off` here, "
            "`supervisorctl stop daemon` in the container"
        )
    return found


# -- what to look at again on the other side ---------------------------------------


@dataclass
class Recurrence:
    title: str
    cadence: str
    day: str
    at: str
    active: bool
    outdated: list[str] = field(default_factory=list)


@dataclass
class Mention:
    """A page, a skill or a memory that still names the browsers of before."""

    kind: str
    title: str
    words: list[str]


def _words(text: str) -> list[str]:
    return sorted({match.group(0).lower() for match in OUTDATED.finditer(text)})


def _properties(raw: object) -> dict[str, Any]:
    try:
        said = json.loads(str(raw or "{}"))
    except json.JSONDecodeError:
        return {}
    return said if isinstance(said, dict) else {}


def _text(value: object) -> str:
    if isinstance(value, (bytes, memoryview)):
        return bytes(value).decode("utf-8", errors="replace")
    return str(value or "")


def recurrences(connection: sqlite3.Connection) -> list[Recurrence]:
    """Every recurrence, with its hour and what in its mission names the browsers of before."""
    names = config_module.PROPERTIES
    found: list[Recurrence] = []
    for title, properties, body in connection.execute(
        "SELECT title, properties, body FROM board_pages"
        " WHERE collection = 'schedules' AND trashed = 0 ORDER BY title"
    ):
        said = _properties(properties)
        found.append(
            Recurrence(
                title=str(title or ""),
                cadence=str(said.get(names["cadence"]) or ""),
                day=str(said.get(names["day"]) or ""),
                at=str(said.get(names["at"]) or ""),
                active=bool(said.get(names["active"])),
                outdated=_words(f"{_text(body)}\n{_text(said.get(names['on']))}"),
            )
        )
    return found


def mentions(connection: sqlite3.Connection) -> list[Mention]:
    """The context, the agents, the skills and the memories that name the browsers of before."""
    found: list[Mention] = []
    for collection, title, body in connection.execute(
        "SELECT collection, title, body FROM board_pages"
        " WHERE collection IN ('context', 'agents', 'projects', 'goals') AND trashed = 0"
        " ORDER BY collection, title"
    ):
        words = _words(_text(body))
        if words:
            found.append(Mention(str(collection), str(title or ""), words))
    skills: dict[str, list[str]] = {}
    for name, content in connection.execute(
        "SELECT skills.name, skill_files.content FROM skill_files"
        " JOIN skills ON skills.id = skill_files.skill ORDER BY skills.name"
    ):
        skills.setdefault(str(name), []).extend(_words(_text(content)))
    found += [Mention("skill", name, sorted(set(words))) for name, words in skills.items() if words]
    for text, status in connection.execute("SELECT text, status FROM memories ORDER BY id"):
        words = _words(_text(text))
        if words and status != "rejected":
            found.append(Mention("memory", _text(text)[:80], words))
    return found


def unclonable(connection: sqlite3.Connection) -> list[tuple[str, str]]:
    """(project, path) for the projects whose clone GitHub cannot give back: copied by hand."""
    found: list[tuple[str, str]] = []
    for title, properties in connection.execute(
        "SELECT title, properties FROM board_pages"
        " WHERE collection = 'projects' AND trashed = 0 ORDER BY title"
    ):
        said = _properties(properties)
        path = next((str(said[name]) for name in _PATHS if said.get(name)), "")
        if path and not any(said.get(name) for name in _REPOSITORIES):
            found.append((str(title or ""), path))
    return found


# -- export ------------------------------------------------------------------------


def _copy_database(source: Path | None, target: Path) -> None:
    """A copy SQLite makes of itself — whole, whatever is still in its `-wal`."""
    os.close(os.open(target, os.O_CREAT | os.O_RDWR | os.O_TRUNC, 0o600))
    copy = sqlite3.connect(target)
    try:
        if source is None:
            db.connect().backup(copy)
        else:
            original = sqlite3.connect(f"file:{source}?mode=ro", uri=True)
            try:
                original.backup(copy)
            finally:
                original.close()
    finally:
        copy.close()


def pack(target: Path, running: Iterable[str] = ()) -> dict[str, Any]:
    """Write this Ponos, whole, to `target` — refused while anything could still write it."""
    stopped = blockers(running)
    if stopped:
        raise MigrationError("; ".join(stopped))
    home = config_module.state_dir()
    try:
        key = vault_store.master_key() if vault_store.path().exists() else None
    except vault_store.VaultStoreError as error:
        raise MigrationError(f"the vault's key cannot be read: {error}") from error
    if vault_store.path().exists() and key is None:
        raise MigrationError("the vault has no key on this machine: it could not be opened there")
    with db.transaction(immediate=False) as connection:
        counts = {
            table: int(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
            for table in ("tickets", "board_pages", "memories", "skills")
        }
    manifest: dict[str, Any] = {
        "kind": KIND,
        "format": FORMAT,
        "ponos": __version__,
        "created": datetime.now(UTC).isoformat(timespec="seconds"),
        "timezone": schedules.timezone_name(),
        "counts": counts,
        "carried": [],
    }
    scratch = Path(tempfile.mkdtemp(prefix=".migration-", dir=disk.private_dir(home)))
    writing = target.with_name(f".{target.name}.{os.getpid()}")
    try:
        _copy_database(None, scratch / DATABASE)
        members: list[tuple[Path, str]] = [(scratch / DATABASE, DATABASE)]
        if vault_store.path().exists():
            _copy_database(vault_store.path(), scratch / VAULT)
            members.append((scratch / VAULT, VAULT))
        members += [(home / name, name) for name in (*FOLDERS, *FILES) if (home / name).exists()]
        if config_module.config_path().exists():
            members.append((config_module.config_path(), CONFIG))
        manifest["carried"] = [name for _, name in members] + ([KEY] if key else [])
        with (
            open(writing, "wb", opener=disk.opener()) as handle,
            tarfile.open(fileobj=handle, mode="w:gz") as archive,
        ):
            _add_bytes(
                archive, MANIFEST, json.dumps(manifest, ensure_ascii=False, indent=2).encode()
            )
            if key:
                _add_bytes(archive, KEY, vault_store.encoded(vault_store.Key(key, "", "")).encode())
            for path, name in members:
                archive.add(path, arcname=name, recursive=True)
        os.replace(writing, target)
    except (OSError, sqlite3.Error, tarfile.TarError) as error:
        raise MigrationError(f"cannot write {target}: {error}") from error
    finally:
        writing.unlink(missing_ok=True)
        shutil.rmtree(scratch, ignore_errors=True)
    return manifest


def _add_bytes(archive: tarfile.TarFile, name: str, data: bytes) -> None:
    info = tarfile.TarInfo(name)
    info.size = len(data)
    info.mode = 0o600
    info.mtime = int(datetime.now(UTC).timestamp())
    archive.addfile(info, io.BytesIO(data))


# -- import ------------------------------------------------------------------------


def _allowed(name: str) -> bool:
    parts = Path(name).parts
    if not parts or name.startswith("/") or ".." in parts:
        return False
    if len(parts) == 1:
        return parts[0] in (MANIFEST, DATABASE, VAULT, KEY, CONFIG, *FOLDERS, *FILES)
    return parts[0] in FOLDERS


def _extract(archive: tarfile.TarFile, into: Path) -> None:
    """Every member written under `into`, refused unless it is one a migration writes."""
    for member in archive.getmembers():
        if not _allowed(member.name) or not (member.isfile() or member.isdir()):
            raise MigrationError(f"the archive holds {member.name}, which no migration writes")
        target = into / member.name
        if member.isdir():
            disk.private_dir(target)
            continue
        disk.private_dir(target.parent)
        extracted = archive.extractfile(member)
        if extracted is None:
            raise MigrationError(f"{member.name} cannot be read from the archive")
        with extracted, open(target, "wb", opener=disk.opener()) as handle:
            shutil.copyfileobj(extracted, handle)


def _unpacked(source: Path, into: Path) -> dict[str, Any]:
    """The archive's files under `into`, checked one by one; its manifest."""
    try:
        with tarfile.open(source, mode="r:gz") as archive:
            _extract(archive, into)
    except (OSError, tarfile.TarError) as error:
        raise MigrationError(f"{source} cannot be read as a migration archive: {error}") from error
    try:
        manifest = json.loads((into / MANIFEST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise MigrationError(
            f"{source} has no manifest: it is not an archive of `ponos migrate export`"
        ) from None
    if not isinstance(manifest, dict) or manifest.get("kind") != KIND:
        raise MigrationError(f"{source} is not an archive of `ponos migrate export`")
    if not isinstance(manifest.get("format"), int) or manifest["format"] > FORMAT:
        raise MigrationError(
            f"this archive was written by Ponos {manifest.get('ponos', '?')}, in a format this "
            f"Ponos ({__version__}) does not read — update it, then import again"
        )
    if not (into / DATABASE).exists():
        raise MigrationError("the archive holds no ponos.db")
    return manifest


def _paths_dropped(connection: sqlite3.Connection) -> list[str]:
    """Forget the clones' paths that lead nowhere here, for projects GitHub can clone again."""
    dropped: list[str] = []
    rows = connection.execute(
        "SELECT id, title, properties FROM board_pages WHERE collection = 'projects'"
    ).fetchall()
    repositories: dict[str, bool] = {}
    for identifier, title, properties in rows:
        said = _properties(properties)
        cloned = any(said.get(name) for name in _REPOSITORIES)
        repositories[str(identifier)] = cloned
        stale = [
            name
            for name in _PATHS
            if said.get(name) and not git.is_repo(Path(str(said[name])).expanduser())
        ]
        if cloned and stale:
            for name in stale:
                said.pop(name)
            connection.execute(
                "UPDATE board_pages SET properties = ? WHERE id = ?",
                (json.dumps(said, ensure_ascii=False), identifier),
            )
            dropped.append(str(title or identifier))
    for project, name, settings in connection.execute(
        "SELECT project, name, settings FROM project_settings"
    ).fetchall():
        said = _properties(settings)
        path = said.get("path")
        if (
            isinstance(path, str)
            and path
            and repositories.get(str(project))
            and not git.is_repo(Path(path).expanduser())
        ):
            said.pop("path")
            connection.execute(
                "UPDATE project_settings SET settings = ? WHERE project = ?",
                (json.dumps(said, ensure_ascii=False), project),
            )
            if str(name or project) not in dropped:
                dropped.append(str(name or project))
    return dropped


def _machine_changes(
    arriving: dict[str, Any], here: dict[str, Any]
) -> list[tuple[str, str, object]]:
    """The edits that give the arriving configuration this machine's own keys back."""

    def value(raw: dict[str, Any], table: str, key: str) -> object:
        section: Any = raw
        for part in table.split("."):
            section = section.get(part) if isinstance(section, dict) else None
        return section.get(key) if isinstance(section, dict) else None

    def leaves(raw: dict[str, Any], table: str) -> list[tuple[str, str, object]]:
        section = raw.get(table)
        if not isinstance(section, dict):
            return []
        found: list[tuple[str, str, object]] = []
        for key, held in section.items():
            if isinstance(held, dict):
                found += [(f"{table}.{key}", inner, kept) for inner, kept in held.items()]
            else:
                found.append((table, str(key), held))
        return found

    changes: list[tuple[str, str, object]] = []
    for table, key in MACHINE_KEYS:
        mine = value(here, table, key)
        if mine != value(arriving, table, key):
            changes.append((table, key, mine))
    for table in MACHINE_TABLES:
        mine = leaves(here, table)
        named = {(where, key) for where, key, _ in mine}
        changes += [
            (where, key, None)
            for where, key, _ in leaves(arriving, table)
            if (where, key) not in named
        ]
        changes += [
            (where, key, kept) for where, key, kept in mine if value(arriving, where, key) != kept
        ]
    return changes


def _configuration(staged: Path) -> None:
    """The arriving `config.toml`, given this machine's own keys back, in its place."""
    path = config_module.config_path()
    here = config_module.read_raw(path) if path.exists() else {}
    arriving = staged.read_text(encoding="utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    writing = path.with_name(f".{path.name}.migrating")
    disk.write_private(writing, arriving)
    try:
        if here:
            config_module.edit(writing, _machine_changes(config_module.read_raw(writing), here))
        os.replace(writing, path)
    finally:
        writing.unlink(missing_ok=True)
        writing.with_name(f"{writing.name}.bak").unlink(missing_ok=True)


def unpack(source: Path, *, apply: bool = False, port: int = 0) -> dict[str, Any]:
    """Bring an archive of `pack` in, in place of this Ponos — or, without `apply`, say how it would go."""
    home = disk.private_dir(config_module.state_dir())
    if apply:
        pid = daemon()
        if pid:
            raise MigrationError(
                f"the daemon is running here (pid {pid}): `ponos service off`, or "
                "`supervisorctl stop daemon console` in the container, then import again"
            )
        if port and console_answers(port):
            raise MigrationError(
                f"a console answers on port {port} here and holds ponos.db open: stop it "
                "(`ponos service off`, or `supervisorctl stop console` in the container), then import again"
            )
    staging = Path(tempfile.mkdtemp(prefix=".migration-", dir=home))
    try:
        manifest = _unpacked(source, staging)
        db.close()
        try:
            connection = db.open_at(staging / DATABASE)
        except db.DatabaseError as error:
            raise MigrationError(
                f"the archive's ponos.db cannot be opened here: {error}"
            ) from error
        try:
            connection.execute("BEGIN IMMEDIATE")
            dropped = _paths_dropped(connection)
            connection.execute("COMMIT")
            found = recurrences(connection)
            named = mentions(connection)
            by_hand = unclonable(connection)
            counts = {
                table: int(connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
                for table in ("tickets", "board_pages", "memories", "skills")
            }
        finally:
            connection.close()
        key = (
            (staging / KEY).read_text(encoding="utf-8").strip() if (staging / KEY).exists() else ""
        )
        try:
            key_where = vault_store.adopt_key(vault_store.decoded(key), apply=False) if key else ""
        except vault_store.VaultStoreError as error:
            raise MigrationError(str(error)) from error
        kept = ""
        if apply:
            kept = str(_swap(staging, home))
            if key:
                vault_store.adopt_key(vault_store.decoded(key))
            if (staging / CONFIG).exists():
                try:
                    _configuration(staging / CONFIG)
                except (config_module.ConfigError, OSError) as error:
                    shutil.copy2(staging / CONFIG, Path(kept) / f"{CONFIG}.arriving")
                    raise MigrationError(
                        f"everything is in place but config.toml, which was refused: {error} — "
                        f"the arriving one is {Path(kept) / f'{CONFIG}.arriving'}"
                    ) from error
            pause.begin(pause.DRAIN, by="migration")
        timezone = schedules.timezone_name()
        return {
            "applied": apply,
            "ponos": str(manifest.get("ponos") or ""),
            "created": str(manifest.get("created") or ""),
            "counts": counts,
            "timezone": {"archive": str(manifest.get("timezone") or ""), "here": timezone},
            "paths_dropped": dropped,
            "by_hand": by_hand,
            "recurrences": found,
            "mentions": named,
            "key": key_where,
            "kept": kept,
        }
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def _swap(staging: Path, home: Path) -> Path:
    """Move what is here aside, then the archive's files into their places; where the old ones went."""
    aside = disk.private_dir(
        home / f"before-migration-{datetime.now(UTC).strftime('%Y%m%d-%H%M%S')}"
    )
    names = [
        DATABASE,
        f"{DATABASE}-wal",
        f"{DATABASE}-shm",
        VAULT,
        f"{VAULT}-wal",
        f"{VAULT}-shm",
        *FOLDERS,
        *FILES,
    ]
    for name in names:
        if (home / name).exists():
            os.replace(home / name, aside / name)
    if config_module.config_path().exists():
        shutil.copy2(config_module.config_path(), aside / CONFIG)
    if vault_store.key_path().exists():
        shutil.copy2(vault_store.key_path(), aside / KEY)
    for name in (DATABASE, VAULT, *FOLDERS, *FILES):
        if (staging / name).exists():
            os.replace(staging / name, home / name)
    return aside
