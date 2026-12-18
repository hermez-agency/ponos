"""Orca, the GNOME screen reader: given back as it was found after a session that drives the desktop.

Cua Driver reads applications through AT-SPI, the accessibility bus, and a
screen reader is what GNOME turns on when something asks for it: on 2026-12-18
a first test left `screen-reader-enabled` at true and `orca.service` wanted by
the graphical session, so Orca came back at the next login, speaking and
moving the focus on its own. Ponos does not decide whether Orca is useful to
anybody — it never turns it on by itself — but it must not leave behind what a
session of its own left on.

**A lease, not a toggle.** A session that is given the desktop takes a lease
(`lease`); the first one notes what Orca was (`before`), the last one to end
puts it back if it is on and was not. With sessions in parallel the state is
therefore restored once, by the last. It is kept in `orca.json` beside the
rest of the state, under a file lock, rather than in memory: a daemon that
dies mid-session leaves its leases there, and `settle` — run by the upkeep —
lets go of those whose process is gone (after a grace period, so that a
session adopted by the next daemon takes its lease again first, and keeps the
`before` of the first).

**The user's word wins.** Switched by hand — the console's switch, `ponos
computer orca on|off` — while a lease is held, the choice is recorded
(`chosen`) and nothing is restored at the end: it is the user's setting now,
not the session's side effect.

**Nothing where there is no Orca.** No `gsettings`, no schema, no `orca`
binary (a container, a server, another desktop): `state` says `unavailable`,
and every function here is a no-op that never raises — a session is not
stopped by an accessibility setting.

**Standard library only**, like computer.py.
"""

from __future__ import annotations

import contextlib
import fcntl
import json
import os
import shutil
import subprocess
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from . import config as config_module
from . import disk

SCHEMA = "org.gnome.desktop.a11y.applications"
KEY = "screen-reader-enabled"
UNIT = "orca.service"

ON, OFF, UNAVAILABLE = "on", "off", "unavailable"

# How long a lease whose process is gone is waited on before it is let go of:
# the time for the next daemon to adopt the session and take the lease again.
GRACE_SECONDS = 120


def _run(command: list[str]) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return None


def state() -> str:
    """`on`, `off`, or `unavailable` — the setting as GNOME says it, now."""
    if not shutil.which("gsettings") or not shutil.which("orca"):
        return UNAVAILABLE
    done = _run(["gsettings", "get", SCHEMA, KEY])
    if done is None or done.returncode:
        return UNAVAILABLE
    return {"true": ON, "false": OFF}.get(done.stdout.strip(), UNAVAILABLE)


def _unit_state(*arguments: str) -> str:
    if not shutil.which("systemctl"):
        return ""
    done = _run(["systemctl", "--user", *arguments, UNIT])
    return done.stdout.strip() if done else ""


def details() -> dict[str, str]:
    """What the page and `ponos computer orca status` say: the setting, the unit, its start-up."""
    found = state()
    if found == UNAVAILABLE:
        return {"state": found}
    return {
        "state": found,
        "service": _unit_state("is-active") or "unknown",
        "startup": _unit_state("is-enabled") or "unknown",
    }


def switch(on: bool) -> str:
    """Turn Orca on or off, then check it; '' when it is as asked, else why it is not.

    Off is the setting, then the unit stopped (the setting alone makes
    GNOME's a11y daemon stop it, but a second is not waited on) and taken out
    of the graphical session's start-up (`disable`), then both read back
    (`is-active`, `is-enabled`): a unit still wanted by the session would bring
    Orca back at the next login. On leaves the start-up to GNOME, which wires
    the unit itself when the setting is true.
    """
    if state() == UNAVAILABLE:
        return "Orca is not available on this machine"
    done = _run(["gsettings", "set", SCHEMA, KEY, "true" if on else "false"])
    if done is None or done.returncode:
        return ((done.stderr if done else "") or "gsettings failed").strip()
    if not on:
        _unit_state("stop")
        # Wanted by the graphical session, it would come back at the next login.
        if _unit_state("is-enabled") == "enabled":
            _unit_state("disable")
        for _ in range(10):
            if _unit_state("is-active") != "active":
                break
            time.sleep(0.3)
        if _unit_state("is-active") == "active":
            return f"{UNIT} is still running"
        if _unit_state("is-enabled") == "enabled":
            return f"{UNIT} is still wanted by the graphical session"
    if state() != (ON if on else OFF):
        return "the setting did not change"
    return ""


# -- the leases ---------------------------------------------------------------------------


def _path() -> Path:
    return config_module.state_dir() / "orca.json"


@contextlib.contextmanager
def _locked() -> Iterator[dict[str, Any]]:
    """The state under an exclusive lock; what the block leaves in it is written back."""
    target = _path()
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            held = json.loads(target.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            held = {}
        if not isinstance(held, dict):
            held = {}
        held.setdefault("leases", {})
        yield held
        if held["leases"]:
            disk.write_atomic(target, json.dumps(held, indent=2))
        else:
            target.unlink(missing_ok=True)


def _alive(pid: object) -> bool:
    if not isinstance(pid, int) or pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        return True
    return True


def _restore(held: dict[str, Any]) -> None:
    """Put Orca back as the first lease found it — unless it was on, or somebody chose."""
    if held.get("before") is False and not held.get("chosen") and state() == ON:
        switch(False)


def acquire(key: str) -> None:
    """Take a lease: the first one notes whether Orca is on, and that the user has not chosen yet."""
    with _locked() as held:
        if not held["leases"]:
            held["before"] = state() == ON
            held["chosen"] = False
        # The session's own process, if a daemon before this one already told it.
        kept = held["leases"].get(key, {}).get("session")
        held["leases"][key] = {"pid": os.getpid(), "at": time.time(), "session": kept}


def follow(key: str, session_pid: int) -> None:
    """Note the process of the detached session a lease is for.

    A daemon that dies leaves its session running (tether.py): the lease is
    not let go of while that process lives, whatever became of the daemon.
    """
    with _locked() as held:
        if key in held["leases"]:
            held["leases"][key]["session"] = session_pid


def release(key: str) -> None:
    """Let go of a lease; the last one to go restores Orca."""
    with _locked() as held:
        held["leases"].pop(key, None)
        if not held["leases"]:
            _restore(held)


def settle() -> None:
    """Let go of the leases of a process that is gone — a daemon that crashed or was killed.

    Called by the upkeep and at the daemon's start. A lease younger than the
    grace period is left: the daemon that replaced the dead one may be about
    to take it again for the session it adopts.
    """
    with _locked() as held:
        if not held["leases"]:
            return
        now = time.time()
        for key, lease in list(held["leases"].items()):
            if (
                not _alive(lease.get("pid"))
                and not _alive(lease.get("session"))
                and now - float(lease.get("at") or 0) > GRACE_SECONDS
            ):
                del held["leases"][key]
        if not held["leases"]:
            _restore(held)


def leased() -> bool:
    """Whether a session that drives the desktop is running (or died and has not been settled)."""
    with _locked() as held:
        return bool(held["leases"])


def choose(on: bool) -> str:
    """The user's own switch — the console, `ponos computer orca` — which wins over a restoration."""
    failed = switch(on)
    if not failed:
        with _locked() as held:
            if held["leases"]:
                held["chosen"] = True
    return failed


def is_driving(guard: Path | None) -> bool:
    """Whether the rules file of a session gives it the desktop."""
    if guard is None:
        return False
    try:
        return json.loads(guard.read_text(encoding="utf-8")).get("computer") is True
    except (OSError, ValueError, AttributeError):
        return False


class Lease:
    """Around a session: Orca is given back as it was if the session had the desktop.

    Whatever goes wrong with the lease itself is swallowed — an accessibility
    setting never stops a ticket.
    """

    def __init__(self, guard: Path | None) -> None:
        self.key = str(guard)
        self.driving = is_driving(guard)
        self.taken = False

    def __enter__(self) -> Lease:
        if self.driving:
            try:
                acquire(self.key)
                self.taken = True
            except OSError:
                pass
        return self

    def follow(self, session_pid: int) -> None:
        if self.taken:
            with contextlib.suppress(OSError):
                follow(self.key, session_pid)

    def __exit__(self, *_: object) -> None:
        if self.taken:
            with contextlib.suppress(OSError):
                release(self.key)


def lease(guard: Path | None) -> Lease:
    return Lease(guard)
