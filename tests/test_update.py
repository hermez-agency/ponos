"""`update.py`: staying up to date, and taking back a version that does not start."""

from __future__ import annotations

import ast
import io
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from support import ROOT, _bare_api, _config, _head, _TalkClient, case

from ponos import config as C
from ponos import git, state, update

# -- staying up to date ------------------------------------------------------


@case
def an_update_needs_both_sides_to_be_known() -> None:
    """A check that could not reach the remote must not look like a new version.

    Everything else here fails quietly, so `stale` is the one place where a
    missing answer would otherwise turn into a reinstall.
    """
    assert update.Status(current="a" * 40, latest="b" * 40).stale
    assert not update.Status(current="a" * 40, latest="a" * 40).stale
    assert not update.Status(current="a" * 40).stale
    assert not update.Status(reason="git fetch: could not resolve host").stale
    assert not update.Status().stale


@case
def the_check_is_hourly_rather_than_once_per_run(state_home: Path) -> None:
    """At a ten-second cadence the difference is 360 git fetches an hour."""
    assert update.due(3600), "an installation never checked is due at once"
    update.remember(update.Status(current="a" * 40, latest="a" * 40))
    assert not update.due(3600), "and not again before the interval is out"
    assert update.due(0)
    assert update.last_check() > 0


@case
def a_stamp_that_cannot_be_read_makes_the_check_due(state_home: Path) -> None:
    state_home.mkdir(parents=True)
    (state_home / "update.json").write_text("half a line of jso")
    assert update.last_check() == 0.0
    assert update.due(3600)


@contextmanager
def _installation() -> Iterator[tuple[Callable[..., str], Path, str]]:
    """A remote and an installation cloned from it, as `install.sh` leaves one.

    Yields `commit(message, tag="")`, which lands a commit on the remote's
    `main` — tagged when asked — and the installation's directory.
    """
    quiet: dict[str, Any] = {"capture_output": True, "check": True}
    who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
    with tempfile.TemporaryDirectory() as directory:
        remote, work, app = (Path(directory) / name for name in ("remote.git", "work", "app"))
        subprocess.run(["git", "init", "--quiet", "--bare", "-b", "main", str(remote)], **quiet)
        subprocess.run(["git", "clone", "--quiet", str(remote), str(work)], **quiet)

        def commit(message: str, tag: str = "") -> str:
            subprocess.run(
                ["git", *who, "-C", str(work), "commit", "--quiet", "--allow-empty", "-m", message],
                **quiet,
            )
            if tag:
                subprocess.run(["git", *who, "-C", str(work), "tag", "-a", tag, "-m", tag], **quiet)
            subprocess.run(
                ["git", "-C", str(work), "push", "--quiet", "--follow-tags", "origin", "HEAD:main"],
                **quiet,
            )
            return subprocess.run(
                ["git", "-C", str(work), "rev-parse", "HEAD"],
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()

        first = commit("one")
        subprocess.run(["git", "clone", "--quiet", str(remote), str(app)], **quiet)
        yield commit, app, first


@case
def an_installation_follows_releases_and_not_every_commit_of_main(state_home: Path) -> None:
    """Every commit pushed to `main` used to run on every installation within
    the hour. The default now follows the newest `vX.Y.Z` tag — and with none,
    updates nothing and says why rather than falling back on `main`."""
    with _installation() as (commit, app, first):
        commit("two, merged but not released")
        status = update.check(app, "release")
        assert not status.stale, "no release, no update"
        assert "no release" in status.reason, status.reason

        released = commit("three", tag="v0.2.0")
        commit("four, not released yet")
        commit("a pre-release", tag="v0.3.0-rc1")
        status = update.check(app, "release")
        assert status.stale and status.latest == released and status.tag == "v0.2.0", status
        assert status.current == first

        followed = update.check(app, "main")
        assert followed.stale and followed.latest not in (released, first), "main is every commit"
        assert not followed.tag

        # Already past the release — a clone of main switched to the release
        # channel — is not taken back to it.
        subprocess.run(
            ["git", "-C", str(app), "reset", "--quiet", "--hard", followed.latest],
            capture_output=True,
            check=True,
        )
        ahead = update.check(app, "release")
        assert not ahead.stale and not ahead.reason, ahead

    assert update.newest_release(["v0.9.0", "v0.10.0", "v0.10.0-rc2", "vnext", "v1"]) == "v0.10.0"
    assert update.newest_release([]) == ""


@case
def looks_at_the_remote_take_turns_in_the_clone(state_home: Path) -> None:
    """A fresh installation has the console, the daemon and a command looking at once. The
    first deepens the clone, and the others met its `shallow.lock`: `ponos update` answered
    « Another git process seems to be running » on the first minute of an installation."""
    with _installation() as (commit, remote_app, _):
        commit("two", tag="v0.2.0")
        app = remote_app.parent / "shallow"
        subprocess.run(
            ["git", "clone", "--quiet", "--depth", "1"]
            + [(remote_app.parent / "remote.git").as_uri(), str(app)],
            capture_output=True,
            check=True,
        )
        real, under_way, most = git.git, [0], [0]

        def slow(args: list[str], *rest: Any, **named: Any) -> Any:
            if args[0] != "fetch":
                return real(args, *rest, **named)
            under_way[0] += 1
            most[0] = max(most[0], under_way[0])
            time.sleep(0.1)
            try:
                return real(args, *rest, **named)
            finally:
                under_way[0] -= 1

        found: list[update.Status] = []
        looks = [
            threading.Thread(target=lambda: found.append(update.check(app, "release")))
            for _ in range(3)
        ]
        git.git = slow
        try:
            for look in looks:
                look.start()
            for look in looks:
                look.join(60)
        finally:
            git.git = real
        assert most[0] == 1, f"{most[0]} fetches at once in one clone"
        assert [one.reason for one in found] == ["", "", ""], found


@case
def a_shallow_clone_ahead_of_the_release_is_not_taken_back_to_it(state_home: Path) -> None:
    """`install.sh` clones `main` with `--depth 1`: the tag's commit came in
    with `--tags`, but not the history joining it to HEAD, so the ancestry
    test failed and v0.2.0 passed for newer than 146 commits after it — then
    the installation could not open the ponos.db it had just migrated."""
    with _installation() as (commit, remote_app, _):
        commit("two", tag="v0.2.0")
        tip = commit("three, merged after the release")
        remote = remote_app.parent / "remote.git"
        app = remote_app.parent / "shallow"
        subprocess.run(
            ["git", "clone", "--quiet", "--depth", "1", remote.as_uri(), str(app)],
            capture_output=True,
            check=True,
        )
        status = update.check(app, "release")
        assert not status.stale and not status.reason, status
        assert status.current == status.latest == tip, status
        assert update.remembered().latest == tip, "doctor reads the same answer"

        # And a real release after it is still offered, counted from HEAD.
        commit("four")
        released = commit("five", tag="v0.3.0")
        status = update.check(app, "release")
        assert status.stale and status.latest == released and status.behind == 2, status


@case
def the_update_channel_is_release_unless_the_file_says_main() -> None:
    assert C.Runner().update_channel == "release"
    assert _config("[runner]\n").runner.update_channel == "release"
    assert _config('[runner]\nupdate_channel = "main"\n').runner.update_channel == "main"
    assert _config('[runner]\nupdate_channel = "Main"\n').runner.update_channel == "main"
    assert _config('[runner]\nupdate_channel = "nightly"\n').runner.update_channel == "release", (
        "a typo must not put an installation on every commit"
    )
    example = (Path(__file__).resolve().parents[1] / "config.example.toml").read_text()
    assert 'update_channel = "release"' in example


@case
def a_copy_is_told_apart_from_a_clone_before_anything_is_fetched() -> None:
    """An install made with TR_SRC has no remote: a reason, not a failure."""
    status = update._look(Path(tempfile.mkdtemp()))
    assert not status.stale and "copy" in status.reason


@case
def an_update_puts_the_console_on_the_code_it_just_installed(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """A run ends and the next one is the new code; the console never ends.

    On 18 September 2026 the console had been up since the evening before,
    serving `web/static/` off the disk — five commits newer than the Python
    answering it. The project list drew, because that route was in both; opening
    a project answered `no such route: /api/projects/<id>`, and the page said
    only that the project could not be read.

    `try-restart`, so that an update never starts a console somebody stopped.
    """
    commit, app, first = installation
    # A `systemctl` that only writes down what it was asked, on a PATH of the
    # installation's own: a test that reloads this machine's units is a test
    # gone somewhere it was never asked to go.
    asked = app.parent / "systemctl.log"
    (app.parent / "bin" / "systemctl").write_text(f'#!/bin/sh\necho "$@" >> {asked}\n')
    (app.parent / "bin" / "systemctl").chmod(0o755)
    (app.parent / "bin" / "sh").symlink_to(shutil.which("sh") or "/bin/sh")
    commit("two")
    error = update.apply(update.check(app, "main"), 600, app)
    ran = asked.read_text().splitlines()

    assert error == "", error
    restarts = [line for line in ran if "ponos-web.service" in line]
    assert restarts, "the console is left running the code the update replaced"
    assert restarts[0] == "--user try-restart ponos-web.service", (
        "a plain restart would start a console somebody stopped on purpose"
    )
    assert ran.index(restarts[0]) > ran.index("--user daemon-reload"), (
        "the console is restarted before its unit is reloaded"
    )


@case
def an_update_rewrites_the_console_unit_a_former_verb_started(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """`ponos serve` went, and `ponos-web.service` named it: the unit has to follow.

    A unit left on the old `ExecStart` would restart onto a verb the CLI no
    longer has, and the console would fail every five seconds with nobody
    told — so the update writes the unit again before it restarts the console.
    """
    commit, app, first = installation
    asked = app.parent / "systemctl.log"
    (app.parent / "bin" / "systemctl").write_text(f'#!/bin/sh\necho "$@" >> {asked}\n')
    (app.parent / "bin" / "systemctl").chmod(0o755)
    (app.parent / "bin" / "sh").symlink_to(shutil.which("sh") or "/bin/sh")
    units = Path(os.environ["HOME"]) / ".config" / "systemd" / "user"
    units.mkdir(parents=True)
    (units / "ponos-web.service").write_text("[Service]\nExecStart=/somewhere/ponos serve\n")
    commit("two")
    assert update.apply(update.check(app, "main"), 600, app) == ""

    written = (units / "ponos-web.service").read_text()
    assert " service run\n" in written and " serve\n" not in written, written
    ran = asked.read_text().splitlines()
    assert ran.index("--user try-restart ponos-web.service") > ran.index("--user daemon-reload")


def _launcher_of(app: Path, binary: Path) -> bytes:
    """The launcher `install.sh` writes for `app`, put at `binary`: what it holds."""
    text = (ROOT / "bin" / "ponos.in").read_text(encoding="utf-8")
    binary.parent.mkdir(parents=True, exist_ok=True)
    binary.write_text(
        text.replace("@APP_DIR@", str(app)).replace("@PYTHON@", sys.executable), encoding="utf-8"
    )
    binary.chmod(0o755)
    return binary.read_bytes()


def _fake_systemctl(app: Path) -> Path:
    """A `systemctl` on the installation's PATH that only writes down what it was asked."""
    asked = app.parent / "systemctl.log"
    fake = app.parent / "bin" / "systemctl"
    fake.write_text(f'#!/bin/sh\necho "$@" >> {asked}\n')
    fake.chmod(0o755)
    (app.parent / "bin" / "sh").symlink_to(shutil.which("sh") or "/bin/sh")
    return asked


@case
def an_update_leaves_the_launcher_of_another_installation_alone(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """On 22 December 2026 an update tried on a copy — a `HOME` of its own, the
    `PATH` inherited — pointed the machine's `ponos` at that copy, deleted since:
    neither the command nor `ponos.service` could start any more.
    """
    commit, app, _first = installation
    other = app.parent / "elsewhere" / "bin" / "ponos"
    before = _launcher_of(app.parent / "elsewhere" / "app", other)
    os.environ["PATH"] = os.pathsep.join([str(other.parent), os.environ["PATH"]])
    second = commit("two")
    assert update.apply(update.check(app, "main"), 600, app) == ""
    assert _head(app) == second, "the copy itself is updated all the same"
    assert other.read_bytes() == before, "another installation's launcher was rewritten"
    assert update.launcher(app) is None, "the daemon would restart as the other installation"
    said = " ".join(update.left_alone(app))
    assert str(other) in said and str(app.parent / "elsewhere" / "app") in said, said

    # With a launcher of its own, further on the PATH or under its home, that is the one.
    own = Path(os.environ["HOME"]) / ".local/bin/ponos"
    _launcher_of(app, own)
    own.write_text(own.read_text() + "# last month's\n")
    commit("three")
    assert update.install(update.check(app, "main"), 600, app) == ""
    assert "last month's" not in own.read_text(), "its own launcher was not rewritten"
    assert other.read_bytes() == before
    assert update.launcher(app) == own and update.left_alone(app) == []


@case
def an_update_leaves_the_units_of_another_installation_alone(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """The same for systemd: an inherited `XDG_CONFIG_HOME` names the real units.

    Nor is their console restarted, nor a unit added beside them.
    """
    commit, app, _first = installation
    asked = _fake_systemctl(app)
    other = app.parent / "elsewhere" / "bin" / "ponos"
    _launcher_of(app.parent / "elsewhere" / "app", other)
    _launcher_of(app, Path(os.environ["HOME"]) / ".local/bin/ponos")
    os.environ["XDG_CONFIG_HOME"] = str(app.parent / "elsewhere" / "config")
    units = update.units_dir()
    units.mkdir(parents=True)
    kept = {
        "ponos.service": f"[Service]\nExecStart={other} daemon\n",
        "ponos-web.service": f"[Service]\nExecStart={other} service run\n",
    }
    for name, text in kept.items():
        (units / name).write_text(text)
    commit("two")
    assert update.apply(update.check(app, "main"), 600, app) == ""
    assert {unit.name: unit.read_text() for unit in units.iterdir()} == kept
    assert not asked.exists() or "try-restart" not in asked.read_text()
    said = " ".join(update.left_alone(app))
    assert str(units) in said and str(app.parent / "elsewhere" / "app") in said, said


@case
def an_update_rewrites_its_own_launcher_and_units_wherever_the_launcher_is(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    commit, app, _first = installation
    _fake_systemctl(app)
    own = app.parent / "opt" / "ponos"
    _launcher_of(app, own)
    own.write_text(own.read_text() + "# last month's\n")
    os.environ["PATH"] = os.pathsep.join([os.environ["PATH"], str(own.parent)])
    units = update.units_dir()
    units.mkdir(parents=True)
    (units / "ponos.service").write_text(f"[Service]\nExecStart={own} run\n")
    commit("two")
    assert update.apply(update.check(app, "main"), 600, app) == ""
    assert "last month's" not in own.read_text(), "its launcher was not rewritten"
    assert not (Path(os.environ["HOME"]) / ".local/bin/ponos").exists(), "a second launcher"
    for name in ("ponos.service", "ponos-web.service", "ponos-tailscale.service"):
        assert f"ExecStart={own} " in (units / name).read_text(), name
    assert f"ExecStart={own} daemon\n" in (units / "ponos.service").read_text()
    assert update.left_alone(app) == []


@case
def a_daemon_without_a_launcher_of_its_own_restarts_on_its_own_code(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """Never through the launcher the PATH names: that one is another installation's daemon."""
    from ponos import daemon, environment

    commit, app, _first = installation
    other = app.parent / "elsewhere" / "bin" / "ponos"
    _launcher_of(app.parent / "elsewhere" / "app", other)
    os.environ["PATH"] = os.pathsep.join([str(other.parent), os.environ["PATH"]])
    commit("two")
    assert update.install(update.check(app, "main"), 600, app) == ""
    app_dir, update.app_dir = update.app_dir, lambda: app
    execv, daemon.os.execv = daemon.os.execv, lambda *_: None  # type: ignore[attr-defined]
    path = os.environ.get("PYTHONPATH")
    try:
        assert daemon.command()[:4] == [
            environment.interpreter(app.resolve()),
            "-m",
            "ponos",
            "daemon",
        ]
        daemon._restart()
        first = os.environ["PYTHONPATH"].split(os.pathsep)[0]
        assert Path(first).resolve() == app.resolve() / "src", "it comes back on the old version"
    finally:
        update.app_dir = app_dir
        daemon.os.execv = execv  # type: ignore[attr-defined]
        if path is None:
            os.environ.pop("PYTHONPATH", None)
        else:
            os.environ["PYTHONPATH"] = path


@case
def a_version_that_does_not_start_is_taken_back_and_one_that_does_is_kept(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """An update is all of it or none of it.

    `git reset` was the whole update: a commit that failed at `import` would
    have been installed, and every run after it would have died before
    claiming a ticket — with nobody there, since the runner runs alone. The new
    code is started by a Python of its own first, and the installation goes
    back to the commit it replaced when it does not.
    """
    commit, app, first = installation
    broken = commit(
        "broken",
        lambda work: (work / "src/ponos/__main__.py").write_text("this is not python\n"),
    )
    status = update.check(app, "main")
    assert status.stale and status.latest == broken
    error = update.install(status, 600, app)
    assert error and "does not start" in error and f"still on {first[:8]}" in error, error
    assert _head(app) == first, "a version that does not start was left installed"
    assert update.waiting(app).stale, "the update is still to be made"
    assert app.is_symlink() and app.resolve().name == f"app-{first[:12]}", (
        "the installation was not given a directory per version"
    )
    assert not app.with_name(f"app-{broken[:12]}").exists(), "the broken version was kept"

    fixed = commit(
        "fixed",
        lambda work: shutil.copy(ROOT / "src/ponos/__main__.py", work / "src/ponos/__main__.py"),
    )
    status = update.check(app, "main")
    assert update.install(status, 600, app) == ""
    assert _head(app) == fixed
    assert app.resolve().name == f"app-{fixed[:12]}"
    # The version replaced is still whole on disk: what was started on it
    # keeps importing from it, and it is the one to go back to.
    previous = app.with_name(f"app-{first[:12]}")
    assert _head(previous) == first, "the previous version was written over"
    third = commit("three")
    assert update.install(update.check(app, "main"), 600, app) == ""
    assert _head(app) == third
    assert not previous.exists(), "every version ever installed is kept"
    assert _head(app.with_name(f"app-{fixed[:12]}")) == fixed, "the previous one is gone"
    launcher = Path(os.environ["HOME"]) / ".local/bin/ponos"
    assert str(app) in launcher.read_text(), "the launcher still points at the old sources"
    assert not update.waiting(app).stale, (
        "the header still offered the update it had just installed"
    )


@case
def each_version_runs_in_an_environment_of_its_own_made_before_it_is_pointed_at(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """A version gets its `.venv` before `app` names it, and keeps it.

    The day the runner requires a package, it is installed in the version's own
    environment — never in one something is running on, never in the machine's
    Python. The version replaced keeps the environment it ran in, which is what
    going back to it needs.
    """
    from ponos import environment

    commit, app, first = installation
    second = commit("two")
    assert update.install(update.check(app, "main"), 600, app) == ""
    assert _head(app) == second
    made = environment.python(app.resolve())
    assert made.exists(), "the new version was pointed at without its environment"
    assert environment.interpreter(app.resolve()) == str(made)
    launcher = (Path(os.environ["HOME"]) / ".local/bin/ponos").read_text()
    assert ".venv/bin/python" in launcher, "the launcher does not run the environment"
    assert f'PYTHON="{environment.base_python()}"' in launcher, (
        "the launcher falls back on a Python inside a version directory"
    )

    # A version whose packages cannot be installed is never pointed at.
    third = commit(
        "asks for a package",
        lambda work: (work / "requirements.txt").write_text("a-package-nobody-published\n"),
    )
    error = update.install(update.check(app, "main"), 600, app)
    assert error and "could not be" in error, error  # made, or installed into
    assert _head(app) == second and made.exists(), "the version in use lost its environment"
    assert not app.with_name(f"app-{third[:12]}").exists()


@case
def an_installation_updated_by_a_version_without_environments_gets_one_on_its_next_pass(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """The first update onto this code is made by the code before it.

    That code copies the version, moves it, points `app` at it — and makes no
    environment, since it knows of none. The launcher runs the machine's Python
    meanwhile, and the next pass makes the environment, once.
    """
    from ponos import environment

    commit, app, first = installation
    update.install(update.check(app, "main"), 600, app)  # gives `app` its link
    version = app.resolve()
    shutil.rmtree(version / environment.VENV, ignore_errors=True)
    assert environment.interpreter(version, "/usr/bin/python3") == "/usr/bin/python3"
    said: list[str] = []
    original = update.app_dir
    update.app_dir = lambda: app
    try:
        update.between_runs(C.Runner(auto_update=False), say=said.append, notify=lambda *_: None)
    finally:
        update.app_dir = original
    assert environment.python(version).exists(), said
    assert said == [], said
    assert environment.ensure(version) == "", "a second pass made it again"


@case
def only_the_consoles_application_imports_a_package_from_outside() -> None:
    """The runner, and `web/server.py`, stay the standard library's alone.

    The runner because a pass must not depend on an environment it may have
    to make (`environment.ensure`) — httpx, pydantic and cryptography are the
    exceptions: only `http.py` imports the first, when the first request is
    sent, only `schema.py` the second, when the file is read, and only
    `push.py` and `vault_store.py` the third, when a push is sent or a key of
    Ponos's own vault sealed or opened. And `server.py`
    because an installation still on v0.1.0 checks that a new version starts
    by importing it with the machine's Python — had it imported FastAPI, the
    update that brings FastAPI would have been refused on every such machine,
    for good.
    """
    web = ROOT / "src" / "ponos" / "web"
    outside = {"answers", "app.py", "routes.py"}
    for path in sorted((ROOT / "src" / "ponos").rglob("*.py")):
        if path.is_relative_to(web) and path.relative_to(web).parts[0] in outside:
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                names = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and not node.level:
                names = [node.module or ""]
            else:
                continue
            for name in names:
                top = name.split(".")[0]
                if (path.name, top) in (
                    ("http.py", "httpx"),
                    ("schema.py", "pydantic"),
                    ("schema.py", "pydantic_core"),
                    ("push.py", "cryptography"),
                    ("vault_store.py", "cryptography"),
                ):
                    continue
                assert top in sys.stdlib_module_names or top == "ponos", (path.name, name)
    probe = (
        "import sys\n"
        "for name in ('fastapi', 'uvicorn', 'starlette', 'pydantic', 'anyio', 'httpx',"
        " 'cryptography'):\n"
        "    sys.modules[name] = None\n"
        "import ponos.__main__, ponos.web.server, ponos.runner\n"
    )
    done = subprocess.run(
        [sys.executable, "-c", probe],
        env={**os.environ, "PYTHONPATH": str(ROOT / "src")},
        capture_output=True,
        text=True,
    )
    assert done.returncode == 0, done.stderr


@case
def the_launcher_runs_the_environment_and_the_machines_python_without_one() -> None:
    from ponos import environment

    with tempfile.TemporaryDirectory() as directory:
        version = Path(directory) / "app-1"
        (version / "src" / "ponos").mkdir(parents=True)
        (version / "src" / "ponos" / "__init__.py").write_text("", encoding="utf-8")
        (version / "src" / "ponos" / "__main__.py").write_text(
            "import sys\nprint(sys.prefix)\n", encoding="utf-8"
        )
        app = Path(directory) / "app"
        app.symlink_to(version.name)
        launcher = Path(directory) / "ponos"
        launcher.write_text(
            (ROOT / "bin" / "ponos.in")
            .read_text(encoding="utf-8")
            .replace("@APP_DIR@", str(app))
            .replace("@PYTHON@", environment.base_python()),
            encoding="utf-8",
        )
        launcher.chmod(0o755)

        def prefix() -> str:
            return subprocess.run(
                [str(launcher)], capture_output=True, text=True, check=True
            ).stdout.strip()

        assert Path(prefix()).resolve() == Path(sys.base_prefix).resolve(), (
            "without an environment, the machine's Python"
        )
        assert environment.create(version) == ""
        assert Path(prefix()) == version / environment.VENV, "the environment was not used"


@contextmanager
def _bare_machine() -> Iterator[Path]:
    """A home of its own and a PATH with no uv on it — what a fresh Debian has.

    Yields the directory the uv archive is "published" in: `file://` URLs are
    what `fetch_uv` downloads from here, so no test of it touches the network.
    """
    from ponos import environment

    kept = {name: os.environ.get(name) for name in ("HOME", "PATH")}
    pinned = (environment.UV_RELEASES, dict(environment.UV_SHA256))
    with tempfile.TemporaryDirectory() as directory:
        home, published, tools = (Path(directory) / name for name in ("home", "releases", "bin"))
        for made in (home, published, tools):
            made.mkdir()
        os.environ["HOME"], os.environ["PATH"] = str(home), str(tools)
        environment.UV_RELEASES = published.as_uri()
        try:
            yield published
        finally:
            environment.UV_RELEASES, sums = pinned
            environment.UV_SHA256.clear()
            environment.UV_SHA256.update(sums)
            for name, value in kept.items():
                if value is None:
                    os.environ.pop(name, None)
                else:
                    os.environ[name] = value


def _publish_uv(published: Path, script: str) -> str:
    """A uv release for this machine, whose `uv` is `script`. Its SHA-256."""
    import hashlib
    import tarfile

    from ponos import environment

    target = environment._platform()
    folder = published / environment.UV_VERSION
    folder.mkdir(parents=True, exist_ok=True)
    archive = folder / f"uv-{target}.tar.gz"
    payload = script.encode()
    with tarfile.open(archive, "w:gz") as packed:
        member = tarfile.TarInfo(f"uv-{target}/uv")
        member.size, member.mode = len(payload), 0o755
        packed.addfile(member, io.BytesIO(payload))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    environment.UV_SHA256[target] = digest
    return digest


@case
def a_machine_without_pip_fetches_uv_and_installs_with_it() -> None:
    """Debian without `python3-venv`: no ensurepip, no uv, and a package to install.

    The update used to be refused at every pass until somebody typed `sudo apt`.
    The pinned uv is fetched, its sum checked, and the packages go through it;
    a sum that does not match is never unpacked, and without the network the
    version is simply not made — the one in use carries on.
    """
    from ponos import environment

    with _bare_machine() as published, tempfile.TemporaryDirectory() as directory:
        version = Path(directory) / "app-1"
        version.mkdir()
        (version / "requirements.txt").write_text(
            'httpx==0.28.1 ; python_version >= "3.11" \\\n    --hash=sha256:00\n', encoding="utf-8"
        )
        assert environment._name(environment.required(version)[0]) == "httpx"
        seen = Path(directory) / "uv-was-asked"
        original = environment._has_ensurepip
        environment._has_ensurepip = lambda base: False
        try:
            # Offline: nothing to fetch, nothing made.
            problem = environment.create(version)
            assert "uv could not be fetched" in problem, problem
            assert not environment.python(version).exists()

            # A release whose sum is not the pinned one is refused, and left packed.
            _publish_uv(published, "#!/bin/sh\nexit 0\n")
            environment.UV_SHA256[environment._platform()] = "0" * 64
            assert "SHA-256" in environment.create(version)
            assert environment.uv() == "", "an archive that failed its sum was unpacked"

            _publish_uv(published, f'#!/bin/sh\necho "$@" > "{seen}"\n')
            assert environment.create(version) == ""
        finally:
            environment._has_ensurepip = original
        fetched = Path(os.environ["HOME"]) / ".local/share/ponos/uv/uv"
        assert environment.uv() == str(fetched)
        asked = seen.read_text()
        assert "pip install" in asked and "--require-hashes" in asked, asked
        assert ".venv.partial/bin/python" in asked, "installed into an environment in use"
        assert environment.python(version).exists()
        state, said = environment.diagnose(version)
        assert state == "error" and "httpx" in said, (state, said)


@case
def an_environment_whose_python_the_distribution_replaced_is_made_again() -> None:
    """A distribution upgrade takes away the Python `.venv` was made from.

    Either its link leads nowhere, or it leads to a newer `python3` the
    packages were not built for, and only `pyvenv.cfg` still names the one that
    is gone. The next pass makes the environment again.
    """
    from ponos import environment

    with tempfile.TemporaryDirectory() as directory:
        version = Path(directory) / "app-1"
        version.mkdir()
        assert environment.stale(version) == "there is no environment"
        assert environment.create(version) == ""
        if not environment.python(version).exists():
            return  # this python3 makes no environment at all: nothing to go stale
        assert environment.stale(version) == ""
        assert environment.diagnose(version)[0] == "ok"

        settings = version / environment.VENV / "pyvenv.cfg"
        settings.write_text(
            "home = /nowhere/bin\nversion = 3.9.2\nexecutable = /nowhere/bin/python3.9\n",
            encoding="utf-8",
        )
        assert "/nowhere/bin/python3.9" in environment.stale(version)
        assert environment.ensure(version) == ""
        assert environment.stale(version) == "", "the environment was not made again"

        link = environment.python(version)
        link.unlink()
        link.symlink_to("/nowhere/bin/python3.9")
        assert "leads nowhere" in environment.stale(version)
        assert environment.diagnose(version)[0] == "warn", "nothing to install: no fault"
        assert environment.ensure(version) == ""
        assert environment.stale(version) == ""


@case
def the_header_does_not_offer_a_version_already_installed(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """On 30 September 2026 the header said ↑ on an installation already on the
    newest commit: the stamp was written before the update it announced, and
    read for the hour after. What is on disk has the last word."""
    commit, app, first = installation
    second = commit("two")
    update.remember(update.Status(current=first, latest=second))
    assert update.waiting(app).stale, "installed is what the stamp compared: an update"
    subprocess.run(
        ["git", "-C", str(app), "pull", "--quiet", "origin", "main"],
        capture_output=True,
        check=True,
    )
    assert not update.waiting(app).stale, "moved by hand since the check: nothing to offer"
    page = "https://github.com/owner/repo"
    tagged = update.Status(current="a" * 40, latest="b" * 40, tag="v0.2.0")
    assert update.notes(tagged, page) == f"{page}/releases/tag/v0.2.0"
    assert update.notes(update.Status(current="a" * 40, latest="b" * 40), page) == (
        f"{page}/compare/{'a' * 12}...{'b' * 12}"
    )
    assert update.notes(update.Status(current="a" * 40, latest="a" * 40), page) == ""


@case
def a_waiting_update_says_how_many_commits_it_brings_and_which(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """The button carries a number and its tooltip the subjects: read at the
    check, from the clone that has just fetched, and kept in the stamp."""
    commit, app, first = installation
    commit("two")
    commit("three")
    status = update.check(app, "main")
    assert status.behind == 2 and status.commits == ["three", "two"], status
    assert update.waiting(app).behind == 2, "the count is not in the stamp"
    assert update.waiting(app).commits == ["three", "two"]


@case
def the_console_looks_for_an_update_without_moving_the_run_s_clock(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """A run checks once its interval has passed since the last check. The
    console looking every quarter of an hour must not count as one — or a run
    would never find its own due again, and never install anything."""
    from ponos.web import upgrade as web_upgrade

    commit, app, first = installation
    update.remember(update.Status(current=first, latest=first))
    checked = update.last_check()
    second = commit("two")
    said: list[dict[str, object]] = []
    upgrade = web_upgrade.Upgrade(
        lambda kind, **payload: said.append(payload),
        lambda: C.Runner(update_channel="main"),
        app=app,
    )
    upgrade.look()
    assert update.last_check() == checked, "the console's look moved the run's clock"
    assert said and said[-1]["available"] and said[-1]["latest"] == second[:8]
    assert said[-1]["behind"] == 1 and said[-1]["commits"] == ["two"]
    upgrade.look()
    assert len(said) == 1, "nothing changed, and the pages were told again"

    commit("three")
    off = web_upgrade.Upgrade(
        lambda kind, **payload: said.append(payload),
        lambda: C.Runner(auto_update=False, update_channel="main"),
        app=app,
    )
    off.look()
    assert len(said) == 1 and update.waiting(app).behind == 1, (
        "runner.auto_update = false, and the console fetched anyway"
    )


class _FakeUpdate:
    """`update`, as `web.upgrade` uses it: what is waiting, and what installing did."""

    def __init__(self, error: str = "") -> None:
        self.error = error
        self.installed: list[str] = []
        self.status = update.Status(current="a" * 40, latest="b" * 40)

    def __enter__(self) -> _FakeUpdate:
        from ponos.web import upgrade as web_upgrade

        self.module = web_upgrade.update_module  # type: ignore[attr-defined]  # `update`, as it imports it
        self.kept = {name: getattr(self.module, name) for name in ("waiting", "check", "install")}

        def install(status: update.Status, interval: int, app: Path | None = None) -> str:
            self.installed.append(status.latest)
            return self.error

        setattr(self.module, "waiting", lambda app=None: self.status)  # noqa: B010
        setattr(self.module, "check", lambda app=None, channel="release": self.status)  # noqa: B010
        setattr(self.module, "install", install)  # noqa: B010
        return self

    def __exit__(self, *_: object) -> None:
        for name, value in self.kept.items():
            setattr(self.module, name, value)


def _until(condition: Callable[[], object], seconds: float = 5.0) -> None:
    deadline = time.time() + seconds
    while not condition():
        if time.time() > deadline:
            raise AssertionError("waited in vain")
        time.sleep(0.02)


@case
def an_update_from_the_console_waits_for_an_install_in_flight_and_not_for_the_daemon(
    state_home: Path,
) -> None:
    """A click is queued behind the daemon's own install, never under it — and not behind the daemon.

    The daemon never lets go of its place, so the button cannot wait for it:
    the version is put in place beside the one in use, and the daemon is asked
    to restart on it. What it waits for is another install (the install lock)
    and the console's own chat turn. Called off while it waits, nothing is
    installed.
    """
    from ponos.web import upgrade as web_upgrade

    with _FakeUpdate() as fake:
        said: list[dict[str, object]] = []
        restarted: list[int] = []
        talking = {"now": "a conversation turn is being answered"}
        upgrade = web_upgrade.Upgrade(
            lambda kind, **payload: said.append(payload),
            C.Runner,
            lambda: talking["now"],
            app=Path(tempfile.mkdtemp()),
            reboot=lambda: restarted.append(1),
            poll=0.02,
        )
        with state.scheduling(), state.installing():
            upgrade.start()
            _until(lambda: upgrade.detail == "a conversation turn is being answered")
            talking["now"] = ""
            _until(lambda: upgrade.detail == "the daemon is installing an update")
            assert upgrade.phase == "waiting" and not fake.installed, "installed under a run"
            try:
                upgrade.start()
            except RuntimeError:
                pass
            else:
                raise AssertionError("two updates at once")
        _until(lambda: restarted)
        assert fake.installed == ["b" * 40]
        assert upgrade.phase == "restarting"
        phases = [payload["phase"] for payload in said]
        assert phases.index("installing") > phases.index("waiting")
        assert phases[-1] == "restarting"
        # The process that comes back knows what it came back from.
        again = web_upgrade.Upgrade(lambda kind, **payload: None, C.Runner, app=upgrade.app)
        assert again.phase == "done" and again.target == "b" * 8

        # Called off while it waits: nothing installed, nothing restarted. (The
        # restart above was a function: a real one would have ended this process.)
        upgrade.phase = "idle"
        fake.installed.clear()
        restarted.clear()
        with state.installing():
            upgrade.start()
            _until(lambda: upgrade.detail == "the daemon is installing an update")
            upgrade.cancel()
            _until(lambda: upgrade.phase == "idle")
        time.sleep(0.1)
        assert not fake.installed and not restarted


@case
def a_failed_update_from_the_console_says_why_and_restarts_nothing(state_home: Path) -> None:
    from ponos.web import upgrade as web_upgrade

    with _FakeUpdate("the new version does not start: boom — back on aaaaaaaa"):
        restarted: list[int] = []
        upgrade = web_upgrade.Upgrade(
            lambda kind, **payload: None,
            C.Runner,
            app=Path(tempfile.mkdtemp()),
            reboot=lambda: restarted.append(1),
            poll=0.02,
        )
        upgrade.start()
        _until(lambda: upgrade.phase == "failed")
        assert "back on aaaaaaaa" in upgrade.error
        assert any("failed:" in line for line in upgrade.progress()["log"])
        assert "failed:" in web_upgrade.log_path().read_text(encoding="utf-8"), "no log to read"
        assert not restarted, "the console was restarted onto a version that was taken back"
        offer = upgrade.offer(local=False)
        assert offer["available"] and not offer["automatic"] and offer["command"] == "ponos update"


@case
def the_update_endpoint_answers_only_this_machine_and_the_console_page() -> None:
    """The one write that replaces the code answering it: loopback, the guard
    header, and an `Origin` that is the console's own — and a body that
    chooses nothing."""
    import urllib.error
    import urllib.request

    from ponos.web import app as web_app

    started: list[int] = []

    class Upgrade:
        def start(self) -> dict[str, str]:
            started.append(1)
            return {"phase": "waiting"}

        def cancel(self) -> None:
            raise RuntimeError("the update is no longer waiting")

    api = _bare_api(_TalkClient([]))
    api._upgrade = Upgrade()  # type: ignore[assignment]  # a fake: only start and cancel
    console = web_app.Console(("127.0.0.1", 0), api, "tok")
    threading.Thread(target=console.serve_forever, daemon=True).start()
    port = console.server_address[1]

    def post(path: str, **headers: str) -> int:
        sent = {"Authorization": "Bearer tok", "Content-Type": "application/json", **headers}
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}",
            data=b'{"command": "rm -rf ~"}',
            headers=sent,
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                status: int = response.status
                return status
        except urllib.error.HTTPError as error:
            return error.code

    guard = {"X-Ponos": "1"}
    try:
        assert post("/api/update") == 403, "a form posted from another page"
        assert post("/api/update", Origin="http://evil.example", **guard) == 403
        # `tailscale serve`, or a proxy on this machine, relays from loopback.
        relayed = {"X-Forwarded-For": "100.64.0.3", **guard}
        assert post("/api/update", **relayed) == 403, "a request relayed by a proxy"
        assert post("/api/update/cancel", **relayed) == 403
        assert not started
        assert post("/api/update", Origin=f"http://127.0.0.1:{port}", **guard) == 200
        assert post("/api/update", **guard) == 200, "a script with the token sends no Origin"
        assert post("/api/update/cancel", **guard) == 409
    finally:
        console.shutdown()
        console.server_close()
    assert len(started) == 2

    for address, local in (
        ("127.0.0.1", True),
        ("::1", True),
        ("192.168.1.20", False),
        ("100.64.0.3", False),
    ):
        assert web_app.is_local(address) is local, address


# -- the optional extras, declared and kept by every update ---------------------

# An installer that "installs" a package called fake-extra when it is given the
# extra's file: a dist-info and a module in the environment's site-packages. A
# Python script: the PATH of these tests holds nothing a shell script would call.
_FAKE_UV = """#!{python}
import os, sys, pathlib
arguments = sys.argv[1:]
with open(os.environ["FAKE_UV_LOG"], "a") as log:
    log.write(" ".join(arguments) + "\\n")
python = arguments[arguments.index("--python") + 1]
requirements = arguments[arguments.index("-r") + 1]
if requirements.endswith("-fakeextra.txt"):
    site = next(pathlib.Path(python).parent.parent.glob("lib/python*/site-packages"))
    (site / "fake_extra-1.0.dist-info").mkdir()
    (site / "fake_extra-1.0.dist-info" / "METADATA").write_text(
        "Metadata-Version: 2.1\\nName: fake-extra\\nVersion: 1.0\\n"
    )
    (site / "fake_extra.py").write_text("READY = True\\n")
"""


def _with_extra(work: Path) -> None:
    """A version that offers the `fakeextra` extra, as pyproject.toml and its export say."""
    (work / "requirements.txt").write_text("a-package==1.0\n", encoding="utf-8")
    (work / "requirements-fakeextra.txt").write_text(
        "a-package==1.0\nfake-extra==1.0\n", encoding="utf-8"
    )
    (work / "pyproject.toml").write_text(
        '[project]\nname = "x"\n[project.optional-dependencies]\nfakeextra = ["fake-extra>=1"]\n',
        encoding="utf-8",
    )


def _has_module(version: Path) -> bool:
    from ponos import environment

    done = subprocess.run(
        [
            str(environment.python(version)),
            "-I",
            "-c",
            "import importlib.util as u; raise SystemExit(u.find_spec('fake_extra') is None)",
        ],
        capture_output=True,
    )
    return done.returncode == 0


@contextmanager
def _fake_installer() -> Iterator[Path]:
    from ponos import environment

    with tempfile.TemporaryDirectory() as directory:
        script = Path(directory) / "uv"
        script.write_text(_FAKE_UV.replace("{python}", sys.executable), encoding="utf-8")
        script.chmod(0o755)
        log = Path(directory) / "log"
        os.environ["FAKE_UV_LOG"] = str(log)
        original = environment.uv
        environment.uv = lambda: str(script)
        try:
            yield log
        finally:
            environment.uv = original
            os.environ.pop("FAKE_UV_LOG", None)


@case
def an_update_installs_the_declared_extras_into_the_new_environment(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """A package installed by hand disappeared at every update: the environment is made anew.

    With `[install] extras` the new version's environment holds the extra
    before `app` points at it, and an extra that cannot be installed is said
    without refusing the update.
    """
    from ponos import environment

    commit, app, _first = installation
    with _fake_installer() as log:
        path = C.config_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('[install]\nextras = ["fakeextra"]\n', encoding="utf-8")
        second = commit("two", _with_extra)
        assert update.install(update.check(app, "main"), 600, app) == ""
        assert _head(app) == second
        assert _has_module(app.resolve()), "the new environment was built without the extra"
        assert "-fakeextra.txt" in log.read_text()
        assert environment.failures(app.resolve()) == {}

        # An extra the version does not offer: the update is made, the lack is said.
        path.write_text('[install]\nextras = ["fakeextra", "nothing"]\n', encoding="utf-8")
        third = commit("three")
        assert update.install(update.check(app, "main"), 600, app) == ""
        assert _head(app) == third and _has_module(app.resolve())
        lost = environment.failures(app.resolve())
        assert list(lost) == ["nothing"] and "no `nothing` extra" in lost["nothing"], lost
        assert "`nothing` extra is not installed" in environment.describe_failures(lost)


@case
def an_extra_installed_by_hand_is_declared_and_kept_by_the_next_update(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """An extra installed by hand, no line in the config: it must survive.

    The first update that finds the environment in use holding an extra
    declares it, and installs it into the new one. When the update was made by
    the code before, which declared nothing, the first pass of the new code
    reads it from the version kept for going back.
    """
    from ponos import environment

    commit, app, _first = installation
    with _fake_installer():
        commit("two", _with_extra)
        assert update.install(update.check(app, "main"), 600, app) == ""
        current = app.resolve()
        assert environment.declared() is None and not _has_module(current)
        # By hand, as `pip install` does.
        site = next((current / environment.VENV / "lib").glob("python*/site-packages"))
        (site / "fake_extra.py").write_text("READY = True\n", encoding="utf-8")
        (site / "fake_extra-1.0.dist-info").mkdir()
        (site / "fake_extra-1.0.dist-info" / "METADATA").write_text(
            "Metadata-Version: 2.1\nName: fake-extra\nVersion: 1.0\n", encoding="utf-8"
        )
        assert _has_module(current)

        commit("three")
        assert update.install(update.check(app, "main"), 600, app) == ""
        assert environment.declared() == ["fakeextra"], "the extra in use was not declared"
        assert _has_module(app.resolve()), "the update erased the extra"

        # Updated by code that declared nothing: the extra is gone from the version in
        # use, the version kept for going back still has it.
        C.config_path().unlink()
        site = next((app.resolve() / environment.VENV / "lib").glob("python*/site-packages"))
        shutil.rmtree(site / "fake_extra-1.0.dist-info")
        (site / "fake_extra.py").unlink()
        assert not _has_module(app.resolve())
        lost, fresh = environment.sync(app.resolve())
        assert lost == {} and fresh
        assert environment.declared() == ["fakeextra"] and _has_module(app.resolve())
        assert environment.sync(app.resolve()) == ({}, False), "checked again at every pass"


@case
def an_installation_that_still_declares_the_voice_starts_and_updates(
    installation: tuple[Callable[..., str], Path, str],
) -> None:
    """`[speech]` and the `voice` extra are gone; a file that has them is left working.

    The configuration loads and is still saved from the console, the update is
    made without a missing extra to report — even when the version that made the
    environment, which knew the extra, wrote that this one does not offer it.
    """
    from ponos import environment

    commit, app, _first = installation
    path = C.config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "[runner]\nmax_concurrent = 2\n\n"
        '[speech]\nenabled = true\nvoice_fr = "fr_FR-siwis-medium"\nspeed = 120\n\n'
        '[install]\nextras = ["voice", "fakeextra"]\n',
        encoding="utf-8",
    )
    assert C.load(path).runner.max_concurrent == 2
    C.edit(path, [("runner", "max_concurrent", 3)])
    assert C.load(path).runner.max_concurrent == 3
    assert "[speech]" in path.read_text(encoding="utf-8"), "a save takes nothing out"

    told: list[str] = []
    original, update.app_dir = update.app_dir, lambda: app
    try:
        with _fake_installer():
            second = commit("two", _with_extra)
            assert update.install(update.check(app, "main"), 600, app) == ""
            assert _head(app) == second and _has_module(app.resolve()), "the other extra is kept"
            assert environment.failures(app.resolve()) == {}

            # What the version before this one leaves behind it.
            left = app.resolve() / environment.VENV / environment.EXTRA_FAILURES
            left.write_text('{"voice": "this version has no `voice` extra"}', encoding="utf-8")
            assert environment.failures(app.resolve()) == {}
            assert update.heal_extras(lambda title, said: told.append(said)) == ""
            assert told == [] and not left.exists()

            # The voice alone is nothing to install.
            path.write_text('[install]\nextras = ["voice"]\n', encoding="utf-8")
            third = commit("three")
            assert update.install(update.check(app, "main"), 600, app) == ""
            assert _head(app) == third and environment.failures(app.resolve()) == {}
            assert update.heal_extras(lambda title, said: told.append(said)) == "" and told == []
    finally:
        update.app_dir = original
