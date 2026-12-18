"""`orca.py`: the screen reader given back as it was, with `gsettings` and `systemctl` standing in."""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from support import case

from ponos import config as config_module
from ponos import orca


@contextmanager
def _desktop(*, orca_on: bool, gnome: bool = True, binary: bool = True) -> Iterator[Path]:
    """A PATH with a `gsettings` that keeps its value in a file, and a `systemctl` that logs.

    Yields the directory; `value` holds the setting, `calls` the systemctl lines.
    """
    root = Path(tempfile.mkdtemp())
    bin_dir = root / "bin"
    bin_dir.mkdir()
    (root / "value").write_text("true" if orca_on else "false")
    if gnome:
        _script(
            bin_dir / "gsettings",
            f'[ "$1" = get ] && cat "{root}/value" && exit 0\n'
            f'[ "$1" = set ] && printf %s "$4" > "{root}/value" && exit 0\nexit 1',
        )
    if binary:
        _script(bin_dir / "orca", "exit 0")
    _script(
        bin_dir / "systemctl",
        f'echo "$@" >> "{root}/calls"\n'
        'case "$*" in *stop*) echo stopped > ' + f'"{root}/unit";;esac\n'
        'case "$*" in *disable*) echo disabled > ' + f'"{root}/startup";;esac\n'
        'case "$*" in *is-enabled*) cat "' + f'{root}/startup";; esac\n'
        'case "$*" in *is-active*) cat "' + f'{root}/unit" 2>/dev/null || echo inactive;; esac',
    )
    (root / "unit").write_text("active" if orca_on else "inactive")
    (root / "startup").write_text("enabled" if orca_on else "disabled")
    before = os.environ["PATH"]
    home = os.environ.get("XDG_STATE_HOME")
    # Only the stand-ins: this machine's own gsettings and orca must not answer.
    (bin_dir / "cat").symlink_to(shutil.which("cat") or "/usr/bin/cat")
    os.environ["PATH"] = str(bin_dir)
    os.environ["XDG_STATE_HOME"] = str(root / "state")
    try:
        yield root
    finally:
        os.environ["PATH"] = before
        if home is None:
            os.environ.pop("XDG_STATE_HOME", None)
        else:
            os.environ["XDG_STATE_HOME"] = home


def _script(path: Path, body: str) -> None:
    path.write_text(f"#!/bin/sh\n{body}\n")
    path.chmod(0o755)


def _set(root: Path) -> str:
    return (root / "value").read_text()


def _guard(root: Path, name: str, *, computer: bool = True) -> Path:
    path = root / f"{name}.guards.json"
    path.write_text(json.dumps({"computer": computer}))
    return path


@case
def a_session_that_leaves_orca_on_finds_it_off_again() -> None:
    with _desktop(orca_on=False) as root:
        with orca.lease(_guard(root, "a")):
            # What Cua Driver does while it reads the accessibility tree.
            (root / "value").write_text("true")
            assert orca.leased()
        assert _set(root) == "false"
        assert not orca.leased()
        assert not (config_module.state_dir() / "orca.json").exists()


@case
def a_session_that_fails_gives_it_back_too() -> None:
    with _desktop(orca_on=False) as root:
        try:
            with orca.lease(_guard(root, "a")):
                (root / "value").write_text("true")
                raise RuntimeError("the session crashed")
        except RuntimeError:
            pass
        assert _set(root) == "false"


@case
def orca_on_before_the_session_stays_on() -> None:
    with _desktop(orca_on=True) as root:
        with orca.lease(_guard(root, "a")):
            pass
        assert _set(root) == "true"
        assert "stop" not in (root / "calls").read_text() if (root / "calls").exists() else True


@case
def parallel_sessions_restore_once_after_the_last() -> None:
    with _desktop(orca_on=False) as root:
        first, second = _guard(root, "a"), _guard(root, "b")
        with orca.lease(first):
            with orca.lease(second):
                (root / "value").write_text("true")
            assert _set(root) == "true", "the first is still driving"
        assert _set(root) == "false"


@case
def the_first_lease_remembers_what_the_second_would_have_seen() -> None:
    with _desktop(orca_on=False) as root:
        with orca.lease(_guard(root, "a")):
            (root / "value").write_text("true")
            with orca.lease(_guard(root, "b")):
                pass
        assert _set(root) == "false", "`before` is the first lease's, not the second's"


@case
def the_users_own_switch_during_a_session_wins() -> None:
    with _desktop(orca_on=False) as root:
        with orca.lease(_guard(root, "a")):
            assert orca.choose(True) == ""
        assert _set(root) == "true"


@case
def a_session_without_the_desktop_takes_no_lease() -> None:
    with _desktop(orca_on=False) as root:
        with orca.lease(_guard(root, "a", computer=False)):
            assert not orca.leased()
        with orca.lease(None):
            assert not orca.leased()


@case
def a_dead_daemons_lease_is_settled_after_the_grace_period() -> None:
    with _desktop(orca_on=False) as root:
        orca.acquire("lost")
        (root / "value").write_text("true")
        path = config_module.state_dir() / "orca.json"
        held = json.loads(path.read_text())
        # A process that does not exist, and a lease that is not new.
        held["leases"]["lost"] = {"pid": 2**22 + 12345, "at": 1.0}
        path.write_text(json.dumps(held))
        orca.settle()
        assert _set(root) == "false"
        assert not orca.leased()


@case
def a_young_lease_of_a_dead_process_waits_for_the_next_daemon() -> None:
    with _desktop(orca_on=False) as root:
        orca.acquire("adopted")
        path = config_module.state_dir() / "orca.json"
        held = json.loads(path.read_text())
        held["leases"]["adopted"]["pid"] = 2**22 + 12345
        path.write_text(json.dumps(held))
        (root / "value").write_text("true")
        orca.settle()
        assert orca.leased() and _set(root) == "true"
        orca.acquire("adopted")  # the adopting daemon takes it again, `before` kept
        orca.release("adopted")
        assert _set(root) == "false"


@case
def turning_it_off_stops_the_unit_and_reads_the_setting_back() -> None:
    with _desktop(orca_on=True) as root:
        assert orca.state() == orca.ON
        assert orca.switch(False) == ""
        assert _set(root) == "false" and orca.state() == orca.OFF
        assert "--user stop orca.service" in (root / "calls").read_text()
        assert orca.switch(True) == ""
        assert orca.state() == orca.ON


@case
def a_machine_without_gnome_or_orca_breaks_nothing() -> None:
    for gnome, binary in ((False, True), (True, False)):
        with _desktop(orca_on=False, gnome=gnome, binary=binary) as root:
            assert orca.state() == orca.UNAVAILABLE
            assert orca.details() == {"state": orca.UNAVAILABLE}
            assert orca.switch(True)
            with orca.lease(_guard(root, "a")):
                pass
            orca.settle()


@case
def the_doctor_names_orca_left_on_and_the_command_that_turns_it_off() -> None:
    from ponos.health import machine

    with _desktop(orca_on=True) as root:
        [check] = machine._orca()
        assert check.code == "machine.orca" and "ponos computer orca off" in check.steps[0]
        assert _set(root) == "true", "the doctor reports, it does not switch"
        with orca.lease(_guard(root, "a")):
            assert machine._orca() == [], "a session is driving: nothing to say"
    with _desktop(orca_on=False):
        assert machine._orca() == []
    with _desktop(orca_on=True, gnome=False):
        assert machine._orca() == []


@case
def turning_it_off_takes_the_unit_out_of_the_graphical_session() -> None:
    with _desktop(orca_on=True) as root:
        assert orca.details()["startup"] == "enabled"
        assert orca.switch(False) == ""
        assert "--user disable orca.service" in (root / "calls").read_text()
        assert orca.details() == {"state": "off", "service": "stopped", "startup": "disabled"}


@case
def a_session_that_wired_orca_into_the_login_leaves_it_unwired() -> None:
    with _desktop(orca_on=False) as root:
        with orca.lease(_guard(root, "a")):
            (root / "value").write_text("true")
            (root / "startup").write_text("enabled")
            (root / "unit").write_text("active")
        assert _set(root) == "false"
        assert (root / "startup").read_text().strip() == "disabled"


@case
def a_live_detached_session_keeps_its_lease_when_its_daemon_is_gone() -> None:
    import subprocess
    import sys

    with _desktop(orca_on=False) as root:
        orca.acquire("detached")
        (root / "value").write_text("true")
        running = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        try:
            orca.follow("detached", running.pid)
            path = config_module.state_dir() / "orca.json"
            held = json.loads(path.read_text())
            held["leases"]["detached"].update({"pid": 2**22 + 12345, "at": 1.0})
            path.write_text(json.dumps(held))
            orca.settle()
            assert orca.leased() and _set(root) == "true", "the session still drives the desktop"
            running.kill()
            running.wait()
            orca.settle()
            assert not orca.leased() and _set(root) == "false"
        finally:
            running.kill()
            running.wait()
