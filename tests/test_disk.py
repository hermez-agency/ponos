"""`disk.py`, and what the runner writes through it: private from its creation, whatever the umask."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from support import case

from ponos import (
    computer,
    conversation,
    disk,
    guards,
    launches,
    orca,
    review,
    session,
    state,
    steering,
    stopping,
)


@contextmanager
def _umask(mask: int) -> Iterator[None]:
    previous = os.umask(mask)
    try:
        yield
    finally:
        os.umask(previous)


def _mode(path: Path) -> int:
    return path.lstat().st_mode & 0o777


@case
def what_ponos_writes_in_its_state_is_private_even_with_no_umask_at_all(state_home: Path) -> None:
    """The writers `ponos doctor` had found: each file, and each folder made on the way."""
    with _umask(0):
        steering.prepare("s")
        assert steering.send("s", "stop there") and steering.claim(steering.queue("s"))
        with orca._locked() as held:
            held["leases"]["1"] = {}
        rules = guards.write(state.logs_dir() / "s.guards.json", guards.Rules(computer=True))
        pushed = {"tool_name": "Bash", "tool_input": {"command": "git push --force origin main"}}
        assert guards.run(json.dumps(pushed), rules)[1], "the push was not refused"
        guards._acted({"tool_name": f"{computer.PREFIX}click", "tool_input": {}}, rules)
        assert guards.blocks_path(rules).is_file() and computer.journal_path(rules).is_file()
        launches.ask("a" * 32)
        stopping.request("a" * 32, "pause")
        conversation.talk_dir("abcd1234")
        review.open_captures(Path("/somewhere/site-abcd1234"))
    assert disk.open_to_others(state_home) == []
    written = {path.name for path in state_home.rglob("*") if path.is_file()}
    assert {"s.queue", "s.sent", "s.lock", "orca.lock", "s.guards.json"} <= written, written


@case
def the_exit_code_of_a_session_is_as_private_as_its_transcript(state_home: Path) -> None:
    """`<log>.code`, left `0664` beside a `0600` log: a session, its tether in a process of its own."""
    log = state.logs_dir() / "one.jsonl"
    with _umask(0):
        subprocess.run(
            [sys.executable, "-m", "ponos.tether", "s"],
            input=_spec(log),
            text=True,
            check=True,
            timeout=60,
            env={**os.environ, "PYTHONPATH": str(Path(session.__file__).resolve().parents[1])},
        )
    code = log.with_name(log.name + ".code")
    assert code.read_text() == "3"
    assert _mode(code) == _mode(log) == 0o600


def _spec(log: Path) -> str:
    return json.dumps(
        {
            "command": [sys.executable, "-c", "raise SystemExit(3)"],
            "cwd": str(log.parent),
            "log": str(log),
            "stderr": str(log.with_suffix(".err")),
            "code": str(log) + ".code",
            "environment": dict(os.environ),
        }
    )


@case
def a_private_folder_makes_its_missing_parents_private_and_leaves_the_others(
    state_home: Path,
) -> None:
    state_home.mkdir(parents=True, exist_ok=True)
    state_home.chmod(0o755)
    with _umask(0):
        disk.private_dir(state_home / "one" / "two")
    assert _mode(state_home / "one") == _mode(state_home / "one" / "two") == 0o700
    assert _mode(state_home) == 0o755, "a parent that was there may be somebody's home"


@case
def the_captures_a_session_saved_are_closed_once_it_has_ended(state_home: Path) -> None:
    """Chrome writes them with the umask, and nothing of Ponos is in the way."""
    worktree = Path("/somewhere/site-abcd1234")
    folder = review.open_captures(worktree)
    with _umask(0):
        (folder / "phone").mkdir()
        (folder / "phone" / "home.png").write_bytes(b"png")
    review.close_captures(worktree)
    assert disk.open_to_others(folder) == []
    assert (folder / "phone" / "home.png").read_bytes() == b"png"
