"""`crossing.py`: this installation handed to the Ponos on Node, and taken back.

The real thing — two versions, one board, a daemon that dies — is
`packaging/proof/run.sh`, in containers. Here the version on Node is a folder with
a shell script where its Node would be, and the services are doubles.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import sqlite3
import tarfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx
from support import _http_answering, case

from ponos import config as C
from ponos import crossing, db, disk, state, update

COMMIT = "f" * 40
Installed = tuple[Callable[..., str], Path, str]


class _Services:
    """What would be systemd's: what was asked of it, and what ran at each start."""

    daemon = console = True

    def __init__(self, app: Path) -> None:
        self.app = app
        self.asked: list[str] = []

    def stop(self) -> None:
        self.asked.append("stop")

    def start(self) -> None:
        self.asked.append(f"start {self.app.resolve().name}")


def _archive(folder: Path, trial: str = "exit 0") -> Path:
    """What `scripts/pack.mjs` makes, as far as the crossing looks: its Node answers `trial`."""
    root = "ponos-2.0.0"
    launcher = (Path(__file__).resolve().parents[1] / "packaging" / "ponos.in").read_text()
    files = {
        "release.json": json.dumps({"version": "2.0.0", "commit": COMMIT}),
        "setup.sh": f"""here=$(dirname "$0"); mkdir -p "$here/.node/bin"
printf '#!/bin/sh\\n{trial}\\n' > "$here/.node/bin/node"; chmod +x "$here/.node/bin/node"
""",
        "dist/trial.js": "",
        "bin/ponos.in": launcher,
        **{f"systemd/{unit}.in": "[Service]\nExecStart=@BIN@\n" for unit in update.UNITS},
    }
    path = folder / "ponos-2.0.0.tar.gz"
    with tarfile.open(path, "w:gz") as packed:
        for name, text in files.items():
            entry = tarfile.TarInfo(f"{root}/{name}")
            entry.size = len(text.encode())
            packed.addfile(entry, io.BytesIO(text.encode()))
    summed = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_name(f"{path.name}.sha256").write_text(f"{summed}  {path.name}\n")
    return path


@contextmanager
def _ready(app: Path, *, holds: Callable[[Path], str] = lambda version: "") -> Iterator[_Services]:
    """`app` made a versioned installation with a board, its services doubled."""
    for tool in ("sh", "dirname", "mkdir", "chmod", "ps"):
        (app.parent / "bin" / tool).symlink_to(shutil.which(tool) or f"/bin/{tool}")
    update._versioned(app)
    update.write_launcher(app)
    path = C.config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    # A port nothing answers on: this machine may well have a console on the usual one.
    path.write_text("[web]\nport = 9\n")
    with db.transaction() as connection:
        connection.execute("CREATE TABLE mine (word TEXT)")
        connection.execute("INSERT INTO mine VALUES ('kept')")
    services = _Services(app)
    kept = crossing._services, crossing._holds, crossing._refuse_from_inside, update.app_dir
    crossing._services = lambda: services
    crossing._holds = lambda services: holds(app.resolve())
    # The suite itself may well run in a session of the installed Ponos.
    crossing._refuse_from_inside = lambda: None
    update.app_dir = lambda: app
    try:
        yield services
    finally:
        crossing._services, crossing._holds, crossing._refuse_from_inside, update.app_dir = kept


def _words() -> list[str]:
    with sqlite3.connect(db.path()) as connection:
        return [str(row[0]) for row in connection.execute("SELECT word FROM mine")]


def _refused(asked: Callable[[], object]) -> str:
    try:
        asked()
    except crossing.Refused as error:
        return str(error)
    raise AssertionError("it was not refused")


@case
def the_node_version_takes_over_with_the_state_copied_and_the_python_one_kept(
    installation: Installed,
) -> None:
    _, app, _ = installation
    with _ready(app) as services:
        python = app.resolve()
        version = crossing.cross(_archive(app.parent), "release", say=lambda line: None)

        assert app.resolve() == version and version.name == f"app-{COMMIT[:12]}"
        assert services.asked == ["stop", f"start {version.name}"]
        assert python.is_dir(), "the version to go back to is gone"
        record = json.loads((app.parent / crossing.RECORD).read_text())
        assert (record["python"], record["node"]) == (python.name, version.name)
        assert (Path(record["backup"]) / "ponos.db").is_file()
        assert (Path(record["backup"]) / "config" / "config.toml").is_file()
        assert "dist/main.js" in (Path.home() / ".local/bin/ponos").read_text()
        follow = json.loads((version / "follow.json").read_text())
        assert follow["branch"] == "main" and follow["repository"], "it would follow nothing"


@case
def a_version_that_fails_on_the_copy_stops_nothing(installation: Installed) -> None:
    _, app, _ = installation
    with _ready(app) as services:
        python = app.resolve()
        archive = _archive(app.parent, "echo no such column >&2; exit 1")
        said = _refused(lambda: crossing.cross(archive, "release", say=lambda line: None))
        assert "no such column" in said, said
        assert services.asked == [] and app.resolve() == python
        assert [path.name for path in app.parent.glob("app-*")] == [python.name]


@case
def a_version_that_does_not_stay_up_is_taken_back_and_the_board_with_it(
    installation: Installed,
) -> None:
    """The copy only comes back when the tables changed: work done meanwhile is somebody's."""
    _, app, _ = installation
    broken = {"tables": False}

    def holds(version: Path) -> str:
        if (version / "src").is_dir():
            return ""
        with sqlite3.connect(db.path()) as connection:
            connection.execute("INSERT INTO mine VALUES ('written meanwhile')")
            if broken["tables"]:
                connection.execute("ALTER TABLE mine ADD COLUMN newer TEXT")
        return "its daemon does not stay up"

    with _ready(app, holds=holds) as services:
        python = app.resolve()
        archive = _archive(app.parent)
        said = _refused(lambda: crossing.cross(archive, "release", say=lambda line: None))
        assert "does not stay up" in said and "nothing lost" in said, said
        assert app.resolve() == python and services.asked[-1] == f"start {python.name}"
        assert not (app.parent / crossing.RECORD).exists()
        assert [path.name for path in app.parent.glob("app-*")] == [python.name]
        assert "PYTHONPATH" in (Path.home() / ".local/bin/ponos").read_text(), "its launcher"
        assert _words() == ["kept", "written meanwhile"]

        broken["tables"] = True
        _refused(lambda: crossing.cross(archive, "release", say=lambda line: None))
        assert _words() == ["kept", "written meanwhile"], "the copy taken before is what is there"


@case
def going_back_keeps_what_was_done_and_refuses_a_board_it_cannot_read(
    installation: Installed,
) -> None:
    _, app, _ = installation
    with _ready(app) as services:
        python = app.resolve()
        here = crossing.__file__
        crossing.cross(_archive(app.parent), "release", say=lambda line: None)
        node = app.resolve()
        crossing.__file__ = str(python / "src" / "ponos" / "crossing.py")
        try:
            with sqlite3.connect(db.path()) as connection:
                connection.execute("INSERT INTO mine VALUES ('on node')")
                known = connection.execute("PRAGMA user_version").fetchone()[0]
                connection.execute(f"PRAGMA user_version = {known + 1}")
            said = _refused(lambda: crossing.back(say=lambda line: None))
            assert "cannot read" in said and "backups" in said, said
            assert app.resolve() == node and services.asked[-1] == f"start {node.name}"

            with sqlite3.connect(db.path()) as connection:
                connection.execute(f"PRAGMA user_version = {known}")
            assert crossing.back(say=lambda line: None) == python
            assert app.resolve() == python and _words() == ["kept", "on node"]
        finally:
            crossing.__file__ = here


@case
def a_ticket_in_progress_or_a_damaged_archive_is_refused_before_anything(
    installation: Installed,
) -> None:
    _, app, _ = installation
    with _ready(app) as services:
        archive = _archive(app.parent)
        state.claim("a" * 32, "ready")
        said = _refused(lambda: crossing.cross(archive, "release", say=lambda line: None))
        assert "1 ticket(s) in progress" in said, said
        state.release("a" * 32)
        archive.write_bytes(archive.read_bytes() + b"x")
        said = _refused(lambda: crossing.cross(archive, "release", say=lambda line: None))
        assert "SHA-256" in said and services.asked == []


@case
def a_release_on_node_is_told_once_and_never_installed_by_itself(
    installation: Installed,
) -> None:
    """Its tag has no `v`: it is no update, neither for this version nor for the ones before."""
    commit, app, first = installation
    git = ["git", "-C", str(app)]
    os.system(" ".join([*git, "tag", "2.0.0", first]))
    os.system(" ".join([*git, "tag", "10.0.0-rc1", first]))
    assert update.newest_release(["v1.0.1", "2.0.0"]) == "v1.0.1"
    assert crossing.offered(app) == "2.0.0"
    before = update.app_dir
    update.app_dir = lambda: app
    said: list[str] = []
    try:
        disk.private_dir(C.state_dir())
        for _ in range(2):
            crossing.tell(said.append, lambda title, body: None)
    finally:
        update.app_dir = before
    assert len(said) == 1 and "ponos update --node" in said[0], said


@case
def a_main_without_python_is_never_installed_as_an_update(installation: Installed) -> None:
    commit, app, _ = installation
    commit("the switch", lambda work: shutil.rmtree(work / "src"))
    found = update.check(app, "main")
    assert not found.stale and "ponos update --node" in found.reason, found


@case
def a_process_is_ended_only_when_its_file_still_names_ours(state_home: Path) -> None:
    """A pid file outlives a restart, and its number may be somebody else's by then."""
    folder = disk.private_dir(state_home / "web")
    (folder / "run.pid").write_text(str(os.getpid()))
    (folder / "serve.pid").write_text("not a number")
    services = crossing._Background()
    assert not services.daemon and not services.console and services.names == []


@case
def a_command_of_the_console_cannot_stop_the_console_it_runs_in(state_home: Path) -> None:
    before = crossing._Background._pid
    crossing._Background._pid = lambda self, name: os.getpid() if name == "run" else 0  # type: ignore[method-assign]
    try:
        assert "in a terminal of the machine" in _refused(crossing._refuse_from_inside)
    finally:
        crossing._Background._pid = before  # type: ignore[method-assign]


@case
def an_archive_is_asked_for_again_when_the_service_stumbles_and_refused_when_it_is_not_there() -> (
    None
):
    """By the client of every other request, with its policy; a console is asked once."""
    asked: list[str] = []

    def answering(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.path)
        if request.url.path == "/archive":
            return httpx.Response(503 if len(asked) == 1 else 200, content=b"bytes")
        return httpx.Response(503 if request.url.path == "/healthz" else 404)

    with _http_answering(answering):
        assert crossing._download("https://releases.test/archive") == b"bytes"
        assert asked == ["/archive", "/archive"]
        try:
            crossing._download("https://releases.test/missing")
        except crossing.Refused as error:
            assert "404" in str(error), error
        else:
            raise AssertionError("an archive that is not there was accepted")
        assert not crossing._answers("http://console.test/healthz")
        assert asked.count("/healthz") == 1, asked
