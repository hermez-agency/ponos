"""`ponos service`: the daemon and the console, under systemd or in the foreground."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys

from .. import config as config_module
from .. import systemd
from .. import update as update_module
from .status import _status_services
from .terminal import DIM, RED, RESET, bad, ok, title, warn


def _service_run(args: argparse.Namespace) -> int:
    """The web console in the foreground: the board, this CLI and a chat, in one page.

    What the console's unit and the image start, and what a checkout runs to
    work on the page.
    """
    from .. import web

    # Before the configuration: what is signed out is the state's, not the file's.
    if getattr(args, "sign_out_everywhere", False):
        from ..web import oauth, sessions

        sessions.revoke()
        ok("every browser signed in to the console is signed out — the token still opens it")
        ok(
            f"every connector signed in over OAuth is signed out — {oauth.revoke_connectors()} key(s) taken back"
        )
        drawn = [
            client
            for client in oauth.clients()
            if client["id"].startswith(oauth.LOCAL_PREFIX) and client["scope"]
        ]
        for client in drawn:
            print(
                f"  {DIM}still good, drawn with ponos mcp token:{RESET} {client['id']} {client['name']}"
                f"  {DIM}— ponos mcp revoke {client['id']}{RESET}"
            )
        return 0
    # A file that is missing or does not parse stops it: there is nothing to
    # edit then.
    try:
        configuration = config_module.load()
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    if args.print_token:
        if web.token_out_of_reach(configuration):
            print(
                f"{RED}error:{RESET} the console runs on a configured token (PONOS_WEB_TOKEN) "
                "that is not readable here — a session is not given it. Read it where it is set.",
                file=sys.stderr,
            )
            return 1
        print(web.token(configuration))
        return 0
    return web.serve(configuration, host=args.host or "", port=args.port or 0)


def command_service(args: argparse.Namespace) -> int:
    """The runner on this machine: on, off, how it stands, or the console in the foreground.

    One verb because they are one answer to "is the runner on this machine
    running" — the daemon that runs tickets and the console are switched on and
    off together, since a console left behind by `off` would keep showing a
    board nothing is picking up.
    """
    action = getattr(args, "action", None) or "status"
    if action == "run":
        return _service_run(args)
    if action == "status":
        return _service_status()
    if not shutil.which("systemctl"):
        print("systemd not available", file=sys.stderr)
        return 1
    if action == "off":
        return _service_off()
    return _service_on()


def _service_status() -> int:
    """`ponos service status`: the units alone — the part of `ponos status` they make."""
    try:
        configuration = config_module.load()
    except config_module.ConfigError as error:
        bad(str(error))
        return 2
    title("Services")
    _status_services(configuration)
    return 0


def _service_off() -> int:
    """The daemon and the console off. The sessions in flight are not stopped: they
    finish on their own, and the next daemon takes their tickets back."""
    code = subprocess.call(["systemctl", "--user", "disable", "--now", "ponos.service"])
    subprocess.call(["systemctl", "--user", "disable", "--now", "ponos-web.service"])
    # The public door goes with the console it opens onto.
    subprocess.call(
        ["systemctl", "--user", "disable", "--now", "ponos-tailscale.service"],
        stderr=subprocess.DEVNULL,
    )
    return code


def _service_on() -> int:
    try:
        configuration = config_module.load()
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    units = update_module.write_units(configuration.runner.interval_seconds)
    if units is None:
        # Enabling them would start the other installation, not this one.
        for line in update_module.left_alone():
            bad(line)
        return 1
    subprocess.call(["systemctl", "--user", "daemon-reload"])
    systemd.migrate(units)
    # Enabled, then restarted rather than `--now`: a daemon already running is
    # left on its old unit by `--now`. A restart costs no session — they are
    # not the daemon's children (KillMode=process), and the daemon that comes
    # up takes them back.
    code = subprocess.call(["systemctl", "--user", "enable", "ponos.service"])
    if code == 0:
        code = subprocess.call(["systemctl", "--user", "restart", "ponos.service"])
    if code == 0:
        runner = configuration.runner
        ok(
            f"daemon enabled — {runner.max_concurrent} place(s), "
            f"{runner.max_concurrent_per_project} per project"
        )
    console = subprocess.call(["systemctl", "--user", "enable", "--now", "ponos-web.service"])
    if console == 0:
        ok(f"console enabled — http://{configuration.web.host}:{configuration.web.port}")
    else:
        warn("the console's unit refused to start — journalctl --user -u ponos-web")
    return code
