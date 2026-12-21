"""What was done and said: `history` and the console's conversations."""

from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timedelta
from typing import Any

from .. import config as config_module
from .. import journal, spending, state, tickets
from .terminal import BOLD, DIM, RESET, _colour, bad


def _console_url() -> str:
    """Where the console is, for a link — nothing when the configuration cannot say."""
    try:
        return config_module.load().console_url
    except config_module.ConfigError:
        return ""


def command_history_csv(args: argparse.Namespace) -> int:
    """Every session of a period as CSV on the standard output: see `spending.py`."""
    try:
        if args.month:
            first, last = spending.month_span(args.month)
        else:
            last = date.fromisoformat(args.to) if args.to else datetime.now().date()
            first = date.fromisoformat(args.since) if args.since else last - timedelta(days=29)
    except ValueError as error:
        bad(str(error))
        return 2
    if first > last:
        bad("the period ends before it starts")
        return 2
    after, before = spending.window(first, last)
    lines = spending.rows(
        state.lines(after, before),
        first,
        last,
        project=args.project,
        models=journal.models(),
        console=_console_url(),
    )
    sys.stdout.write(spending.write(lines))
    return 0


def _entry_name(entry: dict[str, Any]) -> str:
    """A history line's ticket: its title, behind its public id when the line knows the ticket."""
    title_ = str(entry.get("ticket", ""))
    found = tickets.get(str(entry["id"])) if entry.get("id") else None
    return f"{found.public_id} {title_}" if found and found.public_id else title_


def command_history(args: argparse.Namespace) -> int:
    if args.csv:
        return command_history_csv(args)
    entries = state.history(args.number)
    if not entries:
        print("No ticket handled yet.")
        return 0
    for entry in entries:
        status = entry.get("status", "?")
        colour = _colour(status)
        seconds = entry.get("seconds")
        timing = (
            f" {DIM}({seconds / 60:.0f} min){RESET}" if isinstance(seconds, (int, float)) else ""
        )
        cost = entry.get("cost_usd")
        price = f" {DIM}(${float(cost):.2f}){RESET}" if isinstance(cost, (int, float)) else ""
        line = (
            f"  {colour}{status:<7}{RESET} {entry.get('at', '')}  "
            f"{_entry_name(entry)}{timing}{price}"
        )
        print(line)
        detail = entry.get("pull_request") or entry.get("reason") or ""
        if detail:
            print(f"          {DIM}{detail}{RESET}")
    return 0


def command_chats(args: argparse.Namespace) -> int:
    """The latest conversations of the console: the id to hand to `ponos chat`."""
    from ..web import chats

    found = chats.listing(args.search or "")[: max(args.number, 1)]
    if not found:
        print("No conversation yet." if not args.search else "No conversation matches.")
        return 0
    for item in found:
        project = f" {DIM}[{item['project']}]{RESET}" if item["project"] else ""
        print(
            f"  {BOLD}{item['id']}{RESET}  {DIM}{str(item['updated'])[:16].replace('T', ' ')}{RESET}  "
            f"{item['title'] or 'Untitled conversation'}{project}"
        )
    return 0


def command_chat(args: argparse.Namespace) -> int:
    """One conversation, as text: what the user and the assistant said, in order."""
    from ..web import chats

    found, several = chats.resolve(args.conversation)
    if found is None:
        if several:
            bad(f"{args.conversation} names several conversations: {', '.join(several)}")
        else:
            bad(f"no conversation {args.conversation} — `ponos chats` lists them")
        return 1
    print(chats.transcript(found, tools=args.tools))
    return 0
