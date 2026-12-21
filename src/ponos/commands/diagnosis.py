"""`doctor`, `config` and `notify`: whether the installation works."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

from .. import channels, health, store
from .. import config as config_module
from ..runner import Runner
from .terminal import DIM, GREEN, RED, RESET, YELLOW, bad, ok, title, warn

# What a group of checks is called on a terminal.
GROUP_TITLES = {
    "board": "Board",
    "github": "GitHub",
    "claude": "Claude",
    "projects": "Projects",
    "machine": "Machine",
    "settings": "Settings",
}


def command_doctor(args: argparse.Namespace) -> int:
    """The checks of `health.py`, every one of them, said on a terminal."""
    if getattr(args, "tighten", False):
        return _tighten()
    title("Configuration")
    try:
        configuration = config_module.load()
        ok(f"{configuration.path}")
    except config_module.ConfigError as error:
        bad(str(error))
        return 2
    checks = health.run(configuration, remote=True)
    group = ""
    for check in checks:
        if check.group != group:
            group = check.group
            title(GROUP_TITLES.get(group, group))
        _doctor_line(check)
    problems = health.problems(checks)
    if problems:
        print(f"\n{RED}{problems} problem(s) to fix.{RESET}")
        return 1
    print(f"\n{GREEN}Everything is in place.{RESET}")
    return 0


def _tighten() -> int:
    """`ponos doctor --tighten`: the state directory closed to other accounts, and only that."""
    state_root = config_module.state_dir()
    tightened, refused = health.tighten_state()
    ok(f"{state_root}: {tightened} entries tightened — modes only, nothing removed")
    if refused:
        warn(
            f"{refused} entries could not be changed: another account owns them (a container's"
            " files, most often) — the folder they are in is closed"
        )
    return 0


def _doctor_line(check: health.Check) -> None:
    """One check: its verdict, and under one that is not green, why and what to do."""
    line = f"{check.text(check.title)}: {check.text(check.said)}"
    if check.state == health.INFO:
        print(f"  {DIM}{line}{RESET}")
    elif check.state == health.OK:
        ok(line)
    else:
        (bad if check.state == health.ERROR else warn)(line)
        if check.cause:
            print(f"    {DIM}{check.text(check.cause)}{RESET}")
        for step in check.steps:
            print(f"    {DIM}- {check.text(step)}{RESET}")
        if check.url:
            print(f"    {DIM}{check.url}{RESET}")
    for note in check.notes:
        print(f"    {DIM}“{note['name']}”: {'; '.join(note['said'])}{RESET}")
    for evidence in check.evidence.splitlines():
        print(f"    {DIM}{evidence}{RESET}")


def command_config(args: argparse.Namespace) -> int:
    """Convert a file an older version wrote, then open it — see conversion.py.

    A file that was converted is not opened at once: what moved is said first,
    and an editor would cover it. The next `ponos config` opens it.
    """
    from .. import conversion

    path = config_module.config_path()
    if not path.exists():
        print(f"{path} does not exist — run install.sh again", file=sys.stderr)
        return 1
    try:
        done = conversion.convert(path)
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    for line in done.moved:
        print(f"  moved    {line}")
    for line in done.removed:
        print(f"  removed  {line}")
    for line in done.notes:
        print(f"  {YELLOW}note{RESET}     {line}")
    if done.changed:
        print(f"{path} is in today's format — the previous one is kept as {done.backup or path}")
    try:
        config_module.load(path)
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    if done.changed or args.convert:
        if not done.changed:
            print(f"{path} is already in today's format: nothing to convert")
        return 0
    editor = os.environ.get("EDITOR") or os.environ.get("VISUAL") or "nano"
    return subprocess.call([editor, str(path)])


def command_notify(args: argparse.Namespace) -> int:
    """Prove the channel works, before a question depends on it.

    A messaging channel is the one part of the runner that fails silently by
    design — nothing about a ticket goes wrong when the message does not
    arrive, you simply never hear about it. So it gets a command of its own,
    and it is the first thing to run after filling the token in.
    """
    try:
        configuration = config_module.load()
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    settings = configuration.notify

    if args.pair:
        return _pair(configuration, settings)

    live = channels.open(settings)
    if live and args.digest:
        return _digest(configuration)
    if not live:
        warn("no channel configured")
        print(
            f"  {DIM}[notify.telegram] token + chat, or [notify.slack] token + channel"
            f"\n  ponos config   to fill them in"
            f"\n  ponos notify --pair   to find your Telegram chat id{RESET}"
        )
        return 1

    text = args.message or (
        "Ponos speaking. Questions arrive here, and what you answer lands on the ticket."
    )
    problems = 0
    for channel in live:
        try:
            who = channel.check()
        except channels.ChannelError as error:
            bad(f"{channel.name} — {error}")
            problems += 1
            continue
        if channel.send(text):
            ok(f"{channel.name} — {who}")
        else:
            bad(f"{channel.name} — connected as {who}, but the message was refused")
            problems += 1
    if problems:
        return 1
    print(f"\n{DIM}replies come back on the next run (ponos run){RESET}")
    return 0


def _digest(configuration: config_module.Config) -> int:
    """Send the digest now, to see what it says before Monday does."""
    try:
        sent = Runner(configuration, quiet=True).digest(now=True)
    except store.StoreError as error:
        bad(f"the board did not answer — {error}")
        return 1
    if not sent:
        bad("the digest was not sent")
        return 1
    ok("digest sent")
    return 0


def _pair(configuration: config_module.Config, settings: config_module.Notify) -> int:
    """Find the Telegram chat id by reading who has written to the bot.

    A chat id is the one value of this configuration nobody can look up: the
    usual advice is to paste your token into somebody else's bot, which is the
    same as handing them the channel. Saying hello to your own bot and reading
    it back costs one GET and trusts no one.
    """
    from ..channels import telegram as telegram_module

    token = settings.telegram.get("token", "")
    if not token:
        bad("[notify.telegram] token is not set")
        print(f"  {DIM}@BotFather → /newbot → paste the token into the configuration{RESET}")
        return 1
    try:
        found = telegram_module.chats(token)
    except channels.ChannelError as error:
        bad(f"Telegram refused: {error}")
        return 1
    if not found:
        warn("nobody has written to this bot in the last 24 hours")
        print(f"  {DIM}open the chat with your bot, say anything, and run this again{RESET}")
        return 1
    if len(found) > 1:
        warn(f"{len(found)} chats have written to this bot — pick one and set it by hand:")
        for identifier, name in found:
            print(f"  {identifier}  {DIM}{name}{RESET}")
        return 1
    identifier, name = found[0]
    config_module.write_value(configuration.path, "notify.telegram", "chat", identifier)
    ok(f"paired with “{name}” ({identifier}) — written to {configuration.path}")
    print(f"  {DIM}ponos notify   to send yourself a first message{RESET}")
    return 0
