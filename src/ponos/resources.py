"""What the machine has left, and whether it can still reach anybody.

Four questions a pass asks before it trusts a session, none of them about the
ticket: is there memory for one more, are the cores not already drowning (on
23 October seven sessions took the load to 74 on twenty of them, and every
session and every e2e timeout stretched with it), did the network go away under
the last one, and was it the kernel that killed it. A session that dies on exit code 137
says only that it was killed; with eight of them, `tsc`, `vitest` and PHPUnit
side by side the likeliest killer is the OOM killer, and a ticket blocked on
"killed" sends somebody looking for a bug that is not in the ticket.

And one answer it gives every session it starts: how many workers its tests may
take, its part of the cores (`share`), so that the sessions side by side do not
each spread their suite over the whole machine. Its part of those that are
running, not of those that could: a session alone on twenty cores held to one
worker because fifteen places exist waits a quarter of an hour on its tests, and
is cut by its time limit with its code finished.

Everything here answers "I do not know" rather than raising — an unreadable
`/proc/meminfo`, a machine with no `journalctl`, a firewall that eats probes —
because a guard that can itself stop the runner is worse than no guard. Linux
is the one platform the runner lives on, and the one `/proc/meminfo` exists on.
"""

from __future__ import annotations

import os
import re
import shutil
import signal
import socket
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

MEMINFO = "/proc/meminfo"

# Where "can this machine reach anybody" is asked: Anthropic, which a session
# cannot do without, and GitHub, which is the other half of a ticket. Either one
# answering is a network; both silent is not one.
ANTHROPIC = ("api.anthropic.com", 443)
GITHUB = ("api.github.com", 443)

# What bounds a session's workers, however free the machine looks at its launch:
# the sessions that start after it take their part without taking back its own.
WORKERS_AT_MOST = 8
# A worker is a test process with, in a browser suite, a Chrome of its own.
WORKER_MB = 1024


def available_mb(path: str = MEMINFO) -> int | None:
    """Memory a new process can get without swapping, in MB — None when unknown.

    `MemAvailable`, not `MemFree`: the page cache is free memory the kernel
    gives back on demand, and a machine that has been up for a week has almost
    none of the second and plenty of the first.
    """
    try:
        with open(path, encoding="ascii", errors="replace") as handle:
            for line in handle:
                if line.startswith("MemAvailable:"):
                    return int(line.split()[1]) // 1024
    except (OSError, ValueError, IndexError):
        pass
    return None


def short_of_memory(minimum_mb: int) -> int | None:
    """What is available when it is under `minimum_mb`, else None.

    Zero switches the guard off, and so does a machine that cannot say.
    """
    if minimum_mb <= 0:
        return None
    free = available_mb()
    return free if free is not None and free < minimum_mb else None


def disk_mb(path: Path) -> tuple[int, int] | None:
    """(free, total) in MB on the filesystem `path` lives on — None when unknown.

    Asked of the nearest directory that exists: the state directory is made by
    the first ticket, and a guard that cannot be asked before it must not read
    that as "full".
    """
    probe = path
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    try:
        usage = shutil.disk_usage(probe)
    except OSError:
        return None
    return usage.free // 1_000_000, usage.total // 1_000_000


def short_of_disk(minimum_mb: int, path: Path) -> int | None:
    """What is free when it is under `minimum_mb`, else None — as `short_of_memory`."""
    if minimum_mb <= 0:
        return None
    measured = disk_mb(path)
    return measured[0] if measured is not None and measured[0] < minimum_mb else None


def cores() -> int:
    """The cores this process may use, as `nproc` counts them.

    The ones the scheduler lets it run on, not every core the machine has: a
    runner pinned to eight of twenty must not believe it has twenty.
    """
    try:
        found = len(os.sched_getaffinity(0))
    except (OSError, AttributeError):
        found = os.cpu_count() or 1
    return max(1, found)


def load() -> tuple[float, int] | None:
    """(load over the last minute, cores this process may use) — None when unknown."""
    try:
        minute = os.getloadavg()[0]
    except (OSError, AttributeError):
        return None
    return minute, cores()


def share(workers: int, running: int, concurrent: int) -> int:
    """How many test workers one session may start: `workers`, or its part of the cores.

    Zero is the part: the cores divided among the `running` sessions, this one
    included, and one more that may start next — while `max_concurrent` still
    has a place for it. Never more than `WORKERS_AT_MOST`, nor than the free
    memory holds; one at the least. Every runner a session calls takes a worker
    per core when nobody says otherwise — Vitest, Playwright, `pytest -n auto` —
    and seven of them each believing they had twenty cores is how the load
    reached 74.
    """
    if workers > 0:
        return workers
    running = max(1, running)
    sharing = max(running, min(running + 1, concurrent))
    most = WORKERS_AT_MOST
    free = available_mb()
    if free is not None:
        most = min(most, free // WORKER_MB)
    return max(1, min(cores() // sharing, most))


def overloaded(per_core: float) -> tuple[float, int] | None:
    """(load, cores) when the load is over `per_core` times the cores, else None.

    As `short_of_memory`: zero switches the guard off, and so does a machine
    that cannot say.
    """
    if per_core <= 0:
        return None
    measured = load()
    return measured if measured is not None and measured[0] > per_core * measured[1] else None


def reachable(timeout: float = 3.0) -> bool:
    """Does a connection to Anthropic, or to GitHub, open at all?

    A TCP connection rather than an HTTP request: it needs no token, costs
    nothing against a rate limit, and says exactly what is asked — that the
    name resolves and the route is there.
    """
    for host, port in (ANTHROPIC, GITHUB):
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


_NETWORK = re.compile(
    r"could not resolve host|name resolution|network is unreachable|connection (?:timed out|refused|reset)"
    r"|failed to connect|unable to access|no route to host",
    re.IGNORECASE,
)


def network_error(text: str) -> bool:
    """Does what a command printed read as the network being away?"""
    return bool(_NETWORK.search(text or ""))


_API_CUT = re.compile(
    r"EAI_AGAIN|ECONNRESET|ENOTFOUND|ETIMEDOUT|ECONNABORTED|EHOSTUNREACH|ENETUNREACH"
    r"|can'?t reach the API server|unable to connect to api|connection error"
    r"|overloaded_error|\boverloaded\b|API Error:?\s*\(?5\d\d"
    r"|(?:status|error|code)\W{0,3}5(?:0[0234]|29)\b|socket hang up",
    re.IGNORECASE,
)


def api_cut(text: str) -> bool:
    """Does what a session ended on read as the network or the API being away?

    EAI_AGAIN and its kin, an overloaded API, a 5xx: the cause is not the
    ticket's and a later try may well work, unlike a refusal or a question.
    """
    return bool(_API_CUT.search(text or ""))


def signal_name(code: int) -> str:
    """A process's exit status said as the signal that ended it, or ''.

    Two spellings of the same thing: `subprocess` reports a death by signal as
    a negative number, and a shell — or a container's init — reports it as 128
    plus the signal.
    """
    number = -code if code < 0 else code - 128 if 128 < code < 160 else 0
    if not number:
        return ""
    try:
        return f"{signal.Signals(number).name} (signal {number})"
    except ValueError:
        return f"signal {number}"


_OOM = re.compile(r"out of memory|oom-kill|oom_reaper|killed process \d+", re.IGNORECASE)


def oom_killed(seconds: float = 900.0) -> str:
    """The kernel's own line about killing something for want of memory, or ''.

    `journalctl -k` where there is one, `dmesg` otherwise — the second often
    needs a privilege the first does not, which is why neither is assumed.
    Only what happened in the last `seconds`: an OOM from last week says
    nothing about this session.
    """
    since = datetime.now().astimezone() - timedelta(seconds=seconds)
    try:
        journal = subprocess.run(
            [
                "journalctl",
                "-k",
                "--no-pager",
                "-q",
                "-o",
                "short-iso",
                "--since",
                since.strftime("%Y-%m-%d %H:%M:%S"),
            ],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if journal.returncode == 0:
            hits = [line for line in journal.stdout.splitlines() if _OOM.search(line)]
            if hits:
                return hits[-1].strip()[:300]
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        dmesg = subprocess.run(
            ["dmesg", "--time-format", "iso"], capture_output=True, text=True, timeout=10
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    for line in reversed(dmesg.stdout.splitlines() if dmesg.returncode == 0 else []):
        if not _OOM.search(line):
            continue
        try:
            when = datetime.fromisoformat(line.split(" ", 1)[0].replace(",", "."))
        except ValueError:
            continue
        if when >= since:
            return line.strip()[:300]
    return ""
