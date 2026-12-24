"""`browser_probe.py`, and what `ponos doctor` says of a container's browser with it."""

from __future__ import annotations

import sys
from pathlib import Path

from support import _config, _environment, case

from ponos import browser_probe, leftovers, profiles
from ponos.health import machine

# Playwright MCP as far as the probe goes: a line said on its own, an answer to
# each request, and the refusal of a temporary folder too long for a socket.
FAKE = """#!{python}
import json, os, sys
from pathlib import Path

here = Path(__file__).parent
with open(here / "starts", "a") as starts:
    starts.write(os.environ["TMPDIR"] + "\\n")
for line in sys.stdin:
    asked = json.loads(line)
    if "id" not in asked:
        continue
    print(json.dumps({{"jsonrpc": "2.0", "method": "notifications/message"}}), flush=True)
    result = {{"content": [{{"type": "text", "text": "### Page"}}]}}
    if (here / "broken").exists():
        result = {{"isError": True, "content": [{{"type": "text", "text": "Missing X server"}}]}}
    print(json.dumps({{"jsonrpc": "2.0", "id": asked["id"], "result": result}}), flush=True)
"""


def _fake(folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    program = folder / "playwright-mcp"
    program.write_text(FAKE.format(python=sys.executable))
    program.chmod(0o755)
    return program


@case
def the_probe_starts_the_server_as_a_session_does_and_once_when_it_works(state_home: Path) -> None:
    program = _fake(state_home / "bin")
    with _environment(PONOS_PLAYWRIGHT_MCP=str(program)):
        config = _config("[browsers.default]\n")
    starts, broken = program.parent / "starts", program.parent / "broken"

    broken.touch()
    assert browser_probe.failure(config) == "Missing X server"
    broken.unlink()
    assert browser_probe.failure(config) == "", "a failure is asked again"
    assert browser_probe.failure(config) == ""
    given = starts.read_text().split()
    assert len(given) == 2, "a start that worked is not"
    for folder in given:
        assert folder.startswith(str(profiles.short_tmp("probe-"))), "never the session's"
        assert not Path(folder).exists(), "nothing left of it"
    assert not list(leftovers.tmp_root().glob("*")), "nor of the TMPDIR it was given"

    with _environment(PONOS_PLAYWRIGHT_MCP=str(program.parent / "nobody")):
        assert "nobody" in browser_probe.failure(_config("[browsers.default]\n"))


@case
def doctor_judges_a_containers_browser_by_its_profiles_and_a_real_start(state_home: Path) -> None:
    program = _fake(state_home / "bin-doctor")
    folders = state_home / "profiles"
    (folders / "default").mkdir(parents=True)
    with _environment(
        PONOS_CONTAINER="1",
        PONOS_PLAYWRIGHT_MCP=str(program),
        PONOS_PROFILES=str(folders),
        PONOS_BROWSER_PROFILES="default",
    ):
        config = _config("")
        assert machine._browser(config) == [], "nothing about an extra the image cannot install"

        broken = program.parent / "broken"
        broken.touch()
        (check,) = machine._profiles(config)
        assert check.state == "warn" and check.evidence == "Missing X server"
        broken.unlink()
        (check,) = machine._profiles(config)
        assert check.state == "ok", check
        assert check.text(check.said).startswith("default: ")

        with _environment(PONOS_BROWSER_PROFILES=""):
            (check,) = machine._profiles(_config(""))
        assert check.state == "warn" and "PONOS_BROWSER_PROFILES" in check.steps[0]
    assert machine._profiles(_config("")) == [], "a machine that declares none has nothing to check"
