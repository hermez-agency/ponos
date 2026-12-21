"""What a ticket's sessions left: `logs` and `show`."""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
import time
from typing import Any

from .. import db, journal, log, state, tickets
from .actions import _find_ticket
from .terminal import BOLD, DIM, RESET, _colour, _public


def _names(reference: str, filename: str) -> bool:
    """Does this log belong to that ticket, however the ID was pasted?

    A full ID, a dashed one, a URL, or just the short form all have to work —
    log files are named by the ticket's *last* eight characters, which is not
    what someone copying an ID from the console has in hand.
    """
    probe = reference.strip().rstrip("/").rsplit("/", 1)[-1].rsplit("-", 1)[-1].replace("-", "")
    forms = {probe, probe[-8:]} if len(probe) >= 8 else {probe}
    return any(form and form in filename for form in forms)


def _journal_runs(ticket: str = "") -> list[dict[str, Any]]:
    """A ticket's runs from the local journal, newest first — none if it cannot be read."""
    try:
        return journal.runs(ticket)
    except (db.DatabaseError, sqlite3.Error) as error:
        print(f"{DIM}(the run journal cannot be read: {error}){RESET}", file=sys.stderr)
        return []


def _print_runs(runs: list[dict[str, Any]]) -> int:
    """`ponos logs --runs`: one line per run, and the log that holds all of it."""
    if not runs:
        print("No run in the journal yet.")
        return 0
    for run in runs:
        status = run["status"] or ("running" if not run["ended_at"] else "?")
        cost = f" · ${run['cost_usd']:.2f}" if run["cost_usd"] else ""
        print(
            f"  {_colour(status)}{status:<9}{RESET} {run['started_at'][:16].replace('T', ' ')}"
            f"  {_public(run['ticket'])}  {run['title']}  {DIM}{run['steps']} steps{cost}{RESET}"
        )
        detail = run["reason"]
        if detail:
            print(f"            {DIM}{str(detail)[:90]}{RESET}")
        if run["log"]:
            print(f"            {DIM}{state.logs_dir() / run['log']}{RESET}")
    return 0


def _print_service(follow: bool) -> int:
    """`ponos logs --service`: the end of ponos.log, and what is written next with -f."""
    target = log.path()
    if not target.exists():
        print("No service log yet.")
        return 0
    print(f"{DIM}{target}{RESET}", file=sys.stderr)
    for line in log.tail(200, target):
        print(line)
    if not follow:
        return 0
    handle = target.open(encoding="utf-8", errors="replace")
    handle.seek(0, os.SEEK_END)
    try:
        while True:
            line = handle.readline()
            if line:
                print(line, end="", flush=True)
                continue
            # Turned over by whoever wrote past a megabyte: the new file, from its start.
            try:
                moved = os.stat(target).st_ino != os.fstat(handle.fileno()).st_ino
            except OSError:
                moved = False
            if moved:
                handle.close()
                handle = target.open(encoding="utf-8", errors="replace")
                continue
            time.sleep(0.5)
    except KeyboardInterrupt:
        return 0
    finally:
        handle.close()


def command_logs(args: argparse.Namespace) -> int:
    if args.service:
        return _print_service(args.follow)
    if args.runs:
        return _print_runs(_journal_runs(args.ticket or ""))
    logs = sorted(state.logs_dir().glob("*.jsonl"))
    if not logs:
        print("No log yet.")
        return 0
    target = logs[-1]
    if args.ticket:
        named = tickets.resolve(args.ticket)
        if named is not None:
            args.ticket = named.id
        # The journal knows a ticket's runs whatever their log is called — a
        # session started over writes to a second one. The file names are what
        # is left for runs older than the journal.
        known = [
            state.logs_dir() / run["log"]
            for run in _journal_runs(args.ticket)
            if run["log"] and (state.logs_dir() / run["log"]).exists()
        ]
        matches = known[:1] or [path for path in logs if _names(args.ticket, path.name)][-1:]
        if not matches:
            # A run the journal knows, whose file is gone: the rotation took it.
            gone = any(run["log"] for run in _journal_runs(args.ticket))
            print(
                "Log removed by the rotation" if gone else f"No log for {args.ticket}",
                file=sys.stderr,
            )
            return 1
        target = matches[-1]
    print(f"{DIM}{target}{RESET}", file=sys.stderr)
    if args.raw:
        print(target.read_text(encoding="utf-8", errors="replace"))
        return 0
    handle = target.open(encoding="utf-8", errors="replace")
    try:
        while True:
            line = handle.readline()
            if not line:
                if not args.follow:
                    return 0
                time.sleep(0.5)
                continue
            rendered = _render(line)
            if rendered:
                print(rendered, flush=True)
    except KeyboardInterrupt:
        return 0
    finally:
        handle.close()


def command_show(args: argparse.Namespace) -> int:
    """One ticket, its mission, its result and its journal — or, with --result, its result alone.

    The result alone is written as it is, with nothing around it, so that it
    can be piped: `ponos show a49e1a7b --result | wl-copy`.
    """
    record = _find_ticket(args.ticket)
    if record is None:
        return 1
    if args.result:
        if not record.result.strip():
            print(f"No result rendered for {record.title}", file=sys.stderr)
            return 1
        print(record.result.strip())
        return 0
    print(f"{BOLD}{record.title}{RESET}  {DIM}#{_public(record.id)} · {record.status}{RESET}")
    if record.scheduled:
        print(f"  {DIM}not before {record.scheduled}{RESET}")
    if record.after:
        awaited = [(tickets.get(key), key) for key in record.after]
        said = ", ".join(
            f"{_public(key)} ({found.status})" if found else _public(key) for found, key in awaited
        )
        print(f"  {DIM}after {said}{RESET}")
    for heading, text in (
        ("Mission", record.mission),
        ("Result", record.result),
        ("Journal", record.journal),
    ):
        if text.strip():
            print(f"\n{BOLD}{heading}{RESET}\n\n{text.strip()}")
    return 0


def _render(line: str) -> str:
    """One line of the stream-json feed, reduced to what reads."""
    try:
        event = json.loads(line)
    except json.JSONDecodeError:
        return ""
    kind = event.get("type")
    if kind == "assistant":
        pieces = []
        for block in event.get("message", {}).get("content", []):
            if block.get("type") == "text" and block.get("text", "").strip():
                pieces.append(block["text"].strip())
            elif block.get("type") == "tool_use":
                name = block.get("name", "?")
                target = block.get("input", {})
                hint = (
                    target.get("file_path") or target.get("command") or target.get("pattern") or ""
                )
                pieces.append(f"{DIM}· {name} {str(hint)[:100]}{RESET}")
        return "\n".join(pieces)
    if kind == "result":
        cost = event.get("total_cost_usd") or 0
        return f"{BOLD}— end —{RESET} {event.get('num_turns', 0)} turns · ${cost:.3f}"
    return ""
