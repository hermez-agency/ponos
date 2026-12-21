"""`ponos status`: the services, the places, the credits, the board."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import time
from typing import Any

from .. import config as config_module
from .. import credits, daemon, db, pause, state, store, systemd
from ..runner import Runner
from .past import _entry_name
from .terminal import (
    DIM,
    GREEN,
    RESET,
    _colour,
    _kept,
    _moment,
    _paused_line,
    _since,
    _span,
    bad,
    ok,
    title,
    warn,
)


def command_status(args: argparse.Namespace) -> int:
    try:
        configuration = config_module.load()
    except config_module.ConfigError as error:
        bad(str(error))
        return 2

    title("Services")
    _status_services(configuration)
    _status_pause()
    _status_run()
    _status_credits(configuration)
    _status_budget(configuration)
    rules = configuration.permissions
    ok(f"permissions: {len(rules.allowed)} done alone, {len(rules.ask)} always asked")

    title("Board")
    _status_board(configuration)

    title("Recent tickets")
    return _status_recent()


def _status_services(configuration: config_module.Config) -> None:
    """`ponos status` and `ponos service status`: the units, or the loop where there is no systemd."""
    if shutil.which("systemctl"):
        _daemon_line(systemd.read())
        # The console runs by default, so its absence is worth a line: nothing
        # about a ticket goes wrong when it is down, you simply have no board.
        console = subprocess.run(
            ["systemctl", "--user", "is-active", "ponos-web.service"],
            capture_output=True,
            text=True,
        ).stdout.strip()
        (ok if console == "active" else warn)(f"ponos-web.service: {console or 'not installed'}")
        if console == "active":
            print(f"    {DIM}http://{configuration.web.host}:{configuration.web.port}{RESET}")
        else:
            print(f"    {DIM}ponos service on   to start it{RESET}")
        # Off unless somebody published `/mcp` (`ponos tailscale enable`): its
        # absence is the ordinary case, worth a dim line and no warning.
        tailnet = subprocess.run(
            ["systemctl", "--user", "is-active", "ponos-tailscale.service"],
            capture_output=True,
            text=True,
        ).stdout.strip()
        if tailnet == "active":
            ok("ponos-tailscale.service: active")
        else:
            _kept(f"ponos-tailscale.service: {tailnet or 'not installed'}")
    else:
        if daemon.holder():
            ok(f"no systemd — `ponos daemon` runs (pid {daemon.holder()})")
        else:
            warn("no systemd and no daemon — no ticket is taken until `ponos daemon` is started")


def _status_run() -> None:
    """`ponos status`: the places — taken, free, per project — and the queue, with why each waits."""
    holder = state.scheduler()
    if not holder:
        warn("no daemon holds the places — `ponos run` starts what is ready, alone")
        return
    since = _since(str(holder.get("since", "")))
    print(f"  {DIM}scheduler: pid {holder.get('pid')}{since}{RESET}")
    places = state.places()
    if not places or places.get("pid") != holder.get("pid"):
        print(f"  {DIM}its places are not written down yet{RESET}")
        return
    busy, width = places.get("busy") or [], int(places.get("width") or 0)
    ok(f"places: {len(busy)} taken, {places.get('free', 0)} free, of {width}")
    for place in busy:
        what = place.get("title") or {"replies": "the answers to comments"}.get(
            place.get("kind", ""), place.get("kind", "")
        )
        project = f" · {place['project']}" if place.get("project") else ""
        started = _span(time.time() - float(place.get("since") or time.time()))
        print(f"    {DIM}▸{RESET} {what}{DIM}{project} — {started}{RESET}")
    for name, counted in sorted((places.get("projects") or {}).items()):
        print(f"    {DIM}{name}: {counted['busy']} of {counted['limit']} place(s){RESET}")
    queue = places.get("queue") or []
    if not queue:
        print(f"  {DIM}queue: empty{RESET}")
        return
    print(f"  queue: {len(queue)} ticket(s)")
    for waiting in queue:
        print(
            f"    {DIM}…{RESET} {waiting.get('title', '')}  {DIM}{_waits(waiting, places)}{RESET}"
        )


# Why a ticket of the queue waits, as `status` says it.
WAITS = {
    "places": "every place is taken",
    "project": "its project is at its limit",
    "after": "waits for {detail}",
    "date": "not before {detail}",
    "credits": "out of credit",
    "reserve": "the credit reserve is reached",
    "paused": "Ponos is paused",
}


def _waits(waiting: dict[str, Any], places: dict[str, Any]) -> str:
    said = WAITS.get(str(waiting.get("why", "")), str(waiting.get("why", "")))
    return said.format(detail=waiting.get("detail", ""))


def _status_pause() -> None:
    """`ponos status`: Ponos paused as a whole, said before the places it keeps empty."""
    held = pause.current()
    if held is not None:
        warn(_paused_line(held) + " — nothing new is started, merged or published")


def _status_credits(configuration: config_module.Config) -> None:
    """`ponos status`: what is left of the subscription, and what waits for it."""
    # A runner that is on, has tickets and does nothing looks broken. It is not:
    # the subscription's window is spent — or down to the share you asked to
    # keep — and the wait is the point. Both are said, because they stop
    # different things: the first stops everything, the second only what would
    # start a session.
    until = credits.held()
    if until:
        warn(f"out of credit — nothing is run until {credits.when(until)}")
    reserved = credits.held(what="reserve")
    reading = credits.read()
    if reserved:
        warn(
            f"{configuration.runner.credit_reserve_percent}% of the subscription is "
            f"held in reserve — nothing new is started until {credits.when(reserved)}"
        )
    if reading is None:
        seen = credits.last_read()
        warn(
            "subscription usage unknown — "
            + (f"last read {credits.moment(seen)}" if seen else "never read")
            + " — the reserve cannot hold"
        )
        return
    for window in reading.windows:
        label = "session (5 h)" if window.name == "five_hour" else "week"
        resets = f", resets {_moment(window.resets_at)}" if window.resets_at else ""
        (
            warn
            if reserved and window.percent >= 100 - configuration.runner.credit_reserve_percent
            else ok
        )(f"{window.percent:.0f}% of the {label} spent{resets}")
    ok(
        f"read {credits.moment(reading.read_at)}, "
        f"{configuration.runner.credit_reserve_percent}% held in reserve"
    )


def _status_budget(configuration: config_module.Config) -> None:
    """`ponos status`: the spending limits, and today's against the daily one."""
    limit = configuration.budget.daily_usd
    if limit > 0:
        spent = state.spent_today()
        (warn if spent >= limit else ok)(
            f"{spent:.2f} $ spent today, daily limit {limit:.2f} $"
            + (" — nothing new is started until midnight" if spent >= limit else "")
        )
    if configuration.budget.per_ticket_usd > 0:
        ok(f"per-ticket limit {configuration.budget.per_ticket_usd:.2f} $")
    if configuration.runner.on:
        cap = configuration.budget.on_usd
        ok(
            f"« On » prompts: {f'{cap:.2f} $ each' if cap > 0 else 'no spending limit'}, "
            f"{configuration.runner.on_max_depth} generation(s) of chained tickets"
        )


def _status_board(configuration: config_module.Config) -> None:
    """`ponos status`: how many tickets each column holds, the ready one in green."""
    try:
        runner = Runner(configuration, quiet=True)
        counts: dict[str, int] = {}
        for page in runner.client.query(runner.database):
            name = str(store.read(page, configuration.board.prop("status")) or "—")
            counts[name] = counts.get(name, 0) + 1
        if not counts:
            print(f"  {DIM}no ticket{RESET}")
        ready_state = configuration.board.state("ready")
        for name, number in sorted(counts.items(), key=lambda item: -item[1]):
            highlight = GREEN if name == ready_state else DIM
            print(f"  {highlight}{number:>3}{RESET}  {name}")
    except (config_module.ConfigError, store.StoreError) as error:
        bad(f"The board cannot be read: {str(error).splitlines()[0]}")
    except db.DatabaseError as error:
        # The same line `_status_recent` says in its own section.
        bad(f"The board cannot be read: {str(error).splitlines()[0]}")


def _status_recent() -> int:
    """`ponos status`: the last five tickets handled, and what was spent so far."""
    # A database the code cannot read — written by a newer Ponos — is one red
    # line in its own section: the rest of the status was read without it.
    try:
        entries = state.history(5)
        _, spend = state.totals()
    except db.DatabaseError as error:
        bad(str(error))
        return 1
    if not entries:
        print(f"  {DIM}none{RESET}")
    for entry in entries:
        status = entry.get("status", "?")
        seconds = entry.get("seconds")
        timing = (
            f" {DIM}({seconds / 60:.0f} min){RESET}" if isinstance(seconds, (int, float)) else ""
        )
        print(f"  {_colour(status)}{status:<7}{RESET} {_entry_name(entry)}{timing}")
        detail = entry.get("pull_request") or entry.get("reason") or ""
        if detail:
            print(f"          {DIM}{str(detail)[:90]}{RESET}")

    if spend:
        print(f"\n  {DIM}reported spend so far: ${spend:.2f}{RESET}")
    return 0


def _daemon_line(service: systemd.Service) -> None:
    """One line for the daemon's unit: running, or why not."""
    if service.running:
        restarts = f" — restarted {service.restarts} time(s)" if service.restarts else ""
        ok(f"ponos.service: running{restarts}")
    elif service.enabled == "enabled":
        bad(f"ponos.service: enabled, but {service.active or 'stopped'}")
        print(f"    {DIM}ponos service on   to start it{RESET}")
    else:
        warn(f"ponos.service: {service.enabled}")
        print(f"    {DIM}ponos service on   to install and start it{RESET}")
