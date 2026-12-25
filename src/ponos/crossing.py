"""Handing this installation over to the Ponos that runs on Node, and taking it back.

Ponos is rewritten in TypeScript, on the same `ponos.db`, the same `config.toml`
and the same vault. This module is the last thing the Python version does:
`ponos update --node`. It is never done unasked — the daemon says that such a
version exists, and a person types the command.

**Nothing is moved before the other version has proved itself.** It is unpacked
beside this one, given its own Node, and tried on a *copy* of the state: its
`trial.js` opens the copied board, configuration and vault, serves the console,
and counts what is left (see `apps/cli/src/trial.ts`). A version that fails there
is deleted, and nobody noticed anything.

**Then the two take turns, and never run together.** The console and the daemon
stop, which is what lets go of the board; the databases and the configuration are
copied to `backups/before-node-…`; the link `app` names the other version, with
the launcher and the units written again from *its* templates, as any update does;
and everything that ran is started again. The daemon has to hold its place and the
console to answer. Otherwise the same steps are walked backwards.

**Going back keeps what was done meanwhile.** Both read the same tables, so the
board is only put back from the copy when this version can no longer read it.

What follows is the same whatever keeps the two processes running: systemd,
launchd, or nothing but the pid files `install.sh` left (`_services`).
"""

from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import signal
import sqlite3
import subprocess
import tarfile
import time
from collections.abc import Callable, Iterator
from datetime import datetime
from pathlib import Path
from typing import Protocol

from . import config, db, disk, environment, git, http, state, update

Say = Callable[[str], None]

# A release of the Ponos on Node: three numbers and no `v`, so that a Python
# version from before this module does not take one for its own next release.
RELEASE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")

# What says, beside the versions, where this installation came from: the Node
# version never prunes the one named here, and calls it to go back.
RECORD = "crossing.json"

COMMAND = "ponos update --node"
COMMAND_BROWSER = "ponos extras add browser"

# How long a service is given to stop (a daemon asked to stop finishes the errand
# in hand, a minute at most), to start, and how long the daemon has to hold.
STOPPING = 90
STARTING = 60
HOLDING = 8


class Refused(Exception):
    """The crossing cannot be made, and nothing was changed."""


# -- is there one -------------------------------------------------------------


def newest_release(tags: list[str]) -> str:
    """The highest `X.Y.Z` of those, "" for none."""
    found = [
        (tuple(int(part) for part in match.groups()), tag.strip())
        for tag in tags
        if (match := RELEASE.match(tag.strip()))
    ]
    return max(found)[1] if found else ""


def offered(app: Path | None = None) -> str:
    """The newest release on Node the last fetch brought, "" when there is none."""
    app = app or update.app_dir()
    if not (app / ".git").exists():
        return ""
    try:
        return newest_release(git.git(["tag", "--list"], app).out.splitlines())
    except (OSError, subprocess.SubprocessError):
        return ""


def describe(tag: str) -> str:
    return f"Ponos {tag} is out and runs on Node: `{COMMAND}` moves this installation to it"


def tell(say: Say, notify: Callable[[str, str], None]) -> None:
    """Say once, for each release on Node, that it exists: the daemon never installs it itself."""
    tag = offered()
    told = config.state_dir() / "node-offered"
    try:
        if not tag or (told.exists() and told.read_text(encoding="utf-8") == tag):
            return
        disk.write_atomic(told, tag)
    except OSError:
        return
    say(f"  ↑ {describe(tag)}")
    notify("Ponos", describe(tag))


# -- the other version, beside this one ---------------------------------------


def _python_version() -> Path:
    """The directory of the Python version in use, or why there is nothing to hand over."""
    if config.in_container():
        raise Refused(update.CONTAINER)
    app = update.app_dir()
    if not app.is_symlink():
        raise Refused(f"{app} was not installed by install.sh: run install.sh again first")
    current = app.resolve()
    if not (current / "src" / "ponos").is_dir():
        raise Refused(f"{current.name} already runs on Node")
    return current


def _follow(app: Path) -> dict[str, str]:
    """What the other version is to follow: this one's repository and branch, or nothing."""
    if not (app / ".git").exists():
        return {"pinned": "installed from a copy"}
    url = git.git(["config", "--get", "remote.origin.url"], app).out.strip()
    branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], app).out.strip()
    if not branch or branch == "HEAD":
        return {"repository": url, "pinned": "pinned to a fixed revision"}
    return {"repository": url, "branch": branch}


def _download(url: str) -> bytes:
    try:
        answer = http.send("releases", "GET", url, timeout=120)
    except http.Unanswered as error:
        raise Refused(f"{url}: {error}") from error
    if answer.status != 200:
        raise Refused(f"{url}: {answer.status} {answer.reason}")
    return answer.body


def _unpack(archive: bytes, expected: str, called: str, target: Path) -> None:
    """The archive's one folder as `target`, once its sum is the published one."""
    if expected and hashlib.sha256(archive).hexdigest() != expected:
        raise Refused(f"{called}: the SHA-256 is not the one published with it")
    aside = target.with_name(f"{target.name}.unpacking")
    update._remove(aside)
    try:
        with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as packed:
            # Before Python 3.11.4 there is no filter to ask for; the sum was checked above.
            packed.extraction_filter = getattr(tarfile, "data_filter", None)
            packed.extractall(aside)
        folders = list(aside.iterdir())
        if len(folders) != 1 or not (folders[0] / "release.json").is_file():
            raise Refused(f"{called} is not a version of Ponos")
        folders[0].rename(target)
    except (OSError, tarfile.TarError) as error:
        raise Refused(f"{called} could not be unpacked: {error}") from error
    finally:
        update._remove(aside)


def _published(url: str) -> str:
    """The repository's releases: GitHub's, or the place a mirror or a test names."""
    page = re.match(
        r"^(?:https://github\.com/|git@github\.com:)([\w.-]+/[\w.-]+?)(?:\.git)?/?$", url
    )
    elsewhere = os.environ.get("PONOS_RELEASES", "")
    if not elsewhere and not page:
        raise Refused(f"{url} is not a GitHub repository: give the archive, {COMMAND} <archive>")
    return elsewhere or f"https://github.com/{page.group(1) if page else ''}/releases/download"


def _build(current: Path, commit: str, target: Path) -> None:
    """The commit of the branch this installation follows, built by its own script."""
    if not git.git(["cat-file", "-e", f"{commit}:packaging/build.sh"], current).ok:
        raise Refused(f"{commit[:8]} has no version of Ponos on Node to build")
    checkout = target.with_name("source-building")
    update._remove(checkout)
    try:
        cloned = git.git(
            ["clone", "--quiet", "--shared", "--no-checkout", str(current), str(checkout)],
            current.parent,
            timeout=300,
        )
        placed = cloned.ok and git.git(["checkout", "--quiet", "--detach", commit], checkout).ok
        if not placed:
            raise Refused(f"{commit[:8]} could not be checked out: {cloned.err}")
        built = git.run(["sh", str(checkout / "packaging" / "build.sh"), str(target)], timeout=1800)
        if not built.ok:
            raise Refused(f"{commit[:8]} could not be built: {_last(built.err or built.out)}")
    finally:
        update._remove(checkout)


def _last(text: str) -> str:
    lines = [line for line in text.strip().splitlines() if line.strip()]
    return lines[-1] if lines else "it said nothing"


def _bring(current: Path, archive: Path | None, channel: str, target: Path, say: Say) -> None:
    if archive:
        beside = archive.with_name(f"{archive.name}.sha256")
        try:
            expected = beside.read_text(encoding="utf-8").split()[0] if beside.exists() else ""
            _unpack(archive.read_bytes(), expected, archive.name, target)
        except (OSError, IndexError) as error:
            raise Refused(f"{archive} cannot be read: {error}") from error
        return
    follow = _follow(current)
    if follow.get("pinned") and channel == "main":
        raise Refused(
            f"{current.name} is {follow['pinned']}: give the archive, {COMMAND} <archive>"
        )
    branch = follow.get("branch", "") if channel == "main" else ""
    wanted = ["origin", branch] if branch else ["--tags", "origin"]
    fetched = git.git(["fetch", "--quiet", *wanted], current, timeout=120)
    for _ in range(5):
        # The console and the daemon look on their own, and git does not wait for another git.
        if fetched.ok or ".lock" not in fetched.err:
            break
        time.sleep(3)
        fetched = git.git(["fetch", "--quiet", *wanted], current, timeout=120)
    if not fetched.ok:
        raise Refused(f"git fetch: {fetched.err or fetched.out}")
    if branch:
        commit = git.git(["rev-parse", "FETCH_HEAD"], current).out
        say(f"building {commit[:8]} of {branch} — a few minutes")
        _build(current, commit, target)
        return
    tag = offered(current)
    if not tag:
        raise Refused("no version of Ponos on Node is released yet")
    say(f"downloading Ponos {tag}")
    address = f"{_published(follow.get('repository', ''))}/{tag}/ponos-{tag}.tar.gz"
    published = _download(f"{address}.sha256").decode("ascii", "replace").split()
    if not published:
        raise Refused(f"{address}.sha256 is empty")
    _unpack(_download(address), published[0], address, target)


def _prepare(current: Path, archive: Path | None, channel: str, say: Say) -> Path:
    """The version on Node, in its own directory and tried — or `Refused`, and nothing left of it."""
    app = update.app_dir()
    staging = app.with_name(f"{app.name}-node.partial")
    update._remove(staging)
    version: Path | None = None
    try:
        _bring(current, archive, channel, staging, say)
        said = json.loads((staging / "release.json").read_text(encoding="utf-8"))
        disk.write_atomic(staging / "follow.json", json.dumps(_follow(current)), mode=0o644)
        say("installing its Node beside it")
        ready = git.run(["sh", str(staging / "setup.sh")], timeout=900)
        if not ready.ok:
            raise Refused(_last(ready.err or ready.out))
        version = app.with_name(f"{app.name}-{str(said['commit'])[:12]}")
        if version.exists():
            version = version.with_name(f"{version.name}-{int(time.time())}")
        staging.rename(version)
        say(f"trying Ponos {said['version']} on a copy of this board")
        tried = git.run(
            [str(version / ".node" / "bin" / "node"), str(version / "dist" / "trial.js")],
            timeout=1800,
        )
        if not tried.ok:
            raise Refused(f"Ponos {said['version']} does not work here: {_last(tried.err)}")
        say(f"  {_last(tried.out)}")
        if "browser" in (environment.declared() or []):
            # Its Playwright wants a Chromium of its own; worth no failure, doctor says what lacks.
            words = ["extras", "add", "browser"]
            node = str(version / ".node" / "bin" / "node")
            got = git.run([node, str(version / "dist" / "main.js"), *words], timeout=900)
            if not got.ok:
                say(f"! the browser of Ponos is not there yet: {COMMAND_BROWSER}")
        return version
    except (OSError, ValueError, KeyError) as error:
        if version:
            update._remove(version)
        raise Refused(f"the new version could not be prepared: {error}") from error
    except (Refused, subprocess.SubprocessError):
        if version:
            update._remove(version)
        raise
    finally:
        update._remove(staging)


# -- what keeps the two processes running -------------------------------------


class Services(Protocol):
    """The daemon and the console, stopped together and started as they were."""

    daemon: bool
    console: bool

    def stop(self) -> None: ...
    def start(self) -> None: ...


class _Systemd:
    def __init__(self) -> None:
        self.active = [unit for unit in update.UNITS if self._is_active(unit)]
        self.daemon = "ponos.service" in self.active
        self.console = "ponos-web.service" in self.active

    @staticmethod
    def _is_active(unit: str) -> bool:
        said = git.run(["systemctl", "--user", "is-active", unit], timeout=30).out
        # A daemon that failed and is about to be started again is one that runs.
        return said in ("active", "activating", "reloading")

    def stop(self) -> None:
        git.run(["systemctl", "--user", "stop", *update.UNITS], timeout=STOPPING + 60)

    def start(self) -> None:
        if not self.active:
            return
        # One that failed several times in a row is refused a start until this.
        git.run(["systemctl", "--user", "reset-failed", *self.active], timeout=30)
        git.run(["systemctl", "--user", "start", *self.active], timeout=STARTING)


class _Launchd:
    def __init__(self) -> None:
        folder = Path.home() / "Library" / "LaunchAgents"
        listed = git.run(["launchctl", "list"], timeout=30).out
        labels = [label for label in ("app.ponos.run", "app.ponos.web") if label in listed]
        self.agents = [folder / f"{label}.plist" for label in labels]
        self.daemon = "app.ponos.run" in labels
        self.console = "app.ponos.web" in labels

    def stop(self) -> None:
        for agent in self.agents:
            git.run(["launchctl", "unload", str(agent)], timeout=STOPPING)

    def start(self) -> None:
        for agent in self.agents:
            git.run(["launchctl", "load", "-w", str(agent)], timeout=30)


class _Background:
    """What `install.sh` started where there is neither: a pid file for each."""

    WORDS = {"run": ["daemon"], "serve": ["service", "run"]}
    # A console on Node replaces itself by its server: `node …/@ponos/console/server.js`.
    SERVER = "/@ponos/console/server.js"

    def __init__(self) -> None:
        self.folder = config.state_dir() / "web"
        self.pids = {name: self._pid(name) for name in self.WORDS}
        self.daemon = self.pids["run"] > 0
        self.console = self.pids["serve"] > 0
        self.names = [name for name, pid in self.pids.items() if pid]

    def _pid(self, name: str) -> int:
        """The process of that file, 0 when its number went to somebody else's."""
        try:
            pid = int((self.folder / f"{name}.pid").read_text(encoding="utf-8").strip())
        except (OSError, ValueError):
            return 0
        said = git.run(["ps", "-p", str(pid), "-o", "args="], timeout=10).out
        ours = self.WORDS[name][0] in said.split() or (name == "serve" and self.SERVER in said)
        return pid if ours else 0

    def stop(self) -> None:
        for name in self.names:
            pid = self._pid(name)
            if pid:
                _end(pid)

    def start(self) -> None:
        binary = update.launcher()
        if binary is None:
            return
        disk.private_dir(self.folder)
        for name in self.names:
            with open(self.folder / f"{name}.log", "ab", opener=disk.opener()) as log:
                started = subprocess.Popen(
                    [str(binary), *self.WORDS[name]],
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=log,
                    cwd=Path.home(),
                    start_new_session=True,
                )
            disk.write_atomic(self.folder / f"{name}.pid", str(started.pid))


def _end(pid: int) -> None:
    """Asked to stop, and only killed once it has had the time to finish."""
    for asked, patience in ((signal.SIGTERM, STOPPING), (signal.SIGKILL, 10)):
        try:
            os.kill(pid, asked)
        except ProcessLookupError:
            return
        until = time.monotonic() + patience
        while time.monotonic() < until:
            with contextlib.suppress(ChildProcessError):
                os.waitpid(pid, os.WNOHANG)
            if not _alive(pid):
                return
            time.sleep(0.2)


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    # Ended and not reaped, in a container whose first process reaps nobody.
    return not git.run(["ps", "-p", str(pid), "-o", "stat="], timeout=10).out.startswith("Z")


def _services() -> Services:
    if shutil.which("systemctl") and (update.units_dir() / "ponos.service").exists():
        if git.run(["systemctl", "--user", "show-environment"], timeout=30).ok:
            if not update.owns_units():
                raise Refused("; ".join(update.left_alone()))
            return _Systemd()
    if shutil.which("launchctl"):
        return _Launchd()
    return _Background()


def _refuse_from_inside() -> None:
    """Refuse to run in what is about to be stopped: a terminal or a command of the console."""
    try:
        group = Path("/proc/self/cgroup").read_text(encoding="utf-8")
    except OSError:
        group = ""
    inside = any(unit in group for unit in update.UNITS)
    background = _Background().pids.values()
    pid = os.getpid()
    while pid > 1 and not inside:
        inside = pid in background
        parent = git.run(["ps", "-p", str(pid), "-o", "ppid="], timeout=10).out
        pid = int(parent) if parent.isdigit() else 0
    if inside:
        raise Refused(
            "this stops the console and the daemon, and this command would go with them: "
            "type it in a terminal of the machine, not in the console"
        )


# -- the state, copied and put back -------------------------------------------

DATABASES = ("ponos.db", "vault.db")


def _copy_database(source: Path, target: Path) -> None:
    reading = sqlite3.connect(f"{source.as_uri()}?mode=ro", uri=True)
    try:
        writing = sqlite3.connect(target)
        try:
            reading.backup(writing)
        finally:
            writing.close()
    finally:
        reading.close()


def _back_up(name: str) -> Path:
    """The databases and the configuration as they are, in a directory of their own."""
    home = config.state_dir()
    kept = disk.private_dir(disk.private_dir(home / "backups") / name)
    for database in DATABASES:
        if (home / database).exists():
            _copy_database(home / database, kept / database)
            (kept / database).chmod(0o600)
    settings = disk.private_dir(kept / "config")
    for path in config.config_path().parent.glob("*"):
        if path.is_file():
            shutil.copy2(path, settings / path.name)
    return kept


def _schema(database: Path) -> list[str]:
    reading = sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)
    try:
        rows = reading.execute(
            "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
        return [f"{name} {sql}" for name, sql in rows]
    finally:
        reading.close()


def _restore(kept: Path) -> list[str]:
    """Put back what the other version left in a form this one cannot read; what that was.

    A database whose tables are the ones of the copy is kept as it is: what was
    written in it since is somebody's work. One that is replaced is set aside
    in the backup, never deleted.
    """
    home, put_back = config.state_dir(), []
    for database in DATABASES:
        copy, live = kept / database, home / database
        if not copy.exists():
            continue
        try:
            same = _schema(copy) == _schema(live)
        except sqlite3.Error:
            same = False
        if same:
            continue
        for suffix in ("", "-wal", "-shm"):
            left = live.with_name(live.name + suffix)
            if left.exists():
                shutil.move(left, kept / f"{database}.replaced{suffix}")
        shutil.copy2(copy, live)
        put_back.append(database)
    try:
        config.load()
    except config.ConfigError:
        path = config.config_path()
        if (kept / "config" / path.name).exists():
            shutil.copy2(kept / "config" / path.name, path)
            put_back.append(path.name)
    return put_back


# -- one stopped, the other started -------------------------------------------


def _busy() -> str:
    going = len(state.going())
    if not going:
        return ""
    return (
        f"{going} ticket(s) in progress: let them finish, or save them with "
        "`ponos pause --now`, then try again"
    )


def _console() -> str:
    web = config.load().web
    host = "127.0.0.1" if web.host in ("0.0.0.0", "::", "") else web.host
    return f"http://{host}:{web.port}/healthz"


def _holds(services: Services) -> str:
    """What does not run of what was started: "" once the daemon holds and the console answers."""
    if services.console:
        address = _console()
        if not _within(STARTING, lambda: _answers(address)):
            return f"its console does not answer on {address}"
    if services.daemon:
        since = 0.0
        holder = 0
        until = time.monotonic() + STARTING
        while time.monotonic() < until:
            pid = int(state.scheduler().get("pid") or 0)
            if not pid or pid != holder:
                holder, since = pid, time.monotonic()
            elif time.monotonic() - since >= HOLDING:
                return ""
            time.sleep(0.5)
        return "its daemon does not stay up"
    return ""


def _within(seconds: float, asked: Callable[[], bool]) -> bool:
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if asked():
            return True
        time.sleep(0.5)
    return False


def _answers(address: str) -> bool:
    try:
        # Asked once: whoever waits for it asks again, and one stopped is an answer too.
        return http.send("console", "GET", address, timeout=3, attempts=1).status == 200
    except http.Unanswered:
        return False


def _use(app: Path, version: Path) -> None:
    update._switch(app, version)
    update._regenerate(0, app)


def _swap(app: Path, target: Path, name: str, say: Say) -> Path:
    """Put `target` in use in place of what `app` names; the backup taken — or `Refused`, all as before."""
    previous = app.resolve()
    services = _services()
    say("stopping the console and the daemon")
    services.stop()
    kept: Path | None = None
    try:
        holder = state.scheduler().get("pid")
        if holder:
            raise Refused(f"a daemon started by hand still runs (pid {holder}): stop it first")
        if _answers(_console()):
            raise Refused(f"a console started by hand still answers on {_console()}: stop it first")
        busy = _busy()
        if busy:
            raise Refused(busy)
        kept = _back_up(name)
        say(f"the databases and the configuration are copied in {kept}")
        _use(app, target)
        say("starting it")
        services.start()
        problem = _holds(services)
        if problem:
            raise Refused(problem)
        return kept
    except BaseException as error:
        # Whatever it was, an interruption included: this machine runs tickets again.
        say(f"going back: {error or type(error).__name__}")
        services.stop()
        _use(app, previous)
        put_back = _restore(kept) if kept else []
        if put_back:
            say(f"put back from the copy: {', '.join(put_back)}")
        services.start()
        after = _holds(services)
        if after:
            say(f"! {previous.name} is back in place, but {after}")
        if isinstance(error, (Refused, OSError, sqlite3.Error, subprocess.SubprocessError)):
            raise Refused(f"{error} — back on {previous.name}, nothing lost") from error
        raise


@contextlib.contextmanager
def _undisturbed() -> Iterator[None]:
    """A terminal closed half-way does not stop it half-way."""
    before = signal.signal(signal.SIGHUP, signal.SIG_IGN)
    try:
        yield
    finally:
        signal.signal(signal.SIGHUP, before)


def _quietly(say: Say) -> Say:
    """`say`, for as long as somebody is there to read it."""

    def said(line: str) -> None:
        with contextlib.suppress(OSError):
            say(line)

    return said


def cross(archive: Path | None, channel: str, *, say: Say) -> Path:
    """Move this installation to the Ponos on Node; its directory. `Refused` says why not."""
    say = _quietly(say)
    current = _python_version()
    _refuse_from_inside()
    busy = _busy()
    if busy:
        raise Refused(busy)
    app = update.app_dir()
    record = app.with_name(RECORD)
    try:
        with state.installing(), _undisturbed():
            version = _prepare(current, archive, channel, say)
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            # Before it starts: it reads there which version it must never delete.
            disk.write_atomic(record, json.dumps({"python": current.name, "node": version.name}))
            commit = str(json.loads((version / "release.json").read_text())["commit"])
            before = update.remembered()
            update.remember(update.Status(current=commit, latest=commit))
            try:
                kept = _swap(app, version, f"before-node-{stamp}", say)
            except BaseException:
                record.unlink(missing_ok=True)
                update.remember(before)
                update._remove(version)
                raise
            written = {"python": current.name, "node": version.name, "backup": str(kept)}
            disk.write_atomic(record, json.dumps({**written, "at": stamp}))
            update._prune(app, keep={version, current})
            return version
    except state.Busy as error:
        raise Refused(str(error)) from error


def _readable() -> None:
    """Raise when this code does not know a migration the board went through.

    Asked of the file, which another program writes: `db` only looks once in a process.
    """
    if not db.path().exists():
        return
    reading = sqlite3.connect(f"{db.path().as_uri()}?mode=ro", uri=True)
    try:
        db._refuse_newer(reading, [db.name(migration) for migration in db.MIGRATIONS])
    finally:
        reading.close()


def back(*, say: Say) -> Path:
    """Put this Python version in use again, in place of the one on Node. `Refused` says why not."""
    say = _quietly(say)
    app = update.app_dir()
    here = Path(__file__).resolve().parents[2]
    if config.in_container() or not app.is_symlink():
        raise Refused(
            update.CONTAINER if config.in_container() else f"{app} is not an installation"
        )
    if app.resolve() == here or (app.resolve() / "src" / "ponos").is_dir():
        raise Refused(f"{app.resolve().name} runs on Python already")
    _refuse_from_inside()
    busy = _busy()
    if busy:
        raise Refused(busy)
    record = app.with_name(RECORD)
    try:
        _readable()
        config.load()
    except (*db.ERRORS, config.ConfigError) as error:
        backup = ""
        with contextlib.suppress(OSError, ValueError):
            backup = str(json.loads(record.read_text(encoding="utf-8")).get("backup") or "")
        copied = f" The state as it was before the crossing is in {backup}." if backup else ""
        raise Refused(
            f"this version cannot read what the one on Node has written since: {error}.{copied}"
        ) from error
    try:
        with state.installing(), _undisturbed():
            _swap(app, here, f"before-python-{datetime.now().strftime('%Y%m%d-%H%M%S')}", say)
            head = git.git(["rev-parse", "HEAD"], here).out if (here / ".git").exists() else ""
            update.remember(update.Status(current=head, latest=head))
            return here
    except state.Busy as error:
        raise Refused(str(error)) from error
