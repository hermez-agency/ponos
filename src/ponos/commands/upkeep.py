"""The installation as a whole: `update`, `export`, `import`, `migrate`."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

from .. import config as config_module
from .. import crossing, db, environment, pause
from .. import schedules as schedules_module
from .. import update as update_module
from .actions import _running
from .terminal import (
    BOLD,
    DIM,
    GREEN,
    RED,
    RESET,
    YELLOW,
    _paused_line,
    _public,
    bad,
    load_config,
    ok,
    title,
    warn,
)


def command_update(args: argparse.Namespace) -> int:
    """What a run does once an hour, on demand and out loud."""
    if args.environment:
        return _remake_environment()
    if args.node is not None or args.back:
        return _cross(args)
    try:
        settings = config_module.load().runner
    except config_module.ConfigError:
        settings = config_module.Runner()
    status = update_module.check(channel=settings.update_channel)
    if status.reason:
        bad(status.reason)
        return 1
    if not status.stale:
        newest = f"{status.tag}, " if status.tag else ""
        ok(f"already on the newest version ({newest}{status.current[:8]})")
        tag = crossing.offered()
        if tag:
            print(f"  {crossing.describe(tag)}")
        return 0
    print(f"  {update_module.describe(status)}")
    if args.check:
        print(f"  {DIM}ponos update to apply it{RESET}")
        return 0
    error = update_module.apply(status, settings.interval_seconds)
    if error:
        bad(error)
        return 1
    for line in update_module.left_alone():
        warn(line)
    ok(f"updated to {status.tag or status.latest[:8]}")
    return 0


def _cross(args: argparse.Namespace) -> int:
    """`ponos update --node` and `--back`: see crossing.py."""

    def say(line: str) -> None:
        print(f"  {line}", flush=True)

    try:
        if args.back:
            version = crossing.back(say=say)
            ok(f"back on Python: {version.name}")
            return 0
        try:
            channel = config_module.load().runner.update_channel
        except config_module.ConfigError as error:
            # What the other version would refuse to start on.
            raise crossing.Refused(f"the configuration does not read: {error}") from error
        archive = Path(args.node).expanduser().resolve() if args.node else None
        version = crossing.cross(archive, channel, say=say)
    except crossing.Refused as error:
        bad(str(error))
        return 1
    ok(f"this Ponos runs on Node now: {version.name} — `ponos update --back` returns to Python")
    return 0


def _remake_environment() -> int:
    """`ponos update --environment`: the `.venv` of the version in use, made again.

    What `ponos doctor` prints when it is missing, outlived its Python, or lost
    a package. Made beside and renamed into place, as for a new version.
    """
    if config_module.in_container():
        bad(update_module.CONTAINER)
        return 1
    version = update_module.installed_version()
    if version is None:
        where = update_module.app_dir()
        bad(f"{where} was not installed by install.sh: it has no environment of its own")
        return 1
    problem = environment.create(version)
    if problem:
        bad(problem)
        return 1
    state, said = environment.diagnose(version)
    (ok if state == "ok" else warn)(said)
    return 0


def command_export(args: argparse.Namespace) -> int:
    """Write this Ponos to one archive — never its vault, never a secret. See transfer.py."""
    from .. import disk, transfer

    categories = [
        key
        for key in transfer.DEFAULTS
        if not (key == "tickets" and not args.tickets) and key not in (args.skip or [])
    ]
    if args.conversations:
        categories.append("conversations")
    try:
        name, blob, manifest = transfer.export(categories)
    except transfer.TransferError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    target = Path(args.output or name)
    if target.is_dir():
        target = target / name
    try:
        with open(target, "wb", opener=disk.opener()) as handle:
            handle.write(blob)
    except OSError as error:
        print(f"{RED}cannot write{RESET} {target}: {error}", file=sys.stderr)
        return 1
    counts = ", ".join(f"{key} {number}" for key, number in manifest["counts"].items())
    print(f"exported to {target} — {counts}")
    _print_secrets(manifest["secrets"])
    return 0


def _print_secrets(said: dict[str, list[Any]]) -> None:
    """The secrets an archive does not carry, by name: what to type again after an import."""
    configured = {str(entry.get("name")) for entry in said.get("config", [])}
    names = [str(entry.get("name")) for entry in said.get("vault", []) if isinstance(entry, dict)]
    names += [f"{entry.get('name')} ({entry.get('setting')})" for entry in said.get("config", [])]
    names += [str(name) for name in said.get("own", []) if str(name) not in configured]
    if names:
        print(f"{DIM}not in the archive, to type again after an import:{RESET} {', '.join(names)}")


def command_import(args: argparse.Namespace) -> int:
    """Read an archive of `ponos export` into this Ponos — merged unless `--replace`."""
    from .. import transfer

    try:
        archive = transfer.read(Path(args.archive).read_bytes())
    except OSError as error:
        print(f"{RED}cannot read{RESET} {args.archive}: {error}", file=sys.stderr)
        return 1
    except transfer.TransferError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    mode = transfer.REPLACE if args.replace else transfer.MERGE
    apply = not args.dry_run
    confirmed = bool(args.yes)
    if apply and args.replace and not confirmed:
        if not sys.stdin.isatty():
            print(
                f"{RED}refused:{RESET} --replace empties the chosen categories first — "
                "add --yes to confirm it",
                file=sys.stderr,
            )
            return 1
        answer = input("Replace what this Ponos holds in those categories? Type yes: ")
        confirmed = answer.strip().lower() == "yes"
        if not confirmed:
            print("nothing imported")
            return 1
    try:
        said = transfer.run(archive, args.only or None, mode=mode, apply=apply, confirmed=confirmed)
    except transfer.TransferError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    print(
        f"{'imported' if apply else 'would import'} ({mode}) from an export of Ponos "
        f"{said['ponos']}, {said['created']}"
    )
    for category in said["categories"]:
        if category["key"] not in said["chosen"]:
            continue
        line = (
            f"  {category['key']}: {category['imported']} of {category['count']}"
            f", {category['ignored']} already here"
        )
        if category["conflicts"]:
            line += f", {len(category['conflicts'])} in conflict: {', '.join(category['conflicts'][:10])}"
        print(line)
    if said["backup"]:
        print(f"the database as it was: {said['backup']}")
    _print_secrets(said["secrets"])
    return 0


def command_migrate(args: argparse.Namespace) -> int:
    """This Ponos moved whole to another machine, and back — see migration.py and guide/server.md."""
    from .. import migration

    if args.action == "export":
        return _migrate_export(args)
    if args.action == "import":
        return _migrate_import(args)
    configuration = load_config()
    running = [f"{_public(record.id)}  {record.title}" for record in _running(configuration)]
    title("Before moving")
    held = pause.current()
    (ok if held else warn)(_paused_line(held) if held else "not paused — ponos pause")
    for line in migration.blockers(running):
        bad(line)
    if not running:
        ok("no session running")
    if migration.console_answers(configuration.web.port):
        warn(
            f"the console answers on port {configuration.web.port} — `ponos service off` before the export"
        )
    found = migration.worktrees()
    unsaved = [one for one in found if one.unsaved]
    title(f"{len(found)} worktree(s), {len(unsaved)} with work only this machine has")
    for one in unsaved:
        warn(f"{one.path.name}  {one.branch or '?'}  {DIM}{one.state}{RESET}")
    with db.transaction(immediate=False) as connection:
        _print_migration_board(
            migration.unclonable(connection),
            migration.recurrences(connection),
            migration.mentions(connection),
        )
    print(f"{DIM}this machine's timezone: {schedules_module.timezone_name() or 'unknown'}{RESET}")
    return 0


def _print_migration_board(
    by_hand: list[tuple[str, str]], recurrences: list[Any], mentions: list[Any]
) -> None:
    """What to look at again on the other machine: clones, recurrences, the browsers of before."""
    if by_hand:
        title(f"{len(by_hand)} project(s) with no GitHub repository — copy their clone by hand")
        for name, path in by_hand:
            warn(f"{name}  {DIM}{path}{RESET}")
    title(f"{len(recurrences)} recurrence(s) — check each one's hour after the import")
    for one in recurrences:
        mark = f"{GREEN}✓{RESET}" if one.active else f"{DIM}·{RESET}"
        when = " ".join(part for part in (one.cadence, one.day, one.at) if part)
        line = f"  {mark} {one.title}  {DIM}{when}{RESET}"
        if one.outdated:
            line += f"  {YELLOW}names {', '.join(one.outdated)}{RESET}"
        print(line)
    if mentions:
        title(f"{len(mentions)} other place(s) naming Claude in Chrome or a deviceId")
        for one in mentions:
            warn(f"{one.kind}: {one.title}  {DIM}{', '.join(one.words)}{RESET}")


def _migrate_export(args: argparse.Namespace) -> int:
    from .. import migration

    configuration = load_config()
    running = [f"{_public(record.id)}  {record.title}" for record in _running(configuration)]
    target = Path(args.output or migration.filename())
    if target.is_dir():
        target = target / migration.filename()
    try:
        manifest = migration.pack(target, running)
    except migration.MigrationError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    print(f"written {target} — {', '.join(manifest['carried'])}")
    unsaved = [one for one in migration.worktrees() if one.unsaved]
    if unsaved:
        warn(
            f"{len(unsaved)} worktree(s) hold work that is not in the archive — ponos migrate check"
        )
    if migration.KEY in manifest["carried"]:
        print(
            f"{YELLOW}it holds the vault and its key: every secret of this Ponos.{RESET} "
            "Carry it over the tailnet, and delete it once imported."
        )
    return 0


def _migrate_import(args: argparse.Namespace) -> int:
    from .. import migration

    apply = not args.dry_run
    if apply and not args.yes:
        if not sys.stdin.isatty():
            print(
                f"{RED}refused:{RESET} the import replaces this Ponos — add --yes to confirm it",
                file=sys.stderr,
            )
            return 1
        answer = input(
            "Replace this Ponos with the archive's? What is here is moved aside. Type yes: "
        )
        if answer.strip().lower() != "yes":
            print("nothing imported")
            return 1
    try:
        port = config_module.load().web.port
    except config_module.ConfigError:
        port = 8787
    try:
        said = migration.unpack(Path(args.archive), apply=apply, port=port)
    except migration.MigrationError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    counts = ", ".join(f"{table} {number}" for table, number in said["counts"].items())
    print(
        f"{'imported' if apply else 'would import'} a Ponos {said['ponos']} of {said['created']} — {counts}"
    )
    if said["kept"]:
        print(f"what was here: {said['kept']}")
    if said["key"]:
        print(f"the vault's key: {said['key']}")
    zones = said["timezone"]
    if zones["archive"] and zones["archive"] != zones["here"]:
        warn(
            f"the recurrences were written for {zones['archive']}, and this machine is in "
            f"{zones['here'] or 'an unknown zone'}: set TZ={zones['archive']}"
        )
    if said["paths_dropped"]:
        print(f"cloned again from GitHub at their first ticket: {', '.join(said['paths_dropped'])}")
    _print_migration_board(said["by_hand"], said["recurrences"], said["mentions"])
    if apply:
        print(f"{BOLD}Ponos is paused.{RESET} Check, then: ponos resume")
    return 0
