"""The machine group: what this computer gives a session.

Tools, disk, memory, load, the daemon that holds the places and the priority
sessions run at. What Ponos's own installation says — its channels, version,
database, leftovers — is `installation`, apart for its length only.
"""

from __future__ import annotations

import os
import shlex
import shutil
import socket
import subprocess
import sys
from datetime import datetime

from .. import (
    browser,
    browser_probe,
    cleanup,
    computer,
    disk,
    git,
    leftovers,
    local_ci,
    machine,
    orca,
    resources,
    rotation,
    state,
    systemd,
)
from .. import config as config_module
from .check import ERROR, INFO, OK, WARN, Check, _check, _fix, _installing


def _machine(config: config_module.Config) -> list[Check]:
    return [
        *_tools(),
        *_docker(config),
        *_browser(config),
        *_profiles(config),
        *_computer(config),
        *_orca(),
        *_desktop(config),
        *_disk(config),
        *_private_state(),
        *_memory(config),
        *_load(config),
        *_runner(config),
    ]


DOCKER_INSTALL = "https://docs.docker.com/engine/install/"


def _docker(config: config_module.Config) -> list[Check]:
    """Whether Docker answers, which is what the local CI before a pull request needs.

    A warning only when `runner.local_ci` asks for it: a runner that never
    turned it on has lost nothing, and the line says what Docker would offer.
    """
    found = local_ci.docker(fresh=True)
    wanted = config.runner.local_ci
    if found.available:
        return [
            _check(
                "machine.docker",
                OK,
                "Docker",
                "Docker {{version}} answers: the local CI runs before every pull request."
                if wanted
                else "Docker {{version}} answers: the local CI before pull requests can be turned on.",
                params={"version": found.version},
            )
        ]
    said = (
        "Docker is installed, but its daemon does not answer."
        if found.installed
        else "Docker is not installed."
    )
    return [
        _check(
            "machine.docker",
            WARN if wanted else INFO,
            "Docker",
            said,
            cause="runner.local_ci is on: tickets go on without their local CI until Docker answers."
            if wanted
            else "The local CI before pull requests needs it, and stays off until it answers.",
            evidence=found.error,
            url=DOCKER_INSTALL,
            steps=[
                "Start its daemon (`sudo systemctl start docker`), and let this account use it (the `docker` group)."
                if found.installed
                else "Install Docker Engine, then check again."
            ],
        )
    ]


def _browser(config: config_module.Config) -> list[Check]:
    """Ponos's browser: Playwright and its Chromium, and the command that installs them.

    A warning when `[browser] default` sends external tickets to it — they
    fall back on Claude in Chrome until it is there — and a note otherwise.
    Nothing in a container: neither exists there, its browsers are the profiles.
    """
    if config_module.in_container():
        return []
    title = "Ponos's browser"
    wanted = config.browser.default == browser.PONOS
    if not browser.available():
        said = "Playwright is not installed: external tickets use Claude in Chrome."
    elif not browser.chromium():
        said = (
            "Playwright is installed, but not its Chromium: external tickets use Claude in Chrome."
        )
    else:
        return [
            _check(
                "machine.browser",
                OK,
                title,
                "Playwright and its Chromium are installed: external tickets can sign in with the vault."
                if wanted
                else "Playwright and its Chromium are installed; browser.default sends external tickets to Claude in Chrome.",
            )
        ]
    commands = browser.install_commands()
    return [
        _check(
            "machine.browser",
            WARN if wanted else INFO,
            title,
            said,
            cause="browser.default is ponos: every external ticket falls back on Claude in Chrome."
            if wanted
            else "",
            steps=["Install it into Ponos's Python: `{{install}}`, then `{{chromium}}`."],
            params={"install": commands[0], "chromium": commands[1]},
        )
    ]


def _profiles(config: config_module.Config) -> list[Check]:
    """The browser profiles of `[browsers]`: Playwright MCP to drive them, a folder each.

    Nothing when none is declared, except in a container, which has no other
    browser. A folder that is not there yet is a warning, not an error: Chromium
    makes it, empty — signed in nowhere, which is what the first session to open
    it would meet. In a container, Chromium is started for good as well (see
    browser_probe.py): it is the image's, and nobody else would try it first.
    """
    declared = config.browsers.profiles
    title = "Browser profiles"
    if not declared:
        if not config_module.in_container():
            return []
        return [
            _check(
                "machine.profiles",
                WARN,
                title,
                "No browser profile: external tickets have no browser.",
                cause="A container has no other browser: neither Claude in Chrome nor Playwright's.",
                steps=["Name one in PONOS_BROWSER_PROFILES (`default`), then start it again."],
            )
        ]
    command = (shlex.split(config.browsers.command) or ["playwright-mcp"])[0]
    if not shutil.which(command):
        return [
            _check(
                "machine.profiles",
                WARN,
                title,
                "Playwright MCP is not found: `{{command}}`.",
                cause="A ticket that names a profile starts without its browser.",
                steps=[
                    "Install it (`npm install -g @playwright/mcp`), or set PONOS_PLAYWRIGHT_MCP."
                ],
                params={"command": command},
            )
        ]
    missing = [profile for profile in declared.values() if not profile.folder.is_dir()]
    if missing:
        return [
            _check(
                "machine.profiles",
                WARN,
                title,
                "No folder yet for {{names}}: its browser opens signed in nowhere.",
                cause="Open it once from the machine and sign in, then check again.",
                params={"names": ", ".join(profile.name for profile in missing)},
            )
        ]
    if config_module.in_container():
        if why := browser_probe.failure(config):
            return [
                _check(
                    "machine.profiles",
                    WARN,
                    title,
                    "Chromium does not start for {{names}}: external tickets have no browser.",
                    cause="It was started as a session starts it, on an empty profile.",
                    evidence=why[:600],
                    params={"names": ", ".join(declared)},
                )
            ]
        return [
            _check(
                "machine.profiles",
                OK,
                title,
                "{{names}}: one session at a time each, as `browser-<name>`. Chromium starts.",
                params={"names": ", ".join(declared)},
            )
        ]
    return [
        _check(
            "machine.profiles",
            OK,
            title,
            "{{names}}: one session at a time each, as `browser-<name>`.",
            params={"names": ", ".join(declared)},
        )
    ]


def _computer(config: config_module.Config) -> list[Check]:
    """Computer use: Cua Driver found, its service running, and what the lists allow.

    Nothing while `[computer] enabled` is off — a machine that never turned it
    on has nothing to check. Switched on without the binary or the service, the
    session meets no desktop: a warning, with the command that fixes it.
    """
    computer_config = config.computer
    if not computer_config.enabled:
        return []
    title = "Computer use"
    command = computer.words(config)[0]
    if not computer.available(config):
        return [
            _check(
                "machine.computer",
                WARN,
                title,
                "Cua Driver is not found: `{{command}}`.",
                cause="Computer use is on, and no session is given the desktop until it is installed.",
                steps=["Install Cua Driver (trycua/cua), or set `[computer] command`."],
                params={"command": command},
            )
        ]
    if not (computer_config.background or computer_config.foreground):
        return [
            _check(
                "machine.computer",
                WARN,
                title,
                "Computer use is on, and no application is allowed.",
                cause="Both lists of `[computer]` are empty: every action is refused.",
                steps=["Name an application in `background` or `foreground`."],
            )
        ]
    state_of_service = computer.active()
    if state_of_service != "active":
        return [
            _check(
                "machine.computer",
                WARN,
                title,
                "The `cua-driver` service is {{state}}.",
                cause="`cua-driver serve` is what holds the desktop between two sessions.",
                steps=["Run `ponos computer install`, which writes its user unit and starts it."],
                params={"state": state_of_service},
            )
        ]
    return [
        _check(
            "machine.computer",
            OK,
            title,
            "Cua Driver answers: {{background}} in the background, {{foreground}} in the foreground.",
            params={
                "background": str(len(computer_config.background)),
                "foreground": str(len(computer_config.foreground)),
            },
        )
    ]


def _orca() -> list[Check]:
    """The GNOME screen reader left on while no session drives the desktop.

    Said whether or not computer use is on: a first test of Cua Driver left it
    on for good, and what it does — speaks, follows the focus — is easily taken
    for a bug. Never switched off from here; the command is given.
    """
    if orca.state() != orca.ON or orca.leased():
        return []
    return [
        _check(
            "machine.orca",
            WARN,
            "Screen reader (Orca)",
            "Orca is on, and no session is driving the desktop.",
            cause="It reads aloud and follows the focus; something may have turned it on and left it.",
            steps=["If you do not use it, run `ponos computer orca off`."],
        )
    ]


def _desktop(config: config_module.Config) -> list[Check]:
    """The desktop the Machine page relays: its VNC server answers, and who may open it.

    Nothing where there is none — a machine's desktop is its owner's, and the
    page has its terminal only. The second factor is said either way: a
    console reached from the tailnet with none opens the machine to whoever
    holds a signed-in browser there.
    """
    address = machine.desktop_address(config)
    if address is None:
        return []
    title = "Machine desktop"
    written = f"{address[0]}:{address[1]}"
    try:
        socket.create_connection(address, timeout=1).close()
    except OSError:
        return [
            _check(
                "machine.desktop",
                WARN,
                title,
                "The desktop at {{address}} does not answer: the Machine page cannot show it.",
                cause="The container's screen (Xvnc) is not running, or `[machine] desktop` names another address.",
                steps=[
                    "`supervisorctl status screen` in the container, or correct `[machine] desktop`."
                ],
                params={"address": written},
            )
        ]
    if config.machine.second_factor:
        return [
            _check(
                "machine.desktop",
                OK,
                title,
                "The desktop at {{address}} answers; the Machine page asks a TOTP code before it opens.",
                params={"address": written},
            )
        ]
    return [
        _check(
            "machine.desktop",
            OK,
            title,
            "The desktop at {{address}} answers; the Machine page opens without a second factor.",
            steps=[
                "Draw one with `ponos machine totp`, and keep it in the vault as PONOS_MACHINE_TOTP."
            ],
            params={"address": written},
        )
    ]


def _tools() -> list[Check]:
    """git, without which nothing runs, and ffmpeg, without which a video is not looked at."""
    found: list[Check] = []
    if shutil.which("git"):
        found.append(
            _check(
                "machine.git",
                OK,
                "git",
                "{{version}}.",
                params={"version": (git.run(["git", "--version"]).out.splitlines() or [""])[0]},
            )
        )
    else:
        found.append(
            _check(
                "machine.git",
                ERROR,
                "git",
                "git is not installed.",
                cause="Every ticket works in a git worktree.",
                **_installing("git"),
            )
        )
    if shutil.which("ffmpeg"):
        found.append(
            _check(
                "machine.ffmpeg",
                OK,
                "ffmpeg",
                "A video sent to the workspace is looked at through its frames.",
            )
        )
    elif _video_sent():
        found.append(
            _check(
                "machine.ffmpeg",
                WARN,
                "ffmpeg",
                "ffmpeg is missing: a video sent to the workspace cannot be looked at.",
                **_installing("ffmpeg"),
            )
        )
    else:
        found.append(
            _check(
                "machine.ffmpeg",
                INFO,
                "ffmpeg",
                "Optional: with ffmpeg, a video sent to the workspace can be looked at through its frames.",
            )
        )
    return found


def _has_display() -> bool:
    """A graphical session to notify on: always true off Linux, where notify-send is not the way."""
    if not sys.platform.startswith("linux"):
        return True
    return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def _video_sent() -> bool:
    """Whether a video was ever dropped in the workspace: only then is a missing ffmpeg a loss."""
    root = config_module.state_dir() / "web" / "attachments"
    try:
        return any(
            path.suffix.lower().lstrip(".") in ("mp4", "webm", "mov") for path in root.glob("*/*")
        )
    except OSError:
        return False


def _logs(runner: config_module.Runner) -> list[Check]:
    """How much `logs/` holds against its ceiling — see rotation.py."""
    cap = runner.log_max_mb * 1024 * 1024
    held = rotation.size()
    params = {
        "size": cleanup.human(held),
        "cap": cleanup.human(cap),
        "key": "runner.log_max_mb",
    }
    if held <= cap:
        return [
            _check(
                "machine.logs",
                OK,
                "Logs",
                "logs/ holds {{size}}, under its {{cap}} ceiling ({{key}}).",
                params=params,
            )
        ]
    last = rotation.last()
    if last is not None and last.blocked:
        return [
            _check(
                "machine.logs",
                WARN,
                "Logs",
                "logs/ holds {{size}}, over its {{cap}} ceiling ({{key}}), and what is left belongs to tickets in use: nothing more is removed.",
                params=params,
            )
        ]
    return [
        _check(
            "machine.logs",
            WARN,
            "Logs",
            "logs/ holds {{size}}, over its {{cap}} ceiling ({{key}}): the oldest session logs go at the next rotation.",
            params=params,
        )
    ]


def _disk(config: config_module.Config) -> list[Check]:
    found: list[Check] = []
    runner = config.runner
    state = config_module.state_dir()
    found.append(
        _check(
            "machine.disk",
            INFO,
            "Disk space",
            "{{state}} holds {{sizes}}.",
            params={
                "state": str(state),
                "sizes": ", ".join(
                    f"{place} {cleanup.human(size)}"
                    for place, size in {**cleanup.sizes(), "tmp": cleanup.tmp_size()}.items()
                ),
            },
        )
    )
    found.extend(_logs(runner))
    reclaimable = leftovers.docker_reclaimable() if runner.docker_prune else ""
    if reclaimable:
        found.append(
            _check(
                "machine.disk",
                INFO,
                "Disk space",
                "Docker could give back {{reclaimable}}; the daily tidy prunes it.",
                params={"reclaimable": reclaimable},
            )
        )
    days = {"days": str(runner.log_retention_days)}
    if runner.log_retention_days <= 0:
        found.append(
            _check(
                "machine.tidy",
                WARN,
                "Tidying",
                "runner.log_retention_days = 0: nothing is ever tidied on its own.",
            )
        )
    elif runner.clean_done_worktrees:
        found.append(
            _check(
                "machine.tidy",
                OK,
                "Tidying",
                "Tidied once a day: logs, and the worktrees of tickets done, older than {{days}} days.",
                params=days,
            )
        )
    else:
        found.append(
            _check(
                "machine.tidy",
                OK,
                "Tidying",
                "Logs older than {{days}} days are dropped once a day.",
                params=days,
            )
        )
        found.append(
            _check(
                "machine.tidy",
                INFO,
                "Tidying",
                "runner.clean_done_worktrees = false: worktrees stay until `ponos clean --force`.",
            )
        )
    room = resources.disk_mb(state)
    minimum = runner.min_free_disk_mb
    if room is None:
        found.append(
            _check(
                "machine.disk",
                WARN,
                "Disk space",
                "The free disk space cannot be read here: the disk guard cannot tell.",
            )
        )
    elif minimum <= 0:
        found.append(
            _check(
                "machine.disk",
                INFO,
                "Disk space",
                "runner.min_free_disk_mb = 0: no disk guard; {{free}} MB free.",
                params={"free": str(room[0])},
            )
        )
    elif room[0] < minimum:
        found.append(
            _check(
                "machine.disk",
                ERROR,
                "Disk space",
                "{{free}} MB free, under the {{minimum}} MB a ticket needs to start.",
                params={"free": str(room[0]), "minimum": str(minimum)},
                cause="Worktrees and logs of past tickets fill the disk; no ticket is started until it has room.",
                steps=[
                    "Free some room: Settings › Disk tidies the logs and the finished worktrees."
                ],
            )
        )
    else:
        found.append(
            _check(
                "machine.disk",
                OK,
                "Disk space",
                "{{free}} MB free (a ticket starts above {{minimum}} MB).",
                params={"free": str(room[0]), "minimum": str(minimum)},
            )
        )
    root = state / "worktrees"
    # An orphan — a `.git` file naming a registration git removed — is as stuck
    # as residue: no git command works in it, and the ticket cannot use its path.
    orphaned = (
        [entry for entry in sorted(root.iterdir()) if git.is_orphan(entry)] if root.is_dir() else []
    )
    leftover = git.residues(root) + orphaned
    if leftover:
        found.append(
            _check(
                "machine.residue",
                WARN,
                "Worktrees",
                "{{count}} worktree directories are only residue or orphaned worktrees (no .git, or one pointing at nothing).",
                params={"count": str(len(leftover))},
                steps=["Run `ponos clean --force` to empty them."],
            )
        )
    else:
        found.append(
            _check("machine.residue", OK, "Worktrees", "No residue in the worktrees directory.")
        )
    if last := cleanup.tidied_at():
        found.append(
            _check(
                "machine.tidy",
                INFO,
                "Tidying",
                "Last tidied {{at}}.",
                params={"at": f"{datetime.fromtimestamp(last):%Y-%m-%d %H:%M}"},
            )
        )
    return found


# Clones of somebody's repository, not what Ponos keeps: their files are the
# project's, with the modes git gave them, and walking them is a node_modules.
# Closed by the folder that holds them, which is the one looked at.
LIVE_CHECKOUTS = ("worktrees", "scratch")
SET_ASIDE = ("orphans", git.LEFTOVERS)
CHECKOUTS = (*LIVE_CHECKOUTS, *SET_ASIDE)


def _private_state() -> list[Check]:
    """What under the state directory another account could read.

    The directory is closed at each launch (`config.private_state`), which is
    what protects the rest; what was written inside it with the umask — chat
    screenshots, transcripts — is said here, and tightened by the fix.
    """
    state = config_module.state_dir()
    title = "State directory"
    loose = disk.open_to_others(state, CHECKOUTS)
    if not loose:
        return [
            _check(
                "machine.private",
                OK,
                title,
                "Nothing in {{state}} can be read by other accounts.",
                params={"state": str(state)},
            )
        ]
    shown = ", ".join(str(path.relative_to(state)) for path in loose[:3])
    shown += "…" if len(loose) > 3 else ""
    return [
        _check(
            "machine.private",
            ERROR if state in loose else WARN,
            title,
            "{{count}} entries in {{state}} can be read by other accounts ({{shown}}).",
            params={"count": str(len(loose)), "state": str(state), "shown": shown},
            cause="Written with the umask: chat attachments, screenshots, transcripts.",
            steps=["Run `ponos doctor --tighten`."],
            fix=_fix(
                "state_private",
                "Tighten",
                "Make what is in {{state}} readable by this account only?",
                [],
            ),
        )
    ]


def _memory(config: config_module.Config) -> list[Check]:
    free, minimum = resources.available_mb(), config.runner.min_free_memory_mb
    params = {"free": str(free), "minimum": str(minimum)}
    if free is None:
        return [
            _check(
                "machine.memory",
                INFO,
                "Memory",
                "/proc/meminfo is unreadable here: the memory guard cannot tell.",
            )
        ]
    if minimum <= 0:
        return [
            _check(
                "machine.memory",
                INFO,
                "Memory",
                "runner.min_free_memory_mb = 0: no memory guard; {{free}} MB available.",
                params=params,
            )
        ]
    if free < minimum:
        return [
            _check(
                "machine.memory",
                WARN,
                "Memory",
                "{{free}} MB available, under runner.min_free_memory_mb ({{minimum}} MB): no session is started until it is back.",
                params=params,
            )
        ]
    return [
        _check(
            "machine.memory",
            OK,
            "Memory",
            "{{free}} MB available (a session starts above {{minimum}} MB).",
            params=params,
        )
    ]


def _load(config: config_module.Config) -> list[Check]:
    measured, per_core = resources.load(), config.runner.max_load_per_core
    if measured is None:
        return [
            _check(
                "machine.load",
                INFO,
                "Load",
                "The load average is unreadable here: the load guard cannot tell.",
            )
        ]
    load, cores = measured
    params = {
        "load": f"{load:.1f}",
        "cores": str(cores),
        "per_core": f"{per_core:g}",
        "ceiling": f"{per_core * cores:g}",
    }
    if per_core <= 0:
        return [
            _check(
                "machine.load",
                INFO,
                "Load",
                "runner.max_load_per_core = 0: no load guard; load {{load}} on {{cores}} cores.",
                params=params,
            )
        ]
    if load > per_core * cores:
        return [
            _check(
                "machine.load",
                WARN,
                "Load",
                "Load {{load}} on {{cores}} cores, above runner.max_load_per_core ({{per_core}}, so {{ceiling}}): no session is started until it comes down.",
                params=params,
            )
        ]
    return [
        _check(
            "machine.load",
            OK,
            "Load",
            "Load {{load}} on {{cores}} cores (a session starts at {{ceiling}} or below).",
            params=params,
        )
    ]


def _user_systemd() -> bool:
    """Whether systemd's user session answers."""
    try:
        said = subprocess.run(
            ["systemctl", "--user", "show-environment"],
            capture_output=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return said.returncode == 0


def _runner(config: config_module.Config) -> list[Check]:
    """What holds the places, how many there are, and how a session is let loose."""
    runner = config.runner
    every = {
        "interval": str(runner.interval_seconds),
        "places": str(runner.max_concurrent),
        "per_project": str(runner.max_concurrent_per_project),
    }
    found: list[Check] = []
    if config_module.in_container():
        found.append(
            _check(
                "machine.runner",
                OK,
                "Runner",
                "The daemon starts with the container (`ponos daemon`): {{places}} place(s), the board looked at again every {{interval}}s at the latest.",
                params=every,
            )
        )
    # The command alone says nothing: WSL, a container or an SSH session often have it
    # and no user session behind it, and `install.sh` then runs the daemon in the background.
    elif not shutil.which("systemctl") or not _user_systemd():
        if state.scheduler():
            found.append(
                _check(
                    "machine.runner",
                    OK,
                    "Runner",
                    "No systemd here: `ponos daemon` runs in the background, {{places}} place(s).",
                    params=every,
                )
            )
        else:
            found.append(
                _check(
                    "machine.runner",
                    WARN,
                    "Runner",
                    "No systemd here and no daemon: no ticket is taken until `ponos daemon` is started (`ponos run` for a single run).",
                )
            )
    else:
        found.append(
            _check(
                "machine.places",
                INFO,
                "Runner",
                "{{places}} place(s), {{per_project}} per project; the board is looked at again every {{interval}}s at the latest.",
                params=every,
            )
        )
        found.append(_service(systemd.read()))
        priority = _priority(systemd.priority())
        if priority:
            found.append(priority)
    found.append(
        _check(
            "settings.permissions",
            INFO,
            "Sessions",
            "permission_mode = {{mode}}.",
            params={"mode": runner.permission_mode},
        )
    )
    found.append(_workers(runner))
    if runner.progress:
        found.append(
            _check(
                "settings.progress",
                INFO,
                "Sessions",
                "Live steps are written into the ticket every {{every}}s.",
                params={"every": str(runner.progress_interval_seconds)},
            )
        )
    else:
        found.append(
            _check(
                "settings.progress",
                INFO,
                "Sessions",
                "runner.progress = false: the ticket says nothing until the end.",
            )
        )
    return found


def _workers(runner: config_module.Runner) -> Check:
    """How many test workers a session is given — see resources.share."""
    # What a session alone is given: the most the check can promise.
    count = resources.share(runner.session_workers, 1, runner.max_concurrent)
    params = {"workers": str(count), "cores": str(resources.cores())}
    if runner.session_workers > 0:
        return _check(
            "settings.workers",
            INFO,
            "Sessions",
            "runner.session_workers = {{workers}}: each session's tests take {{workers}} workers at most.",
            params=params,
        )
    return _check(
        "settings.workers",
        INFO,
        "Sessions",
        "Each session's tests take {{workers}} workers at most, fewer beside others: {{cores}} cores shared by the sessions running.",
        params=params,
    )


def _service(service: systemd.Service) -> Check:
    """The daemon's unit, and an error while it is not running.

    `enabled` is what `is-enabled` says, and it says nothing of a unit that
    failed or was stopped by hand: `ActiveState` is what tells.
    """
    if service.enabled != "enabled":
        return _check(
            "machine.runner",
            ERROR,
            "Runner",
            "The runner's daemon is {{state}}: no ticket is picked up.",
            params={"state": service.enabled},
            cause="`ponos service on` was never run, or ponos.service was disabled.",
            steps=["In a terminal on this machine, run `ponos service on`."],
        )
    if not service.running:
        return _check(
            "machine.runner",
            ERROR,
            "Runner",
            "The runner's daemon is enabled but not running ({{state}}).",
            params={"state": service.active or "stopped"},
            cause="ponos.service stopped, or keeps failing to start.",
            steps=[
                "In a terminal on this machine, run `ponos service on`.",
                "If it stops again, read why: `journalctl --user -u ponos.service -n 50`.",
            ],
        )
    return _check("machine.runner", OK, "Runner", "The runner's daemon is running.")


# `IOSchedulingClass` as `show` writes it: the kernel's number for the class.
IO_CLASSES = {"0": "none", "1": "realtime", "2": "best-effort", "3": "idle"}


def _priority(shown: dict[str, str]) -> Check | None:
    """The rank the runner's sessions run at, and a warning while it is the desktop's.

    Five sessions at nice 0 shared the machine with the browser they drive, as
    equals, until the desktop stopped answering. A unit written before
    `ponos.service.in` lowered them keeps them there until `ponos service on`.
    """
    if not shown.get("Nice"):
        return None
    memory = shown.get("MemoryHigh", "")
    params = {
        "nice": shown["Nice"],
        "weight": shown.get("CPUWeight", "") or "[not set]",
        "io": IO_CLASSES.get(shown.get("IOSchedulingClass", ""), "best-effort"),
        "memory": f"{int(memory) / 2**30:.1f} GB" if memory.isdigit() else memory or "infinity",
    }
    said = "nice {{nice}}, CPUWeight {{weight}}, I/O {{io}}, MemoryHigh {{memory}}."
    if params["nice"] == "0" and params["io"] != "idle":
        return _check(
            "machine.priority",
            WARN,
            "Priority",
            "The sessions run at the desktop's priority: " + said,
            params=params,
            cause="The runner's unit was written before it ran its sessions in the background.",
            steps=["In a terminal on this machine, run `ponos service on` to rewrite it."],
        )
    return _check(
        "machine.priority", OK, "Priority", "Sessions in the background: " + said, params=params
    )
