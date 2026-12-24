"""Whether the profiles' Chromium really starts here, asked by starting it.

Everything else `ponos doctor` can look at was in place on the first container
where no session could browse: Playwright MCP on the PATH, a folder for the
profile, a screen. What failed was the start itself, on a temporary folder too
long for a socket (profiles.py). So the check starts one, the way a session
does: the server `profiles.servers` describes, spoken to over its standard
input, inheriting a TMPDIR made by `leftovers.make_tmp` — as long as a
session's, since it is one — and asked for a page.

On a profile of its own, empty and thrown away: the real ones may be held, and
one user at a time is the rule there too. A start that worked is not asked
again of the same command by the same process: the console checks its health all
day long, and each start is a window on the desktop. A failure always is.
"""

from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import tempfile
import threading
import uuid
from dataclasses import replace
from pathlib import Path
from typing import Any

from . import leftovers, profiles
from .config import BrowserProfile, Config

# A cold Chromium on a small server takes ten seconds; a stuck one says nothing.
TIMEOUT = 45
CLOSING_SECONDS = 10

_worked: set[str] = set()
_lock = threading.Lock()


def failure(config: Config) -> str:
    """Why a session's Chromium does not start here, or "" when it does. Never raises."""
    with _lock:
        if config.browsers.command in _worked:
            return ""
        why = _start(config)
        if not why:
            _worked.add(config.browsers.command)
        return why


def _start(config: Config) -> str:
    identifier = str(uuid.uuid4())
    name = f"probe-{identifier[:8]}"
    scratch = leftovers.make_tmp(identifier)
    folder = Path(tempfile.mkdtemp(prefix="ponos-probe-"))
    probed = replace(
        config, browsers=replace(config.browsers, profiles={name: BrowserProfile(name, folder)})
    )
    try:
        server = profiles.servers(probed, (name,))[profiles.server(name)]
        profiles.make_short_tmp(name)
        inherited = {**os.environ, **({"TMPDIR": str(scratch)} if scratch else {})}
        return _navigate(server, inherited)
    except OSError as error:
        return str(error)
    finally:
        leftovers.drop_tmp(scratch)
        for left in (folder, profiles.short_tmp(name), profiles.output_dir(name)):
            shutil.rmtree(left, ignore_errors=True)


def _navigate(server: dict[str, Any], inherited: dict[str, str]) -> str:
    """Start the server, open an empty page, close it: what went wrong, or ""."""
    process = subprocess.Popen(
        [server["command"], *server["args"]],
        env={**inherited, **server["env"]},
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        start_new_session=True,
    )
    # Killed whole, its Chromium with it: the read below then ends by itself.
    late = threading.Timer(TIMEOUT, _kill, (process,))
    late.start()
    try:
        _ask(
            process,
            1,
            "initialize",
            {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "ponos", "version": "1"},
            },
        )
        _send(process, {"jsonrpc": "2.0", "method": "notifications/initialized"})
        said = _ask(
            process,
            2,
            "tools/call",
            {"name": "browser_navigate", "arguments": {"url": "about:blank"}},
        )
    except (OSError, ValueError) as error:
        return f"no answer in {TIMEOUT} s" if not late.is_alive() else str(error)
    finally:
        late.cancel()
        _close(process)
    result = said.get("result") or {}
    if "result" in said and not result.get("isError"):
        return ""
    texts = [str(part.get("text", "")) for part in result.get("content", [])]
    return "\n".join(texts) or json.dumps(said.get("error", said))


def _send(process: subprocess.Popen[str], message: dict[str, Any]) -> None:
    assert process.stdin is not None
    process.stdin.write(json.dumps(message) + "\n")
    process.stdin.flush()


def _ask(
    process: subprocess.Popen[str], number: int, method: str, params: dict[str, Any]
) -> dict[str, Any]:
    """The answer to one request; what the server says on its own meanwhile is passed over."""
    _send(process, {"jsonrpc": "2.0", "id": number, "method": method, "params": params})
    assert process.stdout is not None
    for line in process.stdout:
        answer = json.loads(line)
        if isinstance(answer, dict) and answer.get("id") == number:
            return answer
    raise ValueError("the server stopped without an answer")


def _close(process: subprocess.Popen[str]) -> None:
    """Its input closed, which is how it is told to leave; killed when it does not."""
    try:
        if process.stdin is not None:
            process.stdin.close()
    except OSError:
        pass
    try:
        process.wait(timeout=CLOSING_SECONDS)
    except subprocess.TimeoutExpired:
        pass
    _kill(process)
    process.wait()
    if process.stdout is not None:
        process.stdout.close()


def _kill(process: subprocess.Popen[str]) -> None:
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except OSError:
        pass
