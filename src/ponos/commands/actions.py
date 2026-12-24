"""What acts on a ticket, or on the run of them all: the moves the console makes."""

from __future__ import annotations

import argparse
import sys
import time
from datetime import datetime
from typing import Any

from .. import config as config_module
from .. import git, pause, store, tickets
from ..ticket import short_id
from .terminal import DIM, RED, RESET, _paused_line, _public, _span, load_config, title


def _statuses(config: config_module.Config) -> dict[str, str]:
    """Every word `ponos move` takes for a status, and the column it means.

    The keys of the board (`ready`, `running`, `review`…) and the words the
    board writes (`progress`), in any case.
    """
    from ..web.tickets import COLUMNS

    names = {key: key for key in ("draft", *COLUMNS)}
    for key in list(names):
        names.setdefault(config.board.state(key).casefold(), key)
    return names


def command_move(args: argparse.Namespace) -> int:
    """Move a ticket to another status, the way the console does — without its login.

    A session of a status change (« On ») moves other tickets, and the console's
    API answers 401 once its login has expired. This takes the console's own
    path (`Api.set_status`: the same checks, the same journal), alone.
    """
    from ..web.api import Api

    configuration = load_config()
    names = _statuses(configuration)
    key = names.get(args.status.strip().casefold())
    if key is None:
        print(
            f"{RED}error:{RESET} unknown status “{args.status}” — one of {', '.join(sorted(set(names.values())))}",
            file=sys.stderr,
        )
        return 2
    seen: str | None = None
    if args.source is not None:
        wanted = names.get(args.source.strip().casefold())
        if wanted is None:
            print(f"{RED}error:{RESET} unknown status “{args.source}” for --from", file=sys.stderr)
            return 2
        seen = configuration.board.state(wanted)
    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    api = Api.alone(configuration)
    try:
        # The date first: a ticket made ready must not be seen by the daemon before it.
        when = getattr(args, "at", "") or ""
        dated = api.set_scheduled(record.id, when)["scheduled"] if when else ""
        page = api.runner.client.page(record.id)
        current = str(store.read(page, configuration.board.prop("status")) or "")
        if current.casefold() == configuration.board.state(key).casefold() and seen is None:
            if dated:
                print(f"{record.title} stays in “{current}”, scheduled for {dated}")
                return 0
            print(f"{record.title} is already in “{current}”")
            return 0
        if seen is not None and current != seen:
            print(
                f"{RED}refused:{RESET} {record.title} is in “{current or 'no status'}”, not “{seen}”",
                file=sys.stderr,
            )
            return 1
        api.reader.hold(page)
        moved = api.set_status(record.id, key, current)
        if moved.get("sync") == "pending":
            problem = _flush_move(api)
            if problem:
                print(f"{RED}refused:{RESET} {problem}", file=sys.stderr)
                return 1
    except (ValueError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    later_on = f", scheduled for {dated}" if dated else ""
    # What it is in now: a ticket made ready whose moment has not come waits.
    landed = tickets.get(record.id)
    now_in = landed.status if landed and moved.get("sync") == "pending" else moved["status"]
    print(f"{record.title} #{_public(record.id)}: {current or 'no status'} → {now_in}{later_on}")
    return 0


def command_fix(args: argparse.Namespace) -> int:
    """« Rebase, resolve and fix » a blocked ticket — the console's button, without its login.

    For an « On » prompt as much as for a terminal: the decision the console
    writes (decisions.py), on a ticket stopped on the merge chain, at most
    `decisions.MOST_FIXES` times; `--choice` is what to keep in a conflict that
    asks for one.
    """
    from ..web.api import Api

    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    api = Api.alone(load_config())
    try:
        moved = api.decide(record.id, "fix", text=getattr(args, "choice", "") or "", channel="CLI")
        if moved.get("sync") == "pending" and (problem := _flush_move(api)):
            print(f"{RED}refused:{RESET} {problem}", file=sys.stderr)
            return 1
    except (ValueError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    print(f"{record.title} #{_public(record.id)}: rebase, resolve and fix — back in ready")
    return 0


def _running(configuration: config_module.Config) -> list[Any]:
    """The tickets whose session is going, oldest first."""
    running = configuration.board.state("running")
    return sorted(
        (record for record in tickets.listing() if record.status == running),
        key=lambda record: record.edited_at,
    )


def _running_line(record: Any, client: Any) -> str:
    """`PON-142  Title  (project, 12 min)` — one ticket in progress, as the lists say it."""
    try:
        age = _span(time.time() - datetime.fromisoformat(record.edited_at).timestamp())
    except ValueError:
        age = "?"
    project = "no project"
    if record.project:
        try:
            project = client.page(record.project).title or record.project
        except store.StoreError:
            # A name is a courtesy: the line is said with the id when no page gives it.
            project = record.project
    return f"{_public(record.id)}  {record.title}  {DIM}({project}, {age}){RESET}"


def _confirmed(question: str, assume_yes: bool) -> bool:
    """A yes typed at the terminal, or given in advance with `--yes`; no terminal, no."""
    if assume_yes:
        return True
    if not sys.stdin.isatty():
        print(f"{RED}refused:{RESET} {question} — nobody to ask here, pass --yes", file=sys.stderr)
        return False
    return input(f"{question} [y/N] ").strip().lower() in ("y", "yes")


def _stop_one(api: Any, configuration: config_module.Config, record: Any, action: str) -> int:
    """Stop one ticket's session through the console's own path (`Api.set_status` → `_stop`)."""
    from ..web.tickets import STOP_WAIT_SECONDS, _worktrees

    name = _public(record.id)
    try:
        page = api.runner.client.page(record.id)
        current = str(store.read(page, configuration.board.prop("status")) or "")
        if current != configuration.board.state("running"):
            print(
                f"{RED}refused:{RESET} {name} is in “{current or 'no status'}”, nothing to stop",
                file=sys.stderr,
            )
            return 1
        print(f"Stopping {name}… the session has up to {STOP_WAIT_SECONDS} s to end", flush=True)
        api.reader.hold(page)
        moved = api.set_status(record.id, "paused" if action == "pause" else "cancelled", current)
        if moved.get("sync") == "pending":
            problem = _flush_move(api)
            if problem:
                print(f"{RED}refused:{RESET} {problem}", file=sys.stderr)
                return 1
    except (ValueError, LookupError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    if action == "abandon":
        print(f"{name} abandoned, its worktree removed")
        return 0
    saved = [git.current_branch(path) for path in _worktrees(short_id(record.id))]
    where = f", work saved on the branch {saved[0]}" if saved and saved[0] else ""
    print(f"{name} paused{where}")
    return 0


def command_stop(args: argparse.Namespace) -> int:
    """Pause or abandon a session in progress, the way the console's buttons do — without its login.

    The console's own path (`Api.set_status` → `_stop`): the same checks, the
    same save of the worktree, the same comment on the ticket, the same journal.
    Without a ticket and without `--all` it lists what is running and stops nothing.
    """
    from ..web.api import Api

    configuration = load_config()
    running = _running(configuration)
    if args.ticket is None and not args.all:
        if not running:
            print("No ticket in progress.")
        else:
            client = Api.alone(configuration).runner.client
            title(f"{len(running)} ticket(s) in progress")
            for record in running:
                print(f"  {_running_line(record, client)}")
        print(
            f"\n{DIM}ponos stop <ticket>            pause its session, work saved on its branch\n"
            f"ponos stop <ticket> --abandon  stop it and remove its worktree\n"
            f"ponos stop --all               pause every session   (--yes: do not ask){RESET}"
        )
        return 0
    if args.all and (args.ticket is not None or args.abandon):
        print(
            f"{RED}error:{RESET} --all pauses every session: no ticket, no --abandon",
            file=sys.stderr,
        )
        return 2
    if args.all:
        if not running:
            print("No ticket in progress, nothing to stop.")
            return 0
        api = Api.alone(configuration)
        title(f"{len(running)} session(s) to pause")
        for record in running:
            print(f"  {_running_line(record, api.runner.client)}")
        if not _confirmed(f"Pause these {len(running)} session(s)?", args.yes):
            print("Nothing stopped.")
            return 1
        failed = [record for record in running if _stop_one(api, configuration, record, "pause")]
        return 1 if failed else 0
    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    if record.status != configuration.board.state("running"):
        print(
            f"{RED}refused:{RESET} {_public(record.id)} is in “{record.status}”, nothing to stop",
            file=sys.stderr,
        )
        return 1
    if args.abandon and not _confirmed(
        f"Abandon {_public(record.id)} “{record.title}”? Its worktree is removed.", args.yes
    ):
        print("Nothing stopped.")
        return 1
    action = "abandon" if args.abandon else "pause"
    return _stop_one(Api.alone(configuration), configuration, record, action)


def _flush_moves(api: Any) -> str:
    """Send every move waiting in the outbox; "" once they are all on the board — see `_flush_move`."""
    for _ in range(4):
        wait = api.outbox.flush(api._send, lambda: None)
        marks = api.outbox.marks()
        if not marks:
            return ""
        refused = [write for write in marks.values() if write.state != "pending"]
        if refused:
            write = refused[0]
            return write.error or f"the board did not take {write.status}"
        time.sleep(min(wait, 5.0))
    return "the board did not answer in time"


def command_pause(args: argparse.Namespace) -> int:
    """Pause Ponos as a whole — the console's Pause button, without its login. See pause.py.

    Nothing new starts, nothing is merged or published; `--now` pauses the
    sessions in flight too, by the path of `ponos stop`. `--until` resumes on
    its own at that moment. Pausing a paused Ponos changes its mode and its end.
    """
    from ..web.api import Api

    configuration = load_config()
    until = " ".join(args.until or []).strip()
    try:
        pause.until_of(until)
    except ValueError as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    mode = pause.NOW if args.now else pause.DRAIN
    api = Api.alone(configuration)
    if mode == pause.NOW:
        running = _running(configuration)
        if running:
            title(f"{len(running)} session(s) to pause with Ponos")
            for record in running:
                print(f"  {_running_line(record, api.runner.client)}")
            if not _confirmed(f"Pause Ponos and these {len(running)} session(s)?", args.yes):
                print("Nothing paused.")
                return 1
            print("Stopping the sessions… each has up to a minute to end", flush=True)
    try:
        api.pause_runner(mode, until, "terminal")
    except (ValueError, LookupError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    problem = _flush_moves(api)
    held = pause.current()
    if held is None:
        print(f"{RED}refused:{RESET} the pause was not kept", file=sys.stderr)
        return 1
    print(_paused_line(held))
    if held.stopped:
        print(f"  {len(held.stopped)} session(s) paused, work saved — back in Ready at the resume")
    if problem:
        print(f"{RED}the board:{RESET} {problem}", file=sys.stderr)
        return 1
    print(f"{DIM}ponos resume   to start again{RESET}")
    return 0


def command_resume(args: argparse.Namespace) -> int:
    """Without a ticket, Ponos resumed as a whole; with one, a paused ticket back in « Ready ».

    The second is `ponos move <ticket> ready`, from « paused » only. The first
    is the console's Resume button: the tickets the pause stopped in flight go
    back in Ready, and the daemon is woken to start what is ready.
    """
    if args.ticket:
        return command_move(
            argparse.Namespace(ticket=args.ticket, status="ready", source="paused", at="")
        )
    from ..web.api import Api

    held = pause.current()
    if held is None:
        print("Ponos is not paused.")
        return 0
    api = Api.alone(load_config())
    try:
        api.resume_runner()
    except (ValueError, LookupError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    problem = _flush_moves(api)
    back = f" — {len(held.stopped)} ticket(s) back in Ready" if held.stopped else ""
    print(f"Ponos resumed{back}")
    if problem:
        print(f"{RED}the board:{RESET} {problem}", file=sys.stderr)
        return 1
    return 0


def command_schedule(args: argparse.Namespace) -> int:
    """Hold a ticket back until a moment, move that moment, or remove it with `now`.

    The console's own path (`Api.set_scheduled`), as `move` takes `set_status`:
    the status is left as it is — a draft stays a draft, dated.
    """
    from ..web.api import Api

    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    said = " ".join(args.when).strip()
    wanted = "" if said.casefold() in ("now", "maintenant", "none", "") else said
    api = Api.alone(load_config())
    try:
        dated = api.set_scheduled(record.id, wanted)["scheduled"]
    except (ValueError, LookupError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    if dated:
        print(f"{record.title} #{_public(record.id)}: scheduled for {dated}")
    else:
        print(f"{record.title} #{_public(record.id)}: no date — it runs as soon as it may")
    return 0


def _update(ticket: str, fields: dict[str, Any]) -> int:
    """Fields written through `Api.update_ticket`, the road the MCP's `update_task` takes too."""
    from ..web.api import Api

    record = _find_ticket(ticket)
    if record is None:
        return 1
    api = Api.alone(load_config())
    try:
        done = api.update_ticket(record.id, fields)
    except (ValueError, LookupError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    print(f"{record.title} #{_public(record.id)}: {', '.join(done['changed'])} changed")
    return 0


def command_on(args: argparse.Namespace) -> int:
    """Write the prompt a ticket runs at each change of its status; nothing clears it."""
    return _update(args.ticket, {"on": " ".join(args.prompt)})


def command_edit(args: argparse.Namespace) -> int:
    """Change fields of a ticket: only the options given, an empty one clears its field."""
    fields = {
        name: getattr(args, name)
        for name in (
            "title",
            "body",
            "on",
            "priority",
            "model",
            "effort",
            "validation",
            "project",
            "kind",
            "subtype",
            "scheduled",
            "after",
        )
        if getattr(args, name, None) is not None
    }
    if fields.get("body") == "-":
        fields["body"] = sys.stdin.read()
    if not fields:
        print(f"{RED}error:{RESET} nothing to change: give at least one option", file=sys.stderr)
        return 2
    return _update(args.ticket, fields)


def _flush_move(api: Any) -> str:
    """Send the move waiting in the outbox, as many times as its backoff allows; "" when it is on the board."""
    for _ in range(4):
        wait = api.outbox.flush(api._send, lambda: None)
        marks = api.outbox.marks()
        if not marks:
            return ""
        write = next(iter(marks.values()))
        if write.state != "pending":
            return write.error or f"the board did not take {write.status}"
        time.sleep(min(wait, 5.0))
    return "the board did not answer in time"


def command_comment(args: argparse.Namespace) -> int:
    """Comment on a ticket, the way a reply from the console does — without its login."""
    from ..web.api import Api

    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    text = " ".join(args.text) if isinstance(args.text, list) else str(args.text)
    api = Api.alone(load_config())
    try:
        api.tell(record.id, text)
    except (ValueError, store.StoreError) as error:
        print(f"{RED}refused:{RESET} {error}", file=sys.stderr)
        return 1
    print(f"commented on {record.title} #{_public(record.id)}")
    return 0


def _find_ticket(wanted: str) -> Any:
    """The one ticket an ID in any form names — `PON-142`, full, short, or a ticket's URL — or None, said."""
    found = tickets.resolve(wanted)
    if found is None:
        print(f"No ticket for {wanted}", file=sys.stderr)
    return found
