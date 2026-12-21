"""`ponos run` and `ponos daemon`: what starts sessions."""

from __future__ import annotations

import argparse
import os
import signal
import sys

from .. import config as config_module
from .. import daemon, launches, pause, state, store
from .. import update as update_module
from ..runner import Runner
from .terminal import DIM, RED, RESET, YELLOW, _paused_line, bad, load_config, ok, warn

# -- commands ----------------------------------------------------------------


def command_run(args: argparse.Namespace) -> int:
    """Start now what can start: the daemon is asked to, or this process does it alone.

    With a daemon holding the places, it is the one that decides: `ponos run`
    wakes it, and `--ticket` asks it for that ticket in a free place — and
    says so when there is none, unless `--force` takes one past the limit,
    once. With no daemon, this process is the scheduler for one run: it adopts
    what a dead daemon left running, starts what is ready, and ends with its
    last session.
    """
    if not config_module.readable() and update_module.app_dir().is_symlink():
        return _environment_first()
    if not args.dry_run and _asked_the_daemon(args):
        return 0 if not getattr(args, "_refused", False) else 1
    held = pause.current()
    if held is not None and not args.dry_run:
        # With no daemon this process would be the one to start sessions — and
        # Ponos is paused: what a daemon would refuse, this refuses too.
        print(f"{YELLOW}{_paused_line(held)}{RESET} — nothing is run; `ponos resume` first")
        return 1
    configuration = load_config()
    runner = Runner(configuration, dry_run=args.dry_run, announce_idle=sys.stdout.isatty())
    try:
        with state.scheduling():
            # `run` is a scheduler too while it lasts: a `ponos run` meeting it
            # asks it to look, and a look is what it does anyway.
            signal.signal(signal.SIGUSR1, lambda *_: None)
            results = runner.tick(limit=args.limit, reference=args.ticket or "")
    except state.Busy:
        # A daemon came up between the look and the lock: it is the one to ask.
        _asked_the_daemon(args)
        return 0
    except store.Unreachable as error:
        # A network that is down is not a failed run: the next look is the one
        # that finds it back.
        print(f"{DIM}offline — nothing is run until the network is back ({error}){RESET}")
        return 0
    except store.StoreError as error:
        print(f"{RED}the board:{RESET} {error}", file=sys.stderr)
        return 1
    failures = sum(1 for result in results if result.get("status") == "failed")
    # A failure only if the whole run failed: one ticket out of three going
    # wrong is not a service outage.
    return 1 if results and failures == len(results) else 0


# How long `run --ticket` waits for the daemon's answer.
LAUNCH_WAIT = 60.0


def _asked_the_daemon(args: argparse.Namespace) -> bool:
    """Whether a daemon holds the places — and if so, what it said to this request."""
    pid = daemon.holder()
    if not pid:
        return False
    if not args.ticket:
        daemon.nudge()
        ok(f"the daemon (pid {pid}) is looking at the board now")
        return True
    identifier = launches.ask(args.ticket, force=bool(getattr(args, "force", False)))
    daemon.nudge()
    answer = launches.wait(identifier, LAUNCH_WAIT)
    if answer is None:
        warn(f"the daemon (pid {pid}) did not answer within {LAUNCH_WAIT:.0f}s")
        args._refused = True
    elif answer["status"] == "started":
        ok(f"started{' — ' + answer['message'] if answer['message'] else ''}")
    elif answer["status"] == "full":
        warn(f"no free place: {answer['message']}")
        print(
            f"    {DIM}ponos run --ticket {args.ticket} --force   to take one past the limit, once{RESET}"
        )
        args._refused = True
    else:
        bad(f"not started: {answer['message']}")
        args._refused = True
    return True


def _environment_first() -> int:
    """A run on a Python that cannot read the configuration: the environment, and only that.

    The machine's Python, running a version that an older one installed before
    versions had an environment (see environment.py): it has no pydantic, so
    no configuration and no ticket — but it can make the `.venv` that has it,
    and the launcher starts the next run in it.
    """
    try:
        with state.installing():
            problem = update_module.heal_environment()
    except state.Busy as error:
        print(f"{DIM}{error}{RESET}")
        return 0
    if problem:
        print(f"{RED}error:{RESET} {problem}", file=sys.stderr)
        return 1
    print(f"{DIM}this version's environment is made — the next run starts in it{RESET}")
    return 0


def command_daemon(args: argparse.Namespace) -> int:
    """The daemon in the foreground: what `ponos.service` and the image run."""
    if not config_module.readable() and update_module.app_dir().is_symlink():
        if _environment_first():
            return 1
        return _reexec_daemon()
    return daemon.serve(dry_run=args.dry_run)


def _reexec_daemon() -> int:
    """The environment just made: the daemon starts again in it."""
    arguments = daemon.command()
    os.execv(arguments[0], arguments)
    return 0  # pragma: no cover — execv does not return
