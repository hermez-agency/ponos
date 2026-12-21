"""What every command says on a terminal, and reads the configuration with."""

from __future__ import annotations

import sys
import time
from datetime import datetime
from typing import Any

from .. import config as config_module
from .. import pause, tickets, timestamps
from ..ticket import short_id

BOLD, DIM, GREEN, RED, YELLOW, RESET = "", "", "", "", "", ""
if sys.stdout.isatty():
    BOLD, DIM = "\033[1m", "\033[2m"
    GREEN, RED, YELLOW, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[0m"


def ok(message: str) -> None:
    print(f"  {GREEN}✓{RESET} {message}")


def bad(message: str) -> None:
    print(f"  {RED}✗{RESET} {message}")


def warn(message: str) -> None:
    print(f"  {YELLOW}!{RESET} {message}")


def title(message: str) -> None:
    print(f"{BOLD}{message}{RESET}")


def _colour(status: str) -> str:
    """Blocked is not a failure: it is a ticket waiting for you."""
    return {"done": GREEN, "failed": RED, "blocked": YELLOW}.get(status, DIM)


def load_config() -> config_module.Config:
    try:
        return config_module.load()
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        raise SystemExit(2) from error


def _since(started: str) -> str:
    try:
        moment = datetime.fromisoformat(started).timestamp()
    except ValueError:
        return ""
    return f", since {_moment(moment)} ({_span(time.time() - moment)})"


def _paused_line(held: pause.Pause) -> str:
    """`paused since 14:32 by Léa, until Tue 01 Dec 09:00` — the pause, as `status` and `pause` say it."""
    since = timestamps.parse(held.since)
    end = held.ends()
    return (
        "Ponos is paused"
        + (f" since {_moment(since.timestamp())}" if since else "")
        + (f" by {held.by}" if held.by else "")
        + (f", until {_moment(end.timestamp())}" if end else ", until `ponos resume`")
        + (" — sessions in flight were paused too" if held.mode == pause.NOW else "")
    )


def _tag(ticket: Any) -> str:
    """` PON-142`, dimmed, for a ticket read from the board — nothing for a page that has none."""
    public = str(ticket.page.raw.get("public_id") or "")
    return f" {DIM}{public}{RESET}" if public else ""


def _public(ticket: object) -> str:
    """`PON-142` for a ticket's id, or the eight characters it used to be said with."""
    found = tickets.get(str(ticket or "")) if ticket else None
    return found.public_id if found and found.public_id else short_id(str(ticket or ""))


def _kept(message: str) -> None:
    """Already there, and left alone. Worth one dim line, not a green tick."""
    print(f"  {DIM}·{RESET} {message}")


def _moment(at: float) -> str:
    """A time on the local clock: the hour today, the day too otherwise."""
    moment = datetime.fromtimestamp(at).astimezone()
    if moment.date() == datetime.now().astimezone().date():
        return moment.strftime("%H:%M")
    return moment.strftime("%a %d %b %H:%M")


def _span(seconds: float) -> str:
    """A duration the way you would say it: `4 h 54 min`, `3 min`, `12 s`."""
    seconds = max(0, round(seconds))
    days, rest = divmod(seconds, 86400)
    hours, rest = divmod(rest, 3600)
    minutes, seconds = divmod(rest, 60)
    if days:
        return f"{days} d {hours} h"
    if hours:
        return f"{hours} h {minutes} min"
    if minutes:
        return f"{minutes} min"
    return f"{seconds} s"
