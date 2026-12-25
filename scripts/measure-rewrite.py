#!/usr/bin/env python3
"""The installed Ponos and the rewritten one, weighed on the same board: start, memory, answers.

    pnpm run build && uv run python scripts/measure-rewrite.py

A migration is argued with figures, and these have to be taken again before the switch: hence
a script rather than a line of a report. Each program gets its own copy of one board made up
here (600 tickets, 900 runs, 27 000 steps, the size of a year of use), a `HOME` with no account
in it and a `PATH` where `claude`, `gh` and `systemctl` do nothing: no session is started,
nothing leaves the machine, and two daemons never share a board.

Memory is the proportional share (PSS) of the process and what it started, once idle: what the
machine would get back, where the resident size counts shared libraries twice.
"""

from __future__ import annotations

import http.client
import json
import os
import re
import shutil
import signal
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PYTHON = str(ROOT / ".venv" / "bin" / "python")
TOKEN = "measured"
STARTS = 5
ASKED = 60
IDLE = 6.0

SEED = """
from ponos import db, pages, config, state, tickets
board = pages.Pages(config.BoardNames())
shop = board.create_row("projects", "Boutique", {"Repository": "acme/shop"}).replace("-", "")
columns = ["done"] * 14 + ["draft", "review", "blocked", "validated", "cancelled", "waiting"]
made = []
for number in range(600):
    status = columns[number % len(columns)]
    if status == "validated":
        status = "done"
    made.append(tickets.create(f"Ticket {number}", project=shop, kind="writing", status=status,
        mission="Une mission. " * 40, scheduled="2040-01-01" if status == "waiting" else ""))
with db.transaction() as connection:
    for number in range(900):
        ticket = made[number % len(made)]
        at = f"2026-{1 + number % 11:02d}-{1 + number % 27:02d}T10:00:00+00:00"
        run = connection.execute(
            "INSERT INTO runs (ticket, title, project, kind, model, started_at, ended_at, status,"
            " cost_usd) VALUES (?, 'x', 'Boutique', 'writing', 'opus', ?, ?, 'done', 0.5)",
            (ticket.id, at, at.replace("T10", "T11"))).lastrowid
        connection.executemany(
            "INSERT INTO steps (run, position, at, kind, tool, text) VALUES (?, ?, ?, ?, ?, ?)",
            [(run, step, at, "tool", "Bash", "pnpm test") for step in range(1, 31)])
for ticket in made[:300]:
    state.record({"id": ticket.id, "ticket": ticket.title, "status": "done", "cost_usd": 0.5})
print(made[0].id)
"""

PROGRAMS = {
    "python": {
        "daemon": [PYTHON, "-m", "ponos", "daemon"],
        "console": [PYTHON, "-m", "ponos", "service", "run"],
        "status": [PYTHON, "-m", "ponos", "status"],
    },
    "node": {
        "daemon": ["node", str(ROOT / "apps/daemon/dist/main.js")],
        "console": ["node", str(ROOT / "apps/console/server.js")],
        "status": ["node", str(ROOT / "apps/cli/dist/main.js"), "status"],
    },
}


def home(base: Path, name: str, port: int) -> dict[str, str]:
    """An environment of its own, with nothing of the installed Ponos in it."""
    at = base / name
    for part in ("home", "state", "config/ponos", "data", "cache", "run", "bin", "work"):
        (at / part).mkdir(parents=True, exist_ok=True)
    for tool in ("claude", "gh", "systemctl", "docker", "tailscale", "notify-send", "secret-tool"):
        (at / "bin" / tool).write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        (at / "bin" / tool).chmod(0o755)
    (at / "bin" / "node").symlink_to(shutil.which("node") or "node")
    settings = f'[runner]\nworkspace_root = "{at / "work"}"\nauto_update = false\n'
    settings += f"[web]\nport = {port}\n"
    (at / "config" / "ponos" / "config.toml").write_text(settings, encoding="utf-8")
    return {
        "HOME": str(at / "home"),
        "PATH": f"{at / 'bin'}:/usr/bin:/bin",
        "PYTHONPATH": str(ROOT / "src"),
        "PONOS_WEB_TOKEN": TOKEN,
        "LANG": "C.UTF-8",
        "XDG_STATE_HOME": str(at / "state"),
        "XDG_CONFIG_HOME": str(at / "config"),
        "XDG_DATA_HOME": str(at / "data"),
        "XDG_CACHE_HOME": str(at / "cache"),
        "XDG_RUNTIME_DIR": str(at / "run"),
    }


def family(pid: int) -> list[int]:
    try:
        said = Path(f"/proc/{pid}/task/{pid}/children").read_text(encoding="ascii")
    except OSError:
        return []
    return [pid, *(one for child in said.split() for one in family(int(child)))]


def memory(pid: int) -> float:
    """The PSS of a process and its children, in MB."""
    total = 0
    for one in family(pid):
        try:
            rolled = Path(f"/proc/{one}/smaps_rollup").read_text(encoding="ascii")
        except OSError:
            continue
        found = re.search(r"^Pss:\s+(\d+)", rolled, re.MULTILINE)
        total += int(found.group(1)) if found else 0
    return total / 1024


def start(command: list[str], environment: dict[str, str]) -> tuple[subprocess.Popen[str], float]:
    """The program started, and how long until its first line: it says it once it is there."""
    began = time.perf_counter()
    process = subprocess.Popen(
        command, env=environment, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True
    )
    assert process.stdout is not None
    for line in process.stdout:
        if "already listening" in line:
            raise SystemExit(line.strip())
        if "http://" in line or "pid" in line:
            return process, (time.perf_counter() - began) * 1000
    raise SystemExit(f"{' '.join(command)} stopped before it was ready")


def stop(process: subprocess.Popen[str]) -> None:
    """At once: how long a program takes to leave is not measured, and its state is thrown away."""
    for one in reversed(family(process.pid)):
        os.kill(one, signal.SIGKILL)
    process.wait()


def answers(port: int, path: str) -> float:
    """The median answer, in ms, after two that warm it.

    A connection for each: on one kept open, the Python's answers wait 40 ms for the kernel to
    acknowledge their headers before the body is sent, which hides what they take to make.
    """
    took = []
    for number in range(ASKED + 2):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
        began = time.perf_counter()
        connection.request("GET", path, headers={"Authorization": f"Bearer {TOKEN}"})
        said = connection.getresponse()
        body = said.read()
        if said.status != 200:
            raise SystemExit(f"{path} on {port} answered {said.status}: {body[:200]!r}")
        if number >= 2:
            took.append((time.perf_counter() - began) * 1000)
        connection.close()
    return statistics.median(took)


def weigh(name: str, environment: dict[str, str], port: int, ticket: str) -> dict[str, float]:
    commands = PROGRAMS[name]
    found: dict[str, float] = {}
    for what in ("daemon", "console"):
        took = []
        for number in range(STARTS):
            process, ready = start(commands[what], environment)
            try:
                took.append(ready)
                if number < STARTS - 1:
                    continue
                time.sleep(IDLE)
                found[f"{what}: memory once idle (MB)"] = memory(process.pid)
                if what == "daemon":
                    continue
                for path in PATHS:
                    shown = path.replace("TICKET", "{ticket}")
                    found[f"GET {shown} (ms)"] = answers(port, path.replace("TICKET", ticket))
                found["console: memory after the requests (MB)"] = memory(process.pid)
            finally:
                stop(process)
        found[f"{what}: start (ms)"] = statistics.median(took)
    took = []
    for _ in range(STARTS):
        began = time.perf_counter()
        subprocess.run(commands["status"], env=environment, capture_output=True, check=False)
        took.append((time.perf_counter() - began) * 1000)
    found["`ponos status` (ms)"] = statistics.median(took)
    return found


PATHS = (
    "/healthz",
    "/api/board",
    "/api/tickets/TICKET",
    "/api/tickets/TICKET/runs",
    "/api/activity",
    "/api/workflows",
)


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="ponos-measure-") as folder:
        base = Path(folder)
        ports = {"python": 18791, "node": 18792}
        first = home(base, "python", ports["python"])
        seeded = subprocess.run(
            [PYTHON, "-c", SEED], env=first, capture_output=True, text=True, check=True
        )
        ticket = seeded.stdout.strip()
        second = home(base, "node", ports["node"])
        shutil.copytree(base / "python/state", base / "node/state", dirs_exist_ok=True)
        # One after the other: side by side, each would be measured under the other's load.
        weighed = {
            "python": weigh("python", first, ports["python"], ticket),
            "node": weigh("node", second, ports["node"], ticket),
        }
    if "--json" in sys.argv:
        print(json.dumps(weighed, indent=2))
        return 0
    print("| | Python | Node |\n|---|---:|---:|")
    for name, python in weighed["python"].items():
        print(f"| {name} | {python:.1f} | {weighed['node'][name]:.1f} |")
    return 0


if __name__ == "__main__":
    os.chdir(ROOT)
    raise SystemExit(main())
