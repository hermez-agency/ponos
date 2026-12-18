"""`computer.py`: what a session may do on the desktop, and what is written of it."""

from __future__ import annotations

import json
from pathlib import Path

from support import _config, case

from ponos import computer, guards
from ponos import config as config_module

BACKGROUND = ("Thunderbird",)
FOREGROUND = ("Firefox",)


def _decide(tool: str, **arguments: object) -> str:
    return computer.decide(f"{computer.PREFIX}{tool}", arguments, BACKGROUND, FOREGROUND)


@case
def a_tool_of_another_server_is_not_judged() -> None:
    assert computer.decide("mcp__other__click", {"app": "Terminal"}, (), ()) == ""


@case
def an_application_never_driven_is_refused_whatever_the_lists_say() -> None:
    for name in ("KeePassXC", "GNOME Terminal", "Konsole", "Ponos console"):
        assert _decide("press", app=name), name
        assert computer.decide(f"{computer.PREFIX}press", {"app": name}, (name,), (name,)), (
            "even listed"
        )
    assert _decide("press", window="Ponos — Tickets"), "a window names it too"


@case
def a_background_application_is_read_and_never_clicked_by_pixels() -> None:
    assert _decide("press_element", app="Thunderbird") == ""
    assert _decide("click", app="Thunderbird"), "pixels are the foreground's"
    assert _decide("type_text", app="Thunderbird", text="hello")
    assert _decide("click", app="Firefox") == ""
    assert _decide("press_element", app="Firefox") == ""


@case
def an_application_in_no_list_is_refused() -> None:
    assert "n'est pas autorisée" in _decide("press_element", app="Gimp")


@case
def nothing_is_allowed_without_a_list_and_a_pixel_call_without_a_name_needs_a_foreground() -> None:
    assert computer.decide(f"{computer.PREFIX}press", {"app": "Firefox"}, (), ())
    assert computer.decide(f"{computer.PREFIX}click", {"x": 1}, BACKGROUND, ())
    assert computer.decide(f"{computer.PREFIX}click", {"x": 1}, BACKGROUND, FOREGROUND) == ""


@case
def the_journal_keeps_the_length_of_what_is_typed_and_never_the_text() -> None:
    line = computer.entry(
        f"{computer.PREFIX}type_text", {"app": "Firefox", "text": "my secret password"}
    )
    assert line == {"tool": "type_text", "app": "Firefox", "chars": 18}
    assert "secret" not in computer.describe(line)


@case
def the_hook_writes_what_runs_and_what_it_refuses() -> None:
    import tempfile

    with tempfile.TemporaryDirectory() as folder:
        target = guards.write(
            Path(folder) / "rules.json",
            guards.Rules(computer=True, background=BACKGROUND, foreground=FOREGROUND),
        )
        allowed = {
            "tool_name": f"{computer.PREFIX}set_value",
            "tool_input": {"app": "Firefox", "value": "a draft"},
        }
        refused = {
            "tool_name": f"{computer.PREFIX}type_text",
            "tool_input": {"app": "Terminal", "text": "rm -rf"},
        }
        assert guards.run(json.dumps(allowed), target) == ("", "")
        answer, reason = guards.run(json.dumps(refused), target)
        assert answer and reason
        assert computer.journal(target)[0]["chars"] == 7
        assert "rm -rf" not in json.dumps(computer.journal(target))
        assert "rm -rf" not in json.dumps(guards.blocks(target))
        assert len(computer.journal(target)) == 1, "a refusal is a block, not an action"


@case
def it_is_off_by_default_and_the_switch_wins_over_the_lists() -> None:
    config = _config()
    assert config.computer.enabled is False
    assert not computer.wanted(config, ticket=False)
    config.computer = config_module.Computer(
        enabled=True, background=("A",), command="/nonexistent/cua"
    )
    assert not computer.wanted(config, ticket=False), "no binary"


@case
def the_servers_file_keeps_the_browsers_and_adds_cua_driver() -> None:
    import tempfile

    with tempfile.TemporaryDirectory() as folder:
        base = Path(folder) / "base.json"
        base.write_text(json.dumps({"mcpServers": {"ponos-browser": {"command": "x"}}}))
        made = computer.mcp_config(Path(folder) / "out.json", _config(), base)
        servers = json.loads(made.read_text())["mcpServers"]
        assert set(servers) == {"ponos-browser", "cua-driver"}
        assert servers["cua-driver"]["args"][-1] == "mcp"


@case
def the_unit_runs_serve() -> None:
    assert "ExecStart=cua-driver serve" in computer.unit_text(_config())
