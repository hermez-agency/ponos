"""Computer use: the desktop's applications, driven by Cua Driver, for a session that is given them.

Ponos does not write its own driver: Cua Driver (trycua/cua, MIT) already speaks
MCP (`cua-driver mcp`), reads an application through its accessibility tree
first (AT-SPI: press, focus, set a value, without moving the mouse) and falls
back on pixels — screenshot, click, type, key, scroll — only when it must, and
it works in the background with a cursor of its own: the user's mouse and
keyboard stay theirs. A session is given its server only where it is switched
on; a machine that never turned it on never meets any of this.

**Off by default, and a switch above everything.** `[computer] enabled` is the
one switch: false, no session is given the server, whatever the lists say.
`tickets` says whether the sessions of `ponos run` — nobody watching — get it
too; false, only the console's conversations do, where somebody sees what the
agent does and can stop it.

**Two lists, two modes.** An application is allowed in `background` (the
accessibility tree alone: nothing is typed on the keyboard, nothing is clicked
by coordinates) or in `foreground` (pixels and keyboard too, which can touch
whatever is in front). Whatever the lists say, a password manager, a terminal
and Ponos's own console are refused: `REFUSED` is read on every name a call
gives, never configured away.

**The refusal is made by a hook, not by the prompt.** It is the PreToolUse
hook of guards.py: it reads each `mcp__cua-driver__*` call before it runs,
refuses what the lists do not allow, and writes one line per action in a
journal beside the rules. The text an action types is never written — only its
length. The tool names are Cua Driver's, which are not the same on every
platform: a tool whose name says a key, a click, a scroll, a drag or a
screenshot is a *pixel* one, every other is read as accessibility. An
application is found in the arguments a call gives it by name (`app`,
`app_name`…), or through the name of the process its `pid` designates
(`/proc`). A call that none of this attributes to an application — a `window_id`
alone, a pid already gone — is refused, except the tools that only list what is
there: what no list can be matched to is never let through.

**Standard library only**: guards.py imports this module on every tool call.
"""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from . import config as config_module
from . import disk

BACKGROUND, FOREGROUND = "background", "foreground"
MODES = (BACKGROUND, FOREGROUND)

# The name of the MCP server a session is given, and so the prefix of its tools.
SERVER = "cua-driver"
PREFIX = f"mcp__{SERVER}__"

SERVICE = "ponos-cua-driver.service"

# Refused whatever the lists say, matched in the name an action gives of its
# application or its window (lowercase, as a part of the name).
REFUSED = (
    # password managers
    "keepass",
    "bitwarden",
    "1password",
    "lastpass",
    "dashlane",
    "enpass",
    "proton pass",
    "keeper security",
    "seahorse",
    "passwords and keys",
    "gnome-keyring",
    # terminals
    "terminal",
    "konsole",
    "xterm",
    "alacritty",
    "kitty",
    "tilix",
    "wezterm",
    "ptyxis",
    "gnome-console",
    "kgx",
    "tmux",
    "guake",
    "terminator",
    # Ponos's own console
    "ponos",
)

# The arguments that name the application or the window a call is about.
_APPS = ("app", "app_name", "application", "bundle_id", "process", "process_name")
_WINDOWS = ("window", "window_title")
_PIDS = ("pid", "process_id")
# The arguments that carry what an action types: kept as a length, never as text.
_TYPED = ("text", "value", "string", "content")
# A tool whose name holds one of these acts on pixels or on the keyboard.
_PIXELS = ("screenshot", "click", "type", "key", "scroll", "drag", "move", "mouse", "hotkey")


def refused(name: str) -> bool:
    """Whether a name of an application or of a window is one no list can allow."""
    lowered = name.lower()
    return any(word in lowered for word in REFUSED)


def is_pixel(tool: str) -> bool:
    """Whether a Cua Driver tool acts on pixels or the keyboard, rather than on the accessibility tree."""
    lowered = tool.lower()
    return any(word in lowered for word in _PIXELS)


def named(arguments: Mapping[str, Any], keys: tuple[str, ...]) -> list[str]:
    """The non-empty strings a call gives under `keys`."""
    return [
        value.strip()
        for key in keys
        if isinstance(value := arguments.get(key), str) and value.strip()
    ]


def _matches(listed: tuple[str, ...], name: str) -> bool:
    lowered = name.lower()
    return any(
        one.lower() in lowered or lowered in one.lower() for one in listed if one and lowered
    )


def decide(
    tool: str,
    arguments: Mapping[str, Any],
    background: tuple[str, ...],
    foreground: tuple[str, ...],
) -> str:
    """Why this Cua Driver call must not run — or '' when it may.

    `tool` is the name Claude Code gives it, prefix included; a tool that is
    not Cua Driver's is not judged here.
    """
    if not tool.startswith(PREFIX):
        return ""
    action = tool.removeprefix(PREFIX)
    applications = named(arguments, _APPS)
    # A call by process number names its application only through the system.
    resolved = [name for pid in _pids(arguments) for name in process_names(pid)]
    for name in (*applications, *resolved, *named(arguments, _WINDOWS)):
        if refused(name):
            return (
                f"« {name} » est une application que le computer use ne pilote jamais "
                "(gestionnaire de mots de passe, terminal, console Ponos)"
            )
    if not background and not foreground:
        return "aucune application n'est autorisée au computer use (`[computer]`)"
    pixels = is_pixel(action)
    # What a pixel action may touch is the foreground list alone.
    allowed = foreground if pixels else (*background, *foreground)
    attributed = [*applications, *resolved]
    for name in attributed:
        # A pid resolves to several names of one process: one of them listed is enough.
        if name in resolved and any(_matches(allowed, one) for one in resolved):
            continue
        if not _matches(allowed, name):
            return (
                f"« {name} » n'est pas autorisée en mode "
                f"{FOREGROUND if pixels else 'arrière-plan ou premier plan'} "
                f"pour `{action}` (`[computer]`)"
            )
    if not attributed and not _discovery(action):
        # Held to the strictest of the two modes: what no list can be matched to is refused.
        return (
            f"`{action}` ne nomme aucune application autorisée (ni `app`, ni un `pid` "
            "qui en désigne une) : indique l'application visée"
        )
    return ""


def _discovery(action: str) -> bool:
    """A tool that only lists what is there — applications, windows — and touches none."""
    return action.lower().startswith(("list_", "get_screen", "get_cursor", "check_", "version"))


def _pids(arguments: Mapping[str, Any]) -> list[int]:
    found: list[int] = []
    for key in _PIDS:
        value = arguments.get(key)
        if isinstance(value, int) and not isinstance(value, bool) and value > 0:
            found.append(value)
        elif isinstance(value, str) and value.strip().isdigit():
            found.append(int(value))
    return found


def process_names(pid: int) -> list[str]:
    """What the system calls a process: its name and its program — empty if it is gone."""
    names: list[str] = []
    try:
        names.append(Path(f"/proc/{pid}/comm").read_text(encoding="utf-8").strip())
        first = Path(f"/proc/{pid}/cmdline").read_bytes().split(b"\0")[0].decode(errors="replace")
        if first:
            names.append(Path(first).name)
    except OSError:
        pass
    return [name for name in dict.fromkeys(names) if name]


def entry(tool: str, arguments: Mapping[str, Any]) -> dict[str, Any]:
    """The journal line of one action: its tool, its application, the length of what it types.

    The text itself is never kept — it may be a password or a message not yet
    sent; the length says that something was typed, and how much.
    """
    line: dict[str, Any] = {"tool": tool.removeprefix(PREFIX)}
    if applications := named(arguments, _APPS):
        line["app"] = applications[0]
    elif names := [name for pid in _pids(arguments) for name in process_names(pid)]:
        line["app"] = names[0]
    typed = [value for key in _TYPED if isinstance(value := arguments.get(key), str)]
    if typed:
        line["chars"] = sum(len(value) for value in typed)
    return line


def describe(line: Mapping[str, Any]) -> str:
    """A journal line as one sentence of the ticket's story."""
    text = str(line.get("tool") or "")
    if line.get("app"):
        text += f" · {line['app']}"
    if "chars" in line:
        text += f" · {line['chars']} caractères"
    return text


# -- the session's server --------------------------------------------------------


def words(config: config_module.Config) -> list[str]:
    """`[computer] command` as the words a process is started with."""
    return shlex.split(config.computer.command) or ["cua-driver"]


def available(config: config_module.Config) -> bool:
    return bool(shutil.which(words(config)[0]))


def wanted(config: config_module.Config, *, ticket: bool) -> bool:
    """Whether a session is given the server: the switch, the binary, and who is asking.

    `ticket` is a session of the runner (`ponos run`); the console's own
    conversations pass false.
    """
    computer = config.computer
    if not computer.enabled or not (computer.background or computer.foreground):
        return False
    if ticket and not computer.tickets:
        return False
    return available(config)


def mcp_config(target: Path, config: config_module.Config, base: Path | None = None) -> Path:
    """The `--mcp-config` file that gives a session `cua-driver`, with the servers of `base` too.

    `base` is the file the browser already wrote: `--mcp-config` of a session
    is one file here, so the two are merged rather than given in turn.
    """
    servers: dict[str, Any] = {}
    if base is not None:
        try:
            held = json.loads(base.read_text(encoding="utf-8")).get("mcpServers")
        except (OSError, ValueError, AttributeError):
            held = None
        if isinstance(held, dict):
            servers.update(held)
    command, *rest = words(config)
    servers[SERVER] = {"type": "stdio", "command": command, "args": [*rest, "mcp"]}
    target.parent.mkdir(parents=True, exist_ok=True)
    disk.write_atomic(target, json.dumps({"mcpServers": servers}, indent=2, ensure_ascii=False))
    return target


def journal_path(rules: Path) -> Path:
    """Where the actions of a session are written, beside its rules file."""
    return rules.with_suffix(".computer.jsonl")


def journal(rules: Path) -> list[dict[str, Any]]:
    """What the hook wrote of a session's actions, in order."""
    try:
        lines = journal_path(rules).read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    out: list[dict[str, Any]] = []
    for line in lines:
        try:
            one = json.loads(line)
        except ValueError:
            continue
        if isinstance(one, dict):
            out.append(one)
    return out


# -- what the session is told ------------------------------------------------------


def prompt(config: config_module.Config) -> str:
    """What a session given the server is told: the routing, the lists, and what stays asked."""
    computer = config.computer
    lines = [
        "# The desktop (computer use)",
        "",
        "You may drive applications of this computer with the tools of the `cua-driver` server. "
        "It is the last resort — take the most direct tool first:",
        "",
        "1. an API, a CLI or a dedicated MCP server (Gmail, Notion…) when there is one;",
        "2. Claude in Chrome for the web, when the site is allowed there and the action goes "
        "through;",
        "3. `cua-driver`, only for a site Claude in Chrome refuses, or a desktop application.",
        "",
        "Read an application through its accessibility tree (`get_window_state` and the "
        "actions on elements) before any pixel: the tree is exact and does not move the "
        "user's mouse. Work in the background; the user's mouse and keyboard stay theirs.",
        "",
    ]
    if computer.background:
        lines.append(
            "- Background (accessibility only, no keyboard, no click by coordinates): "
            + ", ".join(computer.background)
        )
    if computer.foreground:
        lines.append("- Foreground (pixels and keyboard too): " + ", ".join(computer.foreground))
    lines += [
        "- Never, whatever is asked: a password manager, a terminal, Ponos's own console. "
        "Any other application is refused before it is touched.",
        "",
        "The rules of the browsers and of the accounts hold here as everywhere: the right "
        "browser (Cardona or Hermez), checked by what it shows, the right account, no "
        "cross-posting. Nothing is published, sent or paid without an explicit agreement: "
        "prepare a draft, say where it is, stop before the button. What you type is not "
        "kept in the journal, only its length; each action is.",
    ]
    return "\n".join(lines)


# -- the service ---------------------------------------------------------------------


def units() -> Path:
    config_home = os.environ.get("XDG_CONFIG_HOME", "").strip()
    return (Path(config_home) if config_home else Path.home() / ".config") / "systemd" / "user"


def unit_text(config: config_module.Config) -> str:
    """The `systemd --user` unit that keeps `cua-driver serve` running."""
    command = shlex.join([*words(config), "serve"])
    return (
        "[Unit]\n"
        "Description=Cua Driver — the desktop for Ponos sessions\n"
        "After=graphical-session.target\n\n"
        "[Service]\n"
        f"ExecStart={command}\n"
        "Restart=on-failure\n"
        "RestartSec=5\n\n"
        "[Install]\n"
        "WantedBy=default.target\n"
    )


def install(config: config_module.Config) -> str:
    """Write the unit, enable it and start it; '' when it is done, else why it is not."""
    if not shutil.which("systemctl"):
        return "systemd is not available here"
    if not available(config):
        return f"`{words(config)[0]}` is not found"
    try:
        target = units() / SERVICE
        target.parent.mkdir(parents=True, exist_ok=True)
        disk.write_atomic(target, unit_text(config))
        for arguments in (("daemon-reload",), ("enable", "--now", SERVICE)):
            done = subprocess.run(
                ["systemctl", "--user", *arguments], capture_output=True, text=True, timeout=30
            )
            if done.returncode:
                return (done.stderr or done.stdout).strip() or f"systemctl {arguments[0]} failed"
    except (OSError, subprocess.SubprocessError) as error:
        return str(error)
    return ""


def active() -> str:
    """What `systemctl --user is-active` says of the service — `unknown` without systemd."""
    if not shutil.which("systemctl"):
        return "unknown"
    try:
        done = subprocess.run(
            ["systemctl", "--user", "is-active", SERVICE],
            capture_output=True,
            text=True,
            timeout=10,
        )
    except (OSError, subprocess.SubprocessError):
        return "unknown"
    return done.stdout.strip() or "inactive"
