"""`migration.py`: a whole Ponos carried to another machine, its vault included, and back."""

from __future__ import annotations

import contextlib
import io
import json
import os
import tarfile
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from support import case

from ponos import config as config_module
from ponos import db, migration, pause, vault, vault_store

PROJECT = "c" * 32
LOCAL = "d" * 32
SCHEDULE = "e" * 32
TICKET = "a" * 32
ENTRY = "entry-SECRET-value-42"
STAMP = "2026-11-01T09:00:00+00:00"


@contextlib.contextmanager
def another_machine(config: str = "") -> Iterator[Path]:
    """A Ponos of its own — state, configuration, vault key — for as long as the block lasts."""
    names = ("XDG_STATE_HOME", "XDG_CONFIG_HOME", "PONOS_CONFIG")
    previous = {name: os.environ.get(name) for name in names}
    db.close()
    os.environ["XDG_STATE_HOME"] = tempfile.mkdtemp()
    os.environ["XDG_CONFIG_HOME"] = tempfile.mkdtemp()
    os.environ.pop("PONOS_CONFIG", None)
    vault.forget()
    if config:
        path = config_module.config_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(config, encoding="utf-8")
    try:
        yield Path(os.environ["XDG_STATE_HOME"]) / "ponos"
    finally:
        db.close()
        vault.forget()
        for name, value in previous.items():
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value


def _fill(clone: Path) -> None:
    """A laptop's Ponos: projects, a recurrence of before, a ticket, a vault entry, a page's file."""
    path = config_module.config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        '[runner]\nworkspace_root = "/home/me/workspace"\nmax_concurrent = 7\n\n'
        '[web]\nurl = "https://laptop.ts.net"\n',
        encoding="utf-8",
    )
    vault_store.create("DEPLOY_KEY", "token", {"value": ENTRY}, [PROJECT])
    connection = db.connect()
    page = (
        "INSERT INTO board_pages (id, collection, title, properties, body, created, edited)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    connection.execute(
        page,
        (
            PROJECT,
            "projects",
            "Site",
            json.dumps({"path": str(clone), "github": "https://github.com/me/site"}),
            "",
            STAMP,
            STAMP,
        ),
    )
    connection.execute(
        page, (LOCAL, "projects", "Notes", json.dumps({"path": "/home/me/notes"}), "", STAMP, STAMP)
    )
    connection.execute(
        page,
        (
            SCHEDULE,
            "schedules",
            "LinkedIn",
            json.dumps({"Active": True, "Cadence": "Daily", "At": "11:30"}),
            "Open the Hermez Chrome (deviceId 27e5…) with select_browser.",
            STAMP,
            STAMP,
        ),
    )
    connection.execute(
        page, ("context", "context", "Context", "{}", "Use Claude in Chrome.", STAMP, STAMP)
    )
    connection.execute(
        "INSERT INTO project_settings (project, name, settings) VALUES (?, 'Site', ?)",
        (PROJECT, json.dumps({"path": str(clone)})),
    )
    connection.execute(
        "INSERT INTO tickets (id, title, project, status, mission, created_at, edited_at)"
        " VALUES (?, 'Ready one', ?, 'ready', 'do it', ?, ?)",
        (TICKET, PROJECT, STAMP, STAMP),
    )
    files = config_module.state_dir() / "page-files"
    files.mkdir(parents=True, exist_ok=True)
    (files / "block.png").write_bytes(b"\x89PNG picture")


def _packed(clone: Path) -> Path:
    _fill(clone)
    target = Path(tempfile.mkdtemp()) / "move.tar.gz"
    migration.pack(target)
    return target


def _one(sql: str, *args: Any) -> Any:
    return db.connect().execute(sql, args).fetchone()


SERVER = (
    '[runner]\nworkspace_root = "/workspace"\nmax_concurrent = 2\n\n'
    '[web]\nhost = "0.0.0.0"\n\n'
    '[browsers.cardona]\nidentity = "Salvador"\n'
)


@case
def a_machine_moved_whole_arrives_with_its_vault_its_files_and_paused(vault_home: Path) -> None:
    clone = Path(tempfile.mkdtemp())
    (clone / ".git").mkdir()
    archive = _packed(clone)
    assert archive.stat().st_mode & 0o077 == 0, "the archive holds every secret: private"
    clone.joinpath(".git").rmdir()  # the clone stays behind: the server has none yet

    with another_machine(SERVER) as home:
        said = migration.unpack(archive, apply=True)
        assert said["applied"] and said["kept"]
        assert _one("SELECT title, status FROM tickets WHERE id = ?", TICKET) == (
            "Ready one",
            "ready",
        )
        assert vault_store.read("DEPLOY_KEY") == ENTRY
        assert (home / "page-files" / "block.png").read_bytes() == b"\x89PNG picture"
        held = pause.current()
        assert held is not None and held.by == "migration"

        raw = config_module.read_raw(config_module.config_path())
        assert raw["runner"]["max_concurrent"] == 7, "the person's settings arrive"
        assert raw["runner"]["workspace_root"] == "/workspace", "the machine's own stay"
        assert raw["web"]["host"] == "0.0.0.0" and "url" not in raw["web"]
        assert raw["browsers"]["cardona"]["identity"] == "Salvador"

        site = json.loads(_one("SELECT properties FROM board_pages WHERE id = ?", PROJECT)[0])
        assert "path" not in site and site["github"], "cloned again from GitHub"
        settings = json.loads(
            _one("SELECT settings FROM project_settings WHERE project = ?", PROJECT)[0]
        )
        assert "path" not in settings
        notes = json.loads(_one("SELECT properties FROM board_pages WHERE id = ?", LOCAL)[0])
        assert notes["path"] == "/home/me/notes", "no GitHub: its path is all it has"
        assert said["paths_dropped"] == ["Site"]
        assert said["by_hand"] == [("Notes", "/home/me/notes")]

        (recurrence,) = said["recurrences"]
        assert recurrence.at == "11:30" and recurrence.active
        assert recurrence.outdated == ["deviceid", "select_browser"]
        assert [(one.kind, one.words) for one in said["mentions"]] == [
            ("context", ["claude in chrome"])
        ]
        assert (Path(said["kept"]) / migration.CONFIG).exists()


@case
def a_dry_run_says_what_would_arrive_and_writes_nothing(vault_home: Path) -> None:
    archive = _packed(Path(tempfile.mkdtemp()))
    with another_machine(SERVER) as home:
        said = migration.unpack(archive)
        assert not said["applied"] and said["counts"]["tickets"] == 1
        assert not (home / "ponos.db").exists() or not _one(
            "SELECT 1 FROM tickets WHERE id = ?", TICKET
        )
        assert pause.current() is None
        assert config_module.read_raw(config_module.config_path())["runner"]["max_concurrent"] == 2
        assert [path.name for path in home.iterdir() if path.name.startswith(".migration")] == []


@case
def no_export_while_a_session_runs(vault_home: Path) -> None:
    _fill(Path(tempfile.mkdtemp()))
    target = Path(tempfile.mkdtemp()) / "move.tar.gz"
    try:
        migration.pack(target, ["PON-1  Busy"])
    except migration.MigrationError as error:
        assert "PON-1" in str(error)
    else:
        raise AssertionError("an export with a session running")
    assert not target.exists()


@case
def an_archive_with_a_path_of_its_own_is_refused(vault_home: Path) -> None:
    target = Path(tempfile.mkdtemp()) / "evil.tar.gz"
    with tarfile.open(target, "w:gz") as archive:
        data = b"x"
        info = tarfile.TarInfo("../escaped")
        info.size = len(data)
        archive.addfile(info, io.BytesIO(data))
    try:
        migration.unpack(target)
    except migration.MigrationError as error:
        assert "../escaped" in str(error)
    else:
        raise AssertionError("an archive writing outside the state directory")


@case
def a_vault_key_set_in_the_environment_that_differs_is_refused(vault_home: Path) -> None:
    raw = os.urandom(vault_store.KEY_BYTES)
    os.environ[vault_store.VAULT_KEY_ENV] = vault_store.encoded(
        vault_store.Key(os.urandom(vault_store.KEY_BYTES), "", "")
    )
    try:
        vault_store.adopt_key(raw, apply=False)
    except vault_store.VaultStoreError as error:
        assert vault_store.VAULT_KEY_ENV in str(error)
    else:
        raise AssertionError("a key the environment contradicts")
    finally:
        os.environ.pop(vault_store.VAULT_KEY_ENV, None)
    assert vault_store.adopt_key(raw) == str(vault_store.key_path())
    assert vault_store.master_key() == raw


@case
def the_machine_keys_keep_the_values_of_the_machine_arrived_on() -> None:
    arriving = {
        "runner": {"workspace_root": "~/workspace", "max_concurrent": 15},
        "web": {"url": "https://laptop", "email": "me@example.com"},
        "machine": {"unblock_minutes": 5},
    }
    here = {
        "runner": {"workspace_root": "/workspace"},
        "browsers": {"hermez": {"identity": "Rémy"}},
    }
    assert sorted(migration._machine_changes(arriving, here), key=str) == sorted(  # noqa: SLF001
        [
            ("runner", "workspace_root", "/workspace"),
            ("web", "url", None),
            ("machine", "unblock_minutes", None),
            ("browsers.hermez", "identity", "Rémy"),
        ],
        key=str,
    )


@case
def outdated_browser_names_are_found_whatever_their_spelling() -> None:
    assert migration._words(  # noqa: SLF001
        "Claude-in-Chrome, device_id, mcp__claude-in-chrome__navigate, google-chrome-stable"
    ) == ["claude-in-chrome", "device_id", "google-chrome-stable", "mcp__claude-in-chrome"]
    assert migration._words("browser-cardona, Chromium") == []  # noqa: SLF001
