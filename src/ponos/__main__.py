"""The command line interface.

`daemon` is what `ponos.service` runs; everything else exists so you can find
out what it did without reading a systemd journal.
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
import time
from collections.abc import Callable
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from . import (
    channels,
    conversation,
    credits,
    daemon,
    db,
    environment,
    git,
    github_checks,
    guards,
    health,
    ids,
    journal,
    launches,
    leftovers,
    log,
    pause,
    priority,
    projectless,
    session,
    spending,
    state,
    store,
    subtypes,
    systemd,
    ticket_page,
    tickets,
    timestamps,
    vault,
    vault_store,
    voice,
)
from . import config as config_module
from . import schedules as schedules_module
from . import update as update_module
from .runner import Runner
from .ticket import Ticket, short_id

BOLD, DIM, GREEN, RED, YELLOW, RESET = "", "", "", "", "", ""
if sys.stdout.isatty():
    BOLD, DIM = "\033[1m", "\033[2m"
    GREEN, RED, YELLOW, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[0m"

# The command is `ponos`, the product Ponos: argparse and `--version` say the
# first, sentences the second.
PRODUCT = "ponos"
NAME = "Ponos"
TAGLINE = "Runs your tickets with Claude Code, on its own board."


def ok(message: str) -> None:
    print(f"  {GREEN}✓{RESET} {message}")


def bad(message: str) -> None:
    print(f"  {RED}✗{RESET} {message}")


def warn(message: str) -> None:
    print(f"  {YELLOW}!{RESET} {message}")


def title(message: str) -> None:
    print(f"{BOLD}{message}{RESET}")


def _names(reference: str, filename: str) -> bool:
    """Does this log belong to that ticket, however the ID was pasted?

    A full ID, a dashed one, a URL, or just the short form all have to work —
    log files are named by the ticket's *last* eight characters, which is not
    what someone copying an ID from the console has in hand.
    """
    probe = reference.strip().rstrip("/").rsplit("/", 1)[-1].rsplit("-", 1)[-1].replace("-", "")
    forms = {probe, probe[-8:]} if len(probe) >= 8 else {probe}
    return any(form and form in filename for form in forms)


def _colour(status: str) -> str:
    """Blocked is not a failure: it is a ticket waiting for you."""
    return {"done": GREEN, "failed": RED, "blocked": YELLOW}.get(status, DIM)


def load_config() -> config_module.Config:
    try:
        return config_module.load()
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        raise SystemExit(2) from error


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


def command_list(args: argparse.Namespace) -> int:
    configuration = load_config()
    runner = Runner(configuration, quiet=True)
    tickets, waiting = runner.queue()
    # The validated column keeps a calendar of its own: what you have accepted
    # and dated is waiting to go out, exactly as a dated ready ticket is waiting
    # to run. One list, or the half of it that is shown lies about the other.
    rows = [(ticket, moment, "") for ticket, moment in waiting]
    rows += [(ticket, moment, " · validated") for ticket, moment in runner.scheduled()]
    rows.sort(key=lambda row: row[1])
    # And what is not written yet: a schedule is as much a thing about to happen
    # as a dated ticket is. Showing one without the other would be half a
    # calendar, and the half that surprises you is always the other one.
    births = (
        sorted(
            (
                (schedule, moment)
                for schedule in runner.schedules()
                if schedule.active and (moment := schedule.next) and not schedule.problem
            ),
            key=lambda born: born[1],
        )
        if configuration.runner.schedule
        else []
    )
    if not tickets and not rows and not births:
        print("No ticket ready.")
        return 0
    if tickets:
        title(f"{len(tickets)} ticket(s) to handle, in the order they will run")
    for position, ticket in enumerate(tickets, 1):
        relation = store.read(ticket.page, configuration.board.prop("project")) or []
        project, kind = "?", ""
        if relation:
            try:
                resolved = runner.resolver.resolve(runner.client, relation[0])
                project = resolved.name
                kind = "code" if resolved.is_code else "document"
            except (LookupError, store.StoreError):
                project = f"{YELLOW}project not found{RESET}"
        score = store.read(ticket.page, configuration.board.prop("priority"))
        badges = [
            f"priority {priority.score(score)}" if score not in (None, "") else "",
            str(store.read(ticket.page, configuration.board.prop("model")) or ""),
        ]
        tail = " · ".join([part for part in [project, kind, *badges] if part])
        print(
            f"  {position}. {ticket.title}{_tag(ticket)}\n     {DIM}{tail}{RESET}\n     {DIM}{ticket.url}{RESET}"
        )

    now = datetime.now().astimezone()
    if rows:
        title(f"\n{len(rows)} ticket(s) waiting for their date")
        for ticket, moment, note in rows:
            print(f"  {ticket.title}{_tag(ticket)}\n     {DIM}{_when(moment, now)}{note}{RESET}")

    if births:
        title(f"\n{len(births)} ticket(s) not written yet")
        for schedule, moment in births:
            cadence = " · ".join(
                part for part in (schedule.cadence, schedule.day, schedule.at) if part
            )
            print(f"  {schedule.name}\n     {DIM}{_when(moment, now)} · {cadence}{RESET}")
    return 0


def _when(moment: datetime, now: datetime) -> str:
    """“2026-09-14 09:00 — in 6 days”, the way `list` says a date."""
    delay = moment - now
    hours = delay.total_seconds() / 3600
    if hours < 0:
        return f"{moment.strftime('%Y-%m-%d %H:%M')} — overdue"
    near = f"in {hours:.0f} h" if hours < 48 else f"in {delay.days} days"
    return f"{moment.strftime('%Y-%m-%d %H:%M')} — {near}"


def command_subtypes(args: argparse.Namespace) -> int:
    """The sub-types of the code tickets, and — with --backfill — the ones a prefix says.

    See `Board.backfill_subtypes`: the title's prefix alone, never a session.
    """
    configuration = load_config()
    runner = Runner(configuration, quiet=True)
    column = runner.subtype_column()
    if not column:
        bad(f"no “{configuration.board.prop('subtype')}” column on the board — ponos init adds it")
        return 1
    if args.backfill:
        try:
            filled = runner.backfill_subtypes(write=not args.dry_run, closed=args.all)
        except store.StoreError as error:
            bad(f"the board refused: {error}")
            return 1
        verb = "would be filled" if args.dry_run else "filled"
        title(f"{len(filled)} code ticket(s) {verb} from their prefix")
        for page, key in filled:
            print(f"  {subtypes.BY_KEY[key].icon} {subtypes.option(key):<13} {page.title}")
        return 0
    counts: dict[str, int] = {}
    for page in runner.client.query(runner.database):
        if runner.kind(Ticket(page)) == "code":
            key = subtypes.of(store.read(page, column))
            counts[key] = counts.get(key, 0) + 1
    title("Code tickets, by sub-type")
    for subtype in subtypes.SUBTYPES:
        print(f"  {subtype.icon} {subtype.option:<13} {counts.get(subtype.key, 0)}")
    print(f"  {DIM}  {'(none)':<13} {counts.get('', 0)}{RESET}")
    if counts.get(""):
        print(
            f"  {DIM}ponos subtypes --backfill fills the open ones whose title has a prefix; "
            f"--all the done ones too, which dates their closing today in the statistics{RESET}"
        )
    return 0


def command_schedules(args: argparse.Namespace) -> int:
    """What repeats, when it next happens, and how the last one went.

    `--run` is what makes the thing tryable: a schedule you have just written
    should not need you to wait until Monday to find out what it produces.
    """
    configuration = load_config()
    runner = Runner(configuration, quiet=True)
    try:
        rows = runner.schedules()
    except store.StoreError as error:
        print(f"{RED}the board:{RESET} {error}", file=sys.stderr)
        return 1

    if not runner.workspace.schedules:
        print("Nothing repeats here.")
        return 0
    if args.run:
        return _run_schedule(runner, rows, args.run, force=args.force)
    if not rows:
        print("Nothing repeats here yet — the schedules database is empty.")
        return 0

    now = datetime.now().astimezone()
    title(f"{len(rows)} schedule(s)")
    for schedule in rows:
        mark = f"{GREEN}✓{RESET}" if schedule.active else f"{DIM}·{RESET}"
        cadence = schedule.cadence or f"{YELLOW}no cadence{RESET}"
        when = " ".join(part for part in (schedule.day, schedule.at) if part)
        print(f"  {mark} {schedule.name}  {DIM}{cadence}{(' · ' + when) if when else ''}{RESET}")
        if schedule.problem:
            print(f"     {YELLOW}{schedule.problem}{RESET}")
            continue
        if not schedule.active:
            print(f"     {DIM}unticked — nothing is born{RESET}")
            continue
        nxt = _when(schedule.next, now) if schedule.next else "not computed yet"
        last = schedule.last.strftime("%Y-%m-%d %H:%M") if schedule.last else "never"
        print(f"     {DIM}next {nxt} · last {last}{RESET}")
        if schedule.last_ticket:
            state_of = "still open" if runner._busy(schedule) else "finished"  # noqa: SLF001
            print(f"     {DIM}last occurrence: {state_of}{RESET}")
    if not configuration.runner.schedule:
        warn("runner.schedule = false — none of this runs")
    return 0


def _period_start(schedule: schedules_module.Schedule) -> datetime:
    """The start of the hour (Hourly) or of the day an occurrence belongs to, local time."""
    now = datetime.now().astimezone()
    if schedule.cadence == "Hourly":
        return now.replace(minute=0, second=0, microsecond=0)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _run_schedule(
    runner: Runner, rows: list[schedules_module.Schedule], reference: str, *, force: bool
) -> int:
    """Make one schedule's ticket now, without waiting for its hour."""
    wanted = reference.strip().lower()
    matches = [row for row in rows if row.name.lower() == wanted] or [
        row for row in rows if wanted in row.name.lower()
    ]
    if not matches:
        bad(f"no schedule named “{reference}”")
        print(f"    {DIM}{', '.join(row.name for row in rows) or 'the database is empty'}{RESET}")
        return 1
    if len(matches) > 1:
        warn(f"{len(matches)} schedules match “{reference}” — name one of them:")
        for row in matches:
            print(f"    {row.name}")
        return 1

    schedule = matches[0]
    if schedule.problem:
        bad(f"{schedule.name} — {schedule.problem}")
        return 1
    # The overlap rule holds here too: triggering by hand is still an
    # occurrence, and two of them open at once is the thing it exists to stop.
    # `--force` is how you say you meant it.
    if not force and runner._busy(schedule):  # noqa: SLF001
        warn(f"{schedule.name} — its last ticket is still open")
        print(f"    {DIM}ponos schedules --run “{schedule.name}” --force{RESET}")
        return 1
    # Nor a second one for the same day, finished or not: a post published twice
    # costs more than the one it was meant to replace.
    if not force and state.made_since(schedule.page.id, _period_start(schedule)):
        warn(f"{schedule.name} — an occurrence was already made for this period")
        print(f"    {DIM}ponos schedules --run “{schedule.name}” --force{RESET}")
        return 1
    entry = runner._born(schedule)  # noqa: SLF001
    if not entry:
        return 1
    # `Next` is left where it is: triggering by hand borrows an occurrence, it
    # does not move the rhythm. The one it was already due is skipped by the
    # overlap rule if this ticket is still open when it comes round.
    runner._mark(  # noqa: SLF001
        schedule,
        {runner.config.board.prop("last_run"): datetime.now().astimezone()},
    )
    state.record(entry)
    ok(f"{entry['ticket']} — created, waiting in “{runner.config.board.state('ready')}”")
    return 0


# A symptom said at length is still the ticket's title, cut there; the whole of
# it is the mission.
SYMPTOM_TITLE = 120


def command_diagnose(args: argparse.Namespace) -> int:
    """« X does not work »: a diagnostic ticket, ready unless `--draft` — see diagnostic.py.

    The sentence as it was said, for its title and its mission: the session's
    work is to turn it into a cause, and rewording it here would be guessing
    first. Through the store, as the console and the MCP create theirs.
    """
    configuration = load_config()
    runner = Runner(configuration, quiet=True)
    symptom = " ".join(" ".join(args.symptom).split())
    if not symptom:
        bad('say what does not work: ponos diagnose "the emails do not go out"')
        return 2
    settings = configuration.board
    values: dict[str, object] = {
        settings.prop("status"): settings.state("draft" if args.draft else "ready"),
        settings.prop("type"): runner.kind_name("diagnostic"),
    }
    if args.project:
        try:
            found = _project_named(runner, args.project)
        except store.StoreError as error:
            bad(f"the projects cannot be read: {error}")
            return 1
        if found is None:
            bad(f"no project “{args.project}” (ponos projects lists those the tickets name)")
            return 1
        values[settings.prop("project")] = [found.id]
    title_ = symptom if len(symptom) <= SYMPTOM_TITLE else symptom[: SYMPTOM_TITLE - 1] + "…"
    try:
        page_id = runner.client.create_row(runner.database, title_, values)
        runner.client.append_markdown(page_id, ticket_page.template(runner.voice, symptom))
    except store.StoreError as error:
        bad(f"the diagnostic could not be created: {error}")
        return 1
    where = "in the drafts" if args.draft else "ready: the runner starts it at its next place"
    ok(f"diagnostic created ({_public(page_id)}), {where} — {title_}")
    return 0


def _project_named(runner: Runner, wanted: str) -> store.Page | None:
    """The project page a name (any case, any accent) or an id designates, or None."""
    database = runner.workspace.projects
    if not database:
        return None
    pages = runner.client.query(database)
    found = projectless.match(wanted, ((page.id, page.title) for page in pages))
    return next((page for page in pages if ids.bare(page.id) == found), None)


def command_projects(args: argparse.Namespace) -> int:
    configuration = load_config()
    runner = Runner(configuration, quiet=True)
    seen: dict[str, None] = {}
    for ticket in runner.client.query(runner.database):
        for page_id in store.read(ticket, configuration.board.prop("project")) or []:
            seen.setdefault(page_id, None)
    if not seen:
        print("No project referenced by any ticket.")
        return 0
    title(f"Referenced projects ({len(seen)})")
    failed = 0
    for page_id in seen:
        try:
            project = runner.resolver.resolve(runner.client, page_id)
            where = project.path if project.is_code else f"{DIM}document — no repository{RESET}"
            if project.is_stale:
                # Resolved, and its tickets run — on a fallback. Neither a
                # tick nor a cross: the repository is right, the page is not.
                warn(f"{project.name} → {where}\n    {project.note}")
            else:
                ok(f"{project.name} → {where}")
            if project.path and (why := health.base_without_ci(project.path, configuration.github)):
                warn(f"{project.name}: {why}")
        except (LookupError, store.StoreError) as error:
            failed += 1
            bad(str(error).replace("\n", "\n    "))
    return 1 if failed else 0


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
    from .web import chats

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
    from .web import chats

    found, several = chats.resolve(args.conversation)
    if found is None:
        if several:
            bad(f"{args.conversation} names several conversations: {', '.join(several)}")
        else:
            bad(f"no conversation {args.conversation} — `ponos chats` lists them")
        return 1
    print(chats.transcript(found, tools=args.tools))
    return 0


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


def _statuses(config: config_module.Config) -> dict[str, str]:
    """Every word `ponos move` takes for a status, and the column it means.

    The keys of the board (`ready`, `running`, `review`…) and the words the
    board writes (`progress`), in any case.
    """
    from .web.tickets import COLUMNS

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
    from .web.api import Api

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
    from .web.api import Api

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
    from .web.tickets import STOP_WAIT_SECONDS, _worktrees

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
    from .web.api import Api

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
    from .web.api import Api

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
    from .web.api import Api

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
    from .web.api import Api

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
    from .web.api import Api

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
    from .web.api import Api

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


def _find_ticket(wanted: str) -> Any:
    """The one ticket an ID in any form names — `PON-142`, full, short, or a ticket's URL — or None, said."""
    found = tickets.resolve(wanted)
    if found is None:
        print(f"No ticket for {wanted}", file=sys.stderr)
    return found


def _tag(ticket: Any) -> str:
    """` PON-142`, dimmed, for a ticket read from the board — nothing for a page that has none."""
    public = str(ticket.page.raw.get("public_id") or "")
    return f" {DIM}{public}{RESET}" if public else ""


def _public(ticket: object) -> str:
    """`PON-142` for a ticket's id, or the eight characters it used to be said with."""
    found = tickets.get(str(ticket or "")) if ticket else None
    return found.public_id if found and found.public_id else short_id(str(ticket or ""))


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


def _kept(message: str) -> None:
    """Already there, and left alone. Worth one dim line, not a green tick."""
    print(f"  {DIM}·{RESET} {message}")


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
    from . import conversion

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
    from .channels import telegram as telegram_module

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


def _branch_kept(
    repo: Path, worktree: Path, branch: str, base: str, accounts: dict[str, str] | None = None
) -> str:
    """Why this branch must outlive its worktree — empty when nothing is lost.

    A branch is named after the ticket's ID, so it is the same one on every
    attempt: one left behind by a failure makes `add_worktree` refuse the ticket
    for good. Removing it is therefore the point of `clean` — but that refusal
    is also what protects a session's work, so the branch only goes when it is
    established that nobody else holds what is on it.
    """
    if git.has_ref(repo, f"origin/{branch}"):
        url = github_checks.pull_request_on(repo, branch, accounts)
        if url:
            return f"it is pushed and its pull request is open — {url}"
    if not git.has_ref(repo, f"origin/{base}") and not git.has_ref(repo, base):
        return f"there is no {base} here to compare it against"
    ahead = git.commits_ahead(worktree, base)
    if ahead:
        return f"{ahead} commit(s) of its own are absent from {base}"
    if git.is_dirty(worktree):
        return "the worktree has changes that were never committed"
    return ""


def _sweep(directories: list[Path]) -> None:
    """Remove what `clean --force` was asked to — none of it in flight."""
    try:
        configuration = config_module.load()
        configured_base, accounts = configuration.runner.base_branch, configuration.github
    except config_module.ConfigError:
        configured_base, accounts = "", {}
    for directory in directories:
        if git.is_orphan(directory):
            # `_clear_residues` has weighed every orphan already, and said why
            # this one holds changes: only moving it aside by hand saves them.
            warn(f"{directory} kept — an orphaned worktree holding changes, see above")
            continue
        # Only a repository that lists this directory as one of its worktrees
        # is touched — see `git.repository_of`. Anything else is a directory,
        # and goes as one.
        repo = git.repository_of(directory)
        if not (repo and repo.exists()):
            if (directory / ".git").exists():
                # A clone a session made: git has nothing to say about it.
                shutil.rmtree(directory, ignore_errors=True)
                _said_gone(directory, "")
                continue
            _discard(directory)
            continue
        branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], directory).out
        # A detached HEAD names no branch — `HEAD` is what git answers then, and
        # there is nothing to remove afterwards.
        branch = "" if branch == "HEAD" else branch
        kept = (
            _branch_kept(
                repo, directory, branch, configured_base or git.default_branch(repo), accounts
            )
            if branch
            else ""
        )
        try:
            aside = git.remove_worktree(repo, directory)
        except git.GitError as error:
            warn(str(error))
            continue
        if not _said_gone(directory, aside) or not branch:
            continue
        if kept:
            warn(f"branch {branch} kept — {kept}")
            print(
                f"    {DIM}that ticket cannot run again while it is there:"
                f" git -C {repo} branch -D {branch}{RESET}"
            )
            continue
        dropped = git.delete_branch(repo, branch)
        if dropped.ok:
            print(f"  removed branch {branch}")
        else:
            warn(f"branch {branch} kept — {dropped.err or dropped.out}")


def _said_gone(directory: Path, aside: str) -> bool:
    """Say what became of a directory `clean` took away — what is true, not what was meant.

    `removed` only once it is no longer there, `moved to` when it was put aside,
    and what is left of it otherwise. Whether it is out of the way.
    """
    if aside:
        print(f"  moved {directory} to {aside}")
        print(f"    {DIM}not deletable by this user — remove it with sudo when convenient{RESET}")
        return True
    if not directory.exists():
        print(f"  removed {directory}")
        return True
    left = sorted(str(entry) for entry in directory.iterdir()) if directory.is_dir() else []
    shown = ", ".join(left[:5]) + (f" … {len(left)} in all" if len(left) > 5 else "")
    warn(f"{directory} could not be removed — still there: {shown or 'the directory itself'}")
    return False


def _discard(directory: Path) -> bool:
    """`git.discard`, said: residue and orphans only. Whether it is out of the way."""
    try:
        aside = git.discard(directory)
    except git.GitError as error:
        warn(str(error))
        return False
    return _said_gone(directory, aside)


def _orphan_held(directory: Path, prefix: str) -> bool:
    """Whether an orphaned worktree holds changes nobody committed — said, with what to do."""
    changed = git.orphan_changes(directory, prefix)
    if not changed:
        return False
    shown = ", ".join(changed[:5]) + (f" (+{len(changed) - 5})" if len(changed) > 5 else "")
    aside = config_module.state_dir() / "orphans"
    warn(f"{directory} kept — an orphaned worktree holding changes never committed: {shown}")
    print(f"    {DIM}mkdir -p {aside} && mv {directory} {aside}/   puts it aside{RESET}")
    return True


def _clear_residues(directories: list[Path]) -> list[Path]:
    """Empty the worktree directories that are only residue, and the orphaned
    worktrees holding nothing uncommitted (`git.is_orphan`); the others, untouched.

    An orphan is a worktree git no longer knows: no `git` command works in it,
    so `clean --force` could never remove it as a worktree. What it holds is
    compared with the ticket's branch first — the same check a ticket makes
    before clearing its own path — and changes there keep it, with the command
    that puts it aside.
    """
    try:
        prefix = config_module.load().runner.branch_prefix
    except config_module.ConfigError:
        prefix = config_module.Runner().branch_prefix
    kept: list[Path] = []
    found = 0
    for directory in directories:
        orphan = git.is_orphan(directory)
        residue = directory.parent.name == "worktrees" and git.is_residue(directory)
        if not (orphan or residue) or (orphan and _orphan_held(directory, prefix)):
            kept.append(directory)
            continue
        if not _discard(directory):
            kept.append(directory)
            continue
        found += 1
    if found:
        print(f"  {found} residue(s) and orphaned worktree(s) emptied")
    return kept


def _stray_work() -> tuple[list[leftovers.Project], list[tuple[int, str]]]:
    """The containers and processes still running from a worktree."""
    root = leftovers.worktrees()
    spared = health._spared()
    return (
        [
            project
            for project in leftovers.compose_projects(root)
            if leftovers.worktree_of(project.directory) not in spared
        ],
        leftovers.processes(root, spared=spared),
    )


def _report_stray_work(projects: list[leftovers.Project], held: list[tuple[int, str]]) -> None:
    for project in projects:
        warn(f"compose project {project.name} still has containers — {project.directory}")
    for pid, command in held:
        warn(f"process {pid} still runs in a worktree — {command[:100]}")


def _stop_stray_work() -> int:
    """Stop what a session left running in a worktree no ticket in flight holds.

    The worktrees of the tickets in flight are spared by `_stray_work` itself
    (see `state.going`): the daemon never lets go of its place, so waiting for
    "no run in progress" would be waiting for good.
    """
    projects, held = _stray_work()
    if not projects and not held:
        return 0
    title(f"{len(projects)} compose project(s), {len(held)} process(es) left running")
    _report_stray_work(projects, held)
    for project in projects:
        if leftovers.stop_project(project):
            ok(f"compose project {project.name} brought down")
        else:
            bad(f"compose project {project.name} could not be brought down")
    leftovers.kill([pid for pid, _ in held])
    return 0


def command_clean(args: argparse.Namespace) -> int:
    """Remove what failures left behind: worktrees, branches and scratch dirs."""
    if args.force and _stop_stray_work():
        return 1
    state_root = config_module.state_dir()
    # What a ticket in progress here holds — its worktree and its scratch — is
    # not "left behind": listing it was how `clean --force` once stopped the
    # processes of a session that was running.
    going = {short_id(ticket) for ticket in state.going()}
    directories = [
        directory
        for parent in ("worktrees", "scratch")
        if (state_root / parent).exists()
        for directory in sorted((state_root / parent).iterdir())
        if directory.name.rsplit("-", 1)[-1] not in going
    ]
    # Residue first, forced or not: a directory with no `.git` holds nothing
    # git could lose, only what containers wrote there as root. Emptying it asks
    # nothing of the user, so the list below is only what could be somebody's work.
    directories = _clear_residues(directories)
    if not directories:
        if not args.force:
            _report_stray_work(*_stray_work())
        print("Nothing left behind.")
        return 0
    title(f"{len(directories)} directory(ies) kept")
    for directory in directories:
        repo = git.repository_of(directory)
        branch = git.git(["rev-parse", "--abbrev-ref", "HEAD"], directory).out if repo else ""
        print(f"  {directory}  {DIM}{branch or 'no repository'}{RESET}")
    if not args.force:
        _report_stray_work(*_stray_work())
        print(f"\n{DIM}ponos clean --force to remove them{RESET}")
        return 0
    # A worktree kept by a failure and the worktree a session is working in
    # right now sit side by side, and nothing on disk tells them apart: what
    # is in flight is asked again just before, and spared.
    going = {short_id(ticket) for ticket in state.going()}
    _sweep([path for path in directories if path.name.rsplit("-", 1)[-1] not in going])
    removed = state.prune_logs(args.days)
    if removed:
        print(f"  removed {removed} log file(s) older than {args.days} days")
    # The scratch directory a conversation runs in, for a ticket with no
    # repository. Kept while a session still answers on the ticket — that is
    # what makes the next question land in the same Claude session.
    talks = conversation.clean_talks(
        {short_id(ticket) for ticket in conversation.Threads().talked_on()}
    )
    if talks:
        print(f"  removed {talks} conversation directory(ies)")
    return 0


def command_update(args: argparse.Namespace) -> int:
    """What a run does once an hour, on demand and out loud."""
    if args.environment:
        return _remake_environment()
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
        return 0
    print(f"  {update_module.describe(status)}")
    if args.check:
        print(f"  {DIM}ponos update to apply it{RESET}")
        return 0
    error = update_module.apply(status, settings.interval_seconds)
    if error:
        bad(error)
        return 1
    ok(f"updated to {status.tag or status.latest[:8]}")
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
    from . import disk, transfer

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
    from . import transfer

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
    from . import migration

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
    from . import migration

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
    from . import migration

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


def command_extras(args: argparse.Namespace) -> int:
    """`ponos extras list|add|remove`: the optional extras of the environment in use.

    Declared in `[install] extras`, so that the next update builds its environment
    with them: installed by hand, they would be gone with the version.
    """
    if config_module.in_container():
        bad(update_module.CONTAINER)
        return 1
    version = update_module.installed_version()
    if version is None:
        bad(f"{update_module.app_dir()} was not installed by install.sh: it has no environment")
        return 1
    offered = environment.available(version)
    declared = environment.declared() or []
    if args.action == "list":
        lost = environment.failures(version)
        there = set(environment.present(version, [version]))
        for extra in offered:
            line = f"{extra}: {'installed' if extra in there else 'not installed'}"
            line += ", declared" if extra in declared else ", not declared"
            (bad if extra in lost else ok)(f"{line}{' — ' + lost[extra] if extra in lost else ''}")
        return 0
    if not args.extra:
        bad(f"which extra? ({', '.join(offered)})")
        return 1
    if args.action == "add":
        problem = environment.add(version, args.extra)
        if problem:
            bad(problem)
            return 1
        ok(f"the `{args.extra}` extra is installed, and every update will keep it")
        return 0
    problem = environment.remove(version, args.extra)
    if problem:
        bad(problem)
        return 1
    ok(f"the `{args.extra}` extra is removed")
    return 0


def command_open(args: argparse.Namespace) -> int:
    """Handle a ponos:// link. The desktop calls this on a click."""
    try:
        return session.open_link(args.uri)
    except (ValueError, FileNotFoundError) as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 1


def _service_run(args: argparse.Namespace) -> int:
    """The web console in the foreground: the board, this CLI and a chat, in one page.

    What the console's unit and the image start, and what a checkout runs to
    work on the page.
    """
    from . import web

    # Before the configuration: what is signed out is the state's, not the file's.
    if getattr(args, "sign_out_everywhere", False):
        from .web import oauth, sessions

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
        print(web.token(configuration))
        return 0
    return web.serve(configuration, host=args.host or "", port=args.port or 0)


def command_mcp(args: argparse.Namespace) -> int:
    """The MCP server's keys: draw one for Claude Code, list them, take one back.

    Here and not in the console: a key is a way in, and the command bar of the
    console is a way in already — drawing a second from it would be a door
    opening another.
    """
    from .web import mcp, oauth

    # The address to paste, on this machine: the console's port, wherever it was moved.
    try:
        web_settings = config_module.load().web
        port, public = web_settings.port, web_settings.url
    except config_module.ConfigError:
        port, public = 8787, ""
    address = f"http://127.0.0.1:{port}/mcp"
    try:
        if args.action == "token":
            identifier, token = oauth.local(args.name or "Claude Code", write=not args.read_only)
            scope = oauth.READ if args.read_only else f"{oauth.READ} {oauth.WRITE}"
            ok(f"token for {args.name or 'Claude Code'} ({scope}) — client {identifier}")
            print(f"\n  {token}\n")
            print(
                "Shown once, and kept only as a digest — for a client that cannot sign in itself:"
            )
            print(
                f'  claude mcp add --transport http ponos {address} --header "Authorization: Bearer {token}"'
            )
            print(
                f"{DIM}Claude Code needs none: claude mcp add --transport http ponos {address}{RESET}"
            )
            print(f"{DIM}Take it back with: ponos mcp revoke {identifier}{RESET}")
            return 0
        if args.action == "revoke":
            taken = oauth.revoke(args.client)
            ok(f"{args.client}: {taken} key(s) taken back")
            return 0
        clients = oauth.clients()
        title("Connect")
        if public:
            print(
                f"  {public}/mcp  {DIM}— claude.ai, Claude Desktop: paste it as a custom connector{RESET}"
            )
        print(f"  {address}")
        print(
            f"  {DIM}claude mcp add --transport http ponos {address}  — then /mcp, Authenticate{RESET}"
        )
        title("Clients")
        if not clients:
            print("  none yet — connect claude.ai, or: ponos mcp token")
        for client in clients:
            scope = client["scope"] or f"{DIM}no live key{RESET}"
            print(
                f"  {client['id']:<26} {client['name']:<24} {scope}  {DIM}{client['created_at']}{RESET}"
            )
        title("Last writes")
        calls = mcp.calls(args.number)
        if not calls:
            print("  none yet")
        for call in calls:
            colour = GREEN if call["outcome"] == "ok" else YELLOW
            print(
                f"  {call['at']}  {call['tool']:<16} {colour}{call['outcome']}{RESET}  {DIM}{call['name']} ({call['client']}){RESET}"
            )
            print(f"      {DIM}{call['arguments']}{RESET}")
    except LookupError as error:
        bad(str(error))
        return 1
    except db.ERRORS as error:
        bad(f"the local database: {error}")
        return 1
    return 0


def _vault_value(kind: str) -> dict[str, str]:
    """What an entry is written with, read from stdin or asked without echo — never an argument.

    An argument is in `ps` for every user of the machine, and in the shell's
    history after. On stdin: the value; for a login, its user on the first
    line and its password on the second.
    """
    if not sys.stdin.isatty():
        given = sys.stdin.read()
        if kind == vault_store.LOGIN:
            user, _, password = given.partition("\n")
            return {"user": user.strip(), "password": password.strip()}
        return {"value": given}
    if kind == vault_store.LOGIN:
        return {"user": input("user: ").strip(), "password": getpass.getpass("password: ")}
    if kind == vault_store.NOTE:
        print("the note, then Ctrl-D:", file=sys.stderr)
        return {"value": sys.stdin.read()}
    return {"value": getpass.getpass("value (not shown): ")}


def command_hook(args: argparse.Namespace) -> int:
    """The hook Claude Code runs before each tool — see guards.py."""
    return guards.main(["--rules", args.rules])


def _vault_projects(projects: list[str]) -> str:
    """The projects an entry is granted to, as `ponos vault` says them."""
    return "every project" if vault_store.EVERY in projects else ", ".join(projects)


def command_computer(args: argparse.Namespace) -> int:
    """Computer use: write the user unit of `cua-driver serve`, and start it — see computer.py."""
    from . import computer

    if args.action == "orca":
        return _command_orca(args.setting)
    config = load_config()
    if args.action == "status":
        print(f"cua-driver: {computer.active()}")
        return 0
    failed = computer.install(config)
    if failed:
        bad(failed)
        return 1
    ok(f"{computer.SERVICE} enabled and started")
    return 0


def _command_orca(setting: str) -> int:
    """`ponos computer orca on|off|status`: the screen reader, as it really is — see orca.py."""
    from . import orca

    if setting in ("on", "off"):
        if failed := orca.choose(setting == "on"):
            bad(failed)
            return 1
    found = orca.details()
    if found["state"] == orca.UNAVAILABLE:
        print("orca: unavailable (needs GNOME, gsettings and orca)")
        return 0 if setting == "status" else 1
    print(
        f"orca: {found['state']} (service {found['service']}, start-up {found['startup']})"
        + (" — a session is driving the desktop" if orca.leased() else "")
    )
    return 0


def command_machine(args: argparse.Namespace) -> int:
    """The Machine page's second factor: a TOTP secret drawn, kept in the vault, shown once.

    Kept as PONOS_MACHINE_TOTP, one of Ponos's own secrets, which the console
    reads again as soon as the vault changes. Shown once, here, for an
    authenticator app: the page never shows it, and `--off` is how a lost
    phone is undone.
    """
    from . import machine

    name = config_module.SECRETS[("machine", "second_factor")]
    try:
        if getattr(args, "off", False):
            config_module.keep_secrets({name: None})
            print("  the Machine page opens without a second factor now")
            return 0
        secret = machine.new_secret()
        config_module.keep_secrets({name: secret})
    except (vault.VaultError, sqlite3.Error, OSError) as error:
        print(f"{RED}the vault cannot be written: {error}{RESET}", file=sys.stderr)
        return 1
    title("Second factor of the Machine page")
    print(f"  secret: {secret}")
    print(f"  {machine.uri(secret, args.label or getpass.getuser())}")
    print(
        f"  {DIM}add it to an authenticator app (the secret, or a QR code of the line above);"
        f" kept in the vault as {name}, it is shown only now{RESET}"
    )
    return 0


def command_vault(args: argparse.Namespace) -> int:
    """Ponos's own vault, from a terminal: list, set, remove, rotate — see vault_store.py.

    Never a value on the command line, and never one printed: `list` says what
    the page says, a name, its projects and the end of the value at most.
    """
    action = getattr(args, "action", None) or "list"
    who = f"cli:{getpass.getuser()}"
    try:
        if action == "list":
            entries = vault_store.listing()
            where = vault_store.whereabouts()
            title("Vault")
            print(f"  key: {where['where'] or 'none yet — drawn with the first entry'}")
            if not entries:
                print("  no entry yet — ponos vault set NAME --project PROJECT")
            for entry in entries:
                projects = _vault_projects(entry["projects"]) or f"{YELLOW}no project{RESET}"
                printed = f" {DIM}{entry['print']}{RESET}" if entry["print"] else ""
                used = entry["last_used"] or "never"
                print(
                    f"  {entry['name']:<24} {entry['kind']:<6} {projects}{printed}"
                    f"  {DIM}used: {used}{RESET}"
                )
                if entry["url"]:
                    print(f"  {'':<24} {DIM}{entry['url_variable']}: {entry['url']}{RESET}")
            return 0
        if action == "set":
            known = {entry["name"]: entry for entry in vault_store.listing()}
            # `umami login` is UMAMI_LOGIN, as the entry is written.
            args.name = vault_store.normalized(args.name) or args.name
            # `--all-projects` is `*`, as the vault keeps it: see vault_store.EVERY.
            if getattr(args, "all_projects", False):
                args.project = [vault_store.EVERY]
            if args.name in known:
                values = _vault_value(known[args.name]["kind"])
                vault_store.change(
                    args.name,
                    values=values,
                    projects=args.project or None,
                    description=args.description,
                    expires=args.expires,
                    by=who,
                    url=args.url,
                )
                ok(f"{args.name}: value replaced")
                return 0
            values = _vault_value(args.kind)
            made = vault_store.create(
                args.name,
                args.kind,
                values,
                args.project or [],
                description=args.description or "",
                expires=args.expires or "",
                by=who,
                url=args.url or "",
            )
            ok(f"{made['name']}: kept, for {_vault_projects(made['projects']) or 'no project yet'}")
            print(f"{DIM}  a session sees {', '.join(made['variables'])}{RESET}")
            return 0
        if action == "rm":
            if not args.yes:
                if not sys.stdin.isatty():
                    bad("removing an entry is for good: --yes to say so without a terminal")
                    return 1
                if input(f"remove {args.name} for good? [y/N] ").strip().lower() not in (
                    "y",
                    "yes",
                ):
                    return 1
            vault_store.revoke(args.name, by=who)
            ok(f"{args.name}: removed")
            return 0
        count, key = vault_store.rotate()
        ok(
            f"{count} entr{'y' if count == 1 else 'ies'} sealed again under a new key — the old one opens nothing"
        )
        if key.source == "env":
            warn(
                f"{vault_store.VAULT_KEY_ENV} gave the old key: set it to this one before Ponos starts again"
            )
            print(f"\n  {vault_store.encoded(key)}\n")
        else:
            print(f"{DIM}  kept in {key.where}{RESET}")
        return 0
    except vault_store.Refused as error:
        bad(f"{error.field}: {error}")
        return 1
    except LookupError as error:
        bad(str(error))
        return 1
    except (vault.VaultError, sqlite3.Error, OSError) as error:
        bad(f"the vault: {error}")
        return 1


def command_tailscale(args: argparse.Namespace) -> int:
    """The console inside the tailnet, the MCP endpoint through Funnel — see `tailscale.py`.

    `enable` is the decision to publish `/mcp`, which is why nothing else turns
    it on: not the installer, not an update, not `ponos service on`.
    """
    from . import tailscale

    try:
        port = config_module.load().web.port
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    try:
        if args.action == "watch":
            tailscale.watch(port, args.interval)
            return 0
        if args.action == "enable":
            if not shutil.which("systemctl"):
                print(
                    "systemd not available — `ponos tailscale watch` does the same in the foreground",
                    file=sys.stderr,
                )
                return 1
            update_module.write_units(config_module.load().runner.interval_seconds)
            subprocess.call(["systemctl", "--user", "daemon-reload"])
            code = subprocess.call(
                ["systemctl", "--user", "enable", "--now", "ponos-tailscale.service"]
            )
            if code == 0:
                ok("ponos-tailscale.service enabled — it waits for the tailnet, then publishes")
                print(f"{DIM}  journalctl --user -u ponos-tailscale -f{RESET}")
            return code
        if args.action == "disable":
            if shutil.which("systemctl"):
                subprocess.call(
                    ["systemctl", "--user", "disable", "--now", "ponos-tailscale.service"]
                )
            tailscale.withdraw()
            ok("both doors taken down")
            return 0
        if args.action == "apply":
            tailscale.apply(port)
        current = tailscale.node()
        title("Tailnet")
        if not current.connected:
            warn(f"tailscale is {current.state} — `tailscale up`, then again")
            return 1
        up = tailscale.in_place(port, current.name)
        (ok if up else warn)(
            f"{current.name}: "
            + ("both doors are up" if up else "not published — `ponos tailscale apply`")
        )
        print(
            f"  console   https://{current.name}:{tailscale.PRIVATE_PORT}  {DIM}— tailnet only{RESET}"
        )
        print(
            f'  connector https://{current.name}/mcp  {DIM}— public, behind the keys; set web.url = "https://{current.name}"{RESET}'
        )
    except tailscale.TailscaleError as error:
        bad(str(error))
        return 1
    return 0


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


# -- entry point -------------------------------------------------------------


def banner_lines() -> list[tuple[str, str]]:
    """What the frame holds: every line as (plain, coloured).

    The two are kept side by side because escape codes take no room on screen —
    a frame measured with them in it comes out crooked the moment colours are
    on, which is exactly when somebody is looking at it.
    """
    version = update_module.running()["version"]
    lines = [
        (
            f"{NAME} {version}",
            f"{BOLD}{NAME}{RESET} {GREEN}{version}{RESET}",
        ),
        (TAGLINE, f"{DIM}{TAGLINE}{RESET}"),
    ]
    # Read from the stamp a run already wrote, never by asking the remote: a
    # welcome screen is not the place to spend a network round trip.
    status = update_module.remembered()
    if status.stale:
        waiting = f"{status.latest[:8]} is waiting — ponos update"
        lines.append((waiting, f"{YELLOW}{waiting}{RESET}"))
    return lines


def banner() -> str:
    """The product and its version, framed."""
    lines = banner_lines()
    width = max(len(plain) for plain, _ in lines)
    drawn = [f"  {DIM}╭─{'─' * width}─╮{RESET}"]
    for plain, coloured in lines:
        drawn.append(f"  {DIM}│{RESET} {coloured}{' ' * (width - len(plain))} {DIM}│{RESET}")
    drawn.append(f"  {DIM}╰─{'─' * width}─╯{RESET}")
    return "\n".join(drawn)


def commands_of(parser: argparse.ArgumentParser) -> list[tuple[str, str]]:
    """Every verb and the one line that says what it does, in the order declared."""
    for action in parser._actions:
        if isinstance(action, argparse._SubParsersAction):
            return [(choice.dest, choice.help or "") for choice in action._choices_actions]
    return []


def welcome(parser: argparse.ArgumentParser) -> None:
    """What a bare `ponos` shows: the product, its version, its verbs.

    Not argparse's usage block. Somebody typing the name alone is looking at
    the thing for the first time, or checking what they installed — both are
    answered better by the version and a list of commands in plain columns.
    """
    print()
    print(banner())
    print()
    commands = commands_of(parser)
    width = max((len(name) for name, _ in commands), default=0)
    title("  Commands")
    for name, help_text in commands:
        print(f"    {name.ljust(width)}  {DIM}{help_text}{RESET}")
    print()
    print(f"  {DIM}ponos <command> --help says what a command takes.{RESET}")
    print(f"  {DIM}Start with:{RESET} ponos doctor")
    spoken = board_language()
    if spoken != voice.DEFAULT:
        print(
            f"  {DIM}The CLI speaks English; the console follows runner.language ({spoken}).{RESET}"
        )
    print()


def board_language() -> str:
    """The language the file asks the console and the reports for — English when it says none.

    The CLI itself stays in English, whatever the file says: it is read by
    whoever stands at the machine, and half of it is argparse's and git's.
    The welcome screen says so rather than leave somebody who set
    `language = "fr"` wondering whether the setting was read. A file that
    cannot be read is no reason to refuse a welcome: it is English then.
    """
    try:
        return voice.understood(config_module.load().runner.interface_language())
    except (config_module.ConfigError, OSError):
        return voice.DEFAULT


class VersionAction(argparse.Action):
    """`--version`: the number, and the commit when the number alone does not say it.

    Asked of git only when the flag is given — every other command builds the
    same parser, and has no use for a version read at each start.
    """

    def __init__(self, option_strings: list[str], dest: str = argparse.SUPPRESS, **_: Any) -> None:
        super().__init__(
            option_strings,
            dest,
            nargs=0,
            default=argparse.SUPPRESS,
            help="show program's version number and exit",
        )

    def __call__(self, parser: argparse.ArgumentParser, *_: Any) -> None:
        print(f"{PRODUCT} {update_module.running()['version']}")
        parser.exit()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog=PRODUCT,
        description=TAGLINE,
    )
    parser.add_argument("--version", action=VersionAction)
    subparsers = parser.add_subparsers(dest="command", help="the command to run")
    _add_ticket_commands(subparsers)
    _add_reading_commands(subparsers)
    _add_setup_commands(subparsers)
    _add_console_commands(subparsers)
    _add_upkeep_commands(subparsers)
    return parser


def _add_ticket_commands(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """`run`, `list` and what reads or tidies the board: the tickets themselves."""
    run = subparsers.add_parser(
        "run", help="start now what can start (the daemon is asked, or this runs alone)"
    )
    run.add_argument("--ticket", help="URL or ID of one ticket, whatever its status")
    run.add_argument(
        "--force",
        action="store_true",
        help="with --ticket: take a place past the limit when none is free, once",
    )
    run.add_argument("--limit", type=int, help="maximum number of tickets for this run")
    run.add_argument("--dry-run", action="store_true", help="show without changing anything")
    run.set_defaults(function=command_run)

    serving = subparsers.add_parser(
        "daemon", help="hold the places and fill each one as it frees (what ponos.service runs)"
    )
    serving.add_argument("--dry-run", action="store_true", help="show without changing anything")
    serving.set_defaults(function=command_daemon)

    listing = subparsers.add_parser("list", help="list the ready tickets")
    listing.set_defaults(function=command_list)

    scheduling = subparsers.add_parser("schedules", help="what comes back on its own, and when")
    scheduling.add_argument("--run", metavar="NAME", help="make its ticket now, without waiting")
    scheduling.add_argument(
        "--force", action="store_true", help="with --run: even if the last one is still open"
    )
    scheduling.set_defaults(function=command_schedules)

    typing = subparsers.add_parser("subtypes", help="the sub-types of the code tickets")
    typing.add_argument(
        "--backfill", action="store_true", help="fill the empty ones from the title's prefix"
    )
    typing.add_argument("--dry-run", action="store_true", help="with --backfill: write nothing")
    typing.add_argument(
        "--all",
        action="store_true",
        help="with --backfill: done and cancelled tickets too — their closing date in the "
        "statistics becomes today",
    )
    typing.set_defaults(function=command_subtypes)

    diagnosing = subparsers.add_parser(
        "diagnose", help="a diagnostic ticket: find why something does not work, then the fixes"
    )
    diagnosing.add_argument("symptom", nargs="+", help="what does not work, as you would say it")
    diagnosing.add_argument("--project", help="the project it is about, by name or id")
    diagnosing.add_argument(
        "--draft", action="store_true", help="leave it in the drafts rather than ready"
    )
    diagnosing.set_defaults(function=command_diagnose)

    projects = subparsers.add_parser("projects", help="check the project → repository mapping")
    projects.set_defaults(function=command_projects)


def _add_reading_commands(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """What says how things went: status, history, logs, diagnostics."""
    status = subparsers.add_parser(
        "status", help="daemon, console, places and queue, recent tickets"
    )
    status.set_defaults(function=command_status)

    history = subparsers.add_parser("history", help="tickets already handled")
    history.add_argument(
        "-n", "--number", type=int, default=20, help="how many tickets to show (default: 20)"
    )
    history.add_argument(
        "--csv",
        action="store_true",
        help="every session of a period as CSV, to re-bill a project (see --project, --month)",
    )
    history.add_argument("--project", help="with --csv: only this project's sessions")
    history.add_argument("--month", help="with --csv: a month, 2026-10")
    history.add_argument("--since", help="with --csv: first day, 2026-10-01 (default: 30 days ago)")
    history.add_argument("--to", help="with --csv: last day (default: today)")
    history.set_defaults(function=command_history)

    showing = subparsers.add_parser(
        "show", help="a ticket's mission, result and journal (--result: the result alone)"
    )
    showing.add_argument("ticket", help="the ticket's ID, in any form")
    showing.add_argument("--result", action="store_true", help="print the result alone, as it is")
    showing.set_defaults(function=command_show)

    moving = subparsers.add_parser(
        "move",
        help="move a ticket to another status, as the console does (for an « On » prompt); "
        "to stop a session in progress, see ponos stop",
    )
    moving.add_argument("ticket", help="the ticket's ID, in any form")
    moving.add_argument("status", help="draft, ready, paused, cancelled, review, done…")
    moving.add_argument(
        "--from",
        dest="source",
        metavar="STATUS",
        help="refuse unless the ticket is still in this status",
    )
    moving.add_argument(
        "--at",
        metavar="WHEN",
        default="",
        help='hold it back until then: "2026-11-21 09:00", "demain 9h", "+2d"',
    )
    moving.set_defaults(function=command_move)

    fixing = subparsers.add_parser(
        "fix",
        help="rebase, resolve and fix a ticket blocked on its merge: red job, conflict, base moved",
        description="The console's « Rebase, resolve and fix »: a session takes the pull "
        "request's branch up again, rebases it, resolves its conflicts and fixes its red jobs, "
        "then the ticket goes the usual way, validation then merge. Twice at most per ticket.",
    )
    fixing.add_argument("ticket", help="the ticket's ID, in any form")
    fixing.add_argument(
        "--choice",
        default="",
        metavar="TEXT",
        help='for a conflict that needs a choice: what to keep, "keep main\'s version"',
    )
    fixing.set_defaults(function=command_fix)

    stopping_one = subparsers.add_parser(
        "stop",
        help="pause (or --abandon) a session in progress, one ticket or --all; none: list them",
        description="Stop a session the way the console's buttons do: the session ends, the "
        "worktree is saved on its branch (or removed with --abandon), the ticket says so. "
        "Without a ticket nor --all, lists what is in progress and stops nothing.",
    )
    stopping_one.add_argument("ticket", nargs="?", help="the ticket's ID, in any form")
    stopping_one.add_argument(
        "--abandon", action="store_true", help="abandon the ticket and remove its worktree"
    )
    stopping_one.add_argument("--all", action="store_true", help="pause every session in progress")
    stopping_one.add_argument("--yes", action="store_true", help="do not ask to confirm")
    stopping_one.set_defaults(function=command_stop)

    pausing = subparsers.add_parser(
        "pause",
        help="pause Ponos as a whole: nothing new starts, nothing is merged or published",
        description="Pause Ponos as the console's Pause button does: the sessions in flight "
        "finish (or, with --now, are paused too, their work saved), nothing new starts, nothing "
        "is merged or published; recurring tickets are still born and wait. The console and "
        "the chat stay up. `ponos resume` starts again.",
    )
    pausing.add_argument(
        "--now", action="store_true", help="pause the sessions in flight too, their work saved"
    )
    pausing.add_argument(
        "--until",
        nargs="+",
        metavar="WHEN",
        help='resume on its own then: "+1h", "demain 9h", "2026-12-01 09:00" — none: by hand',
    )
    pausing.add_argument("--yes", action="store_true", help="do not ask to confirm --now")
    pausing.set_defaults(function=command_pause)

    resuming = subparsers.add_parser(
        "resume",
        help="resume Ponos after `ponos pause`; with a ticket, put that paused ticket back in Ready",
    )
    resuming.add_argument(
        "ticket", nargs="?", help="a paused ticket's ID, in any form — none: Ponos itself"
    )
    resuming.set_defaults(function=command_resume)

    scheduling_one = subparsers.add_parser(
        "schedule",
        help="hold a ticket back until a moment (`now` removes the date)",
    )
    scheduling_one.add_argument("ticket", help="the ticket's ID, in any form")
    scheduling_one.add_argument(
        "when",
        nargs="+",
        help='"2026-11-21 09:00", "demain 9h", "lundi 9h", "+2h", "+2d", or now',
    )
    scheduling_one.set_defaults(function=command_schedule)

    commenting = subparsers.add_parser(
        "comment", help="comment on a ticket, as a reply from the console does"
    )
    commenting.add_argument("ticket", help="the ticket's ID, in any form")
    commenting.add_argument("text", nargs="+", help="what to say")
    commenting.set_defaults(function=command_comment)

    prompting = subparsers.add_parser(
        "on", help="write a ticket's « On » prompt, run at each change of its status (empty clears)"
    )
    prompting.add_argument("ticket", help="the ticket's ID, in any form")
    prompting.add_argument("prompt", nargs="*", help="what to run at each change; none clears it")
    prompting.set_defaults(function=command_on)

    editing = subparsers.add_parser(
        "edit",
        help="change fields of a ticket, as the console does (an empty value clears the field)",
    )
    editing.add_argument("ticket", help="the ticket's ID, in any form")
    editing.add_argument("--title", help="the title")
    editing.add_argument("--body", help="the mission, replaced whole (`-` reads it from stdin)")
    editing.add_argument("--on", help="the « On » prompt")
    editing.add_argument("--priority", help="a score from 0 to 100")
    editing.add_argument("--model", help="the model of the next session")
    editing.add_argument("--validation", help="inherit, forced or free")
    editing.add_argument("--project", help="a project's name or id")
    editing.add_argument("--type", dest="kind", help="code, writing, external, publication…")
    editing.add_argument("--subtype", help="a code ticket's sub-type")
    editing.add_argument(
        "--at", dest="scheduled", help='hold it back until then: "demain 9h", "+2d"'
    )
    editing.add_argument(
        "--after",
        help="the tickets it waits for, all of them, separated by commas: PON-36,PON-35 "
        "(empty: none) — a ready ticket waits until they are done or validated",
    )
    editing.set_defaults(function=command_edit)

    logs = subparsers.add_parser("logs", help="show a session's log (-f to follow)")
    logs.add_argument("ticket", nargs="?", help="the ticket's ID, in any form")
    logs.add_argument(
        "-f", "--follow", action="store_true", help="keep printing what is written, until Ctrl-C"
    )
    logs.add_argument("--raw", action="store_true", help="the raw JSON stream")
    logs.add_argument(
        "--runs", action="store_true", help="list the ticket's runs from the local journal"
    )
    logs.add_argument(
        "--service",
        action="store_true",
        help="the runner's and the console's own log, ponos.log, instead of a session",
    )
    logs.set_defaults(function=command_logs)

    doctor = subparsers.add_parser("doctor", help="full diagnostics")
    doctor.add_argument(
        "--tighten",
        action="store_true",
        help="only close the state directory to other accounts: modes change, nothing is removed",
    )
    doctor.set_defaults(function=command_doctor)


def _add_setup_commands(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """Setting the installation up, and keeping it current."""

    configure = subparsers.add_parser(
        "config", help="convert a configuration from an older version, or open it"
    )
    configure.add_argument(
        "--convert", action="store_true", help="convert the file if it needs it, never open it"
    )
    configure.set_defaults(function=command_config)

    extras = subparsers.add_parser(
        "extras", help="the optional extras of the environment (voice, browser): list, add, remove"
    )
    extras.add_argument("action", choices=("list", "add", "remove"), help="what to do")
    extras.add_argument("extra", nargs="?", default="", help="voice, browser…")
    extras.set_defaults(function=command_extras)

    listing = subparsers.add_parser(
        "chats", help="the latest conversations of the console: id, date, title, project"
    )
    listing.add_argument(
        "-n", "--number", type=int, default=20, help="how many conversations (default: 20)"
    )
    listing.add_argument("--search", help="only those whose title or content mention this")
    listing.set_defaults(function=command_chats)

    reading = subparsers.add_parser(
        "chat", help="a conversation of the console as text (--tools: with the tool calls)"
    )
    reading.add_argument("conversation", help="its id, as `ponos chats` or the console shows it")
    reading.add_argument(
        "--tools", action="store_true", help="also the tool calls and what they answered"
    )
    reading.set_defaults(function=command_chat)

    exporting = subparsers.add_parser(
        "export", help="write this Ponos to one archive — never the vault, never a secret"
    )
    exporting.add_argument(
        "--tickets",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="with the tickets, their comments and history (the default), or without",
    )
    exporting.add_argument(
        "--conversations", action="store_true", help="also the conversations with the assistant"
    )
    exporting.add_argument(
        "--skip",
        action="append",
        choices=(
            "settings",
            "projects",
            "context",
            "memories",
            "goals",
            "schedules",
            "ideas",
            "skills",
        ),
        help="leave a category out; may be given more than once",
    )
    exporting.add_argument("-o", "--output", default="", help="the file, or the folder, to write")
    exporting.set_defaults(function=command_export)

    importing = subparsers.add_parser(
        "import", help="read an archive of ponos export into this Ponos, merged by default"
    )
    importing.add_argument("archive", help="the .zip ponos export wrote")
    importing.add_argument(
        "--dry-run", action="store_true", help="say what would be imported, write nothing"
    )
    importing.add_argument(
        "--replace",
        action="store_true",
        help="empty the chosen categories first (ponos.db is copied beside itself before)",
    )
    importing.add_argument("--yes", action="store_true", help="confirm --replace without asking")
    importing.add_argument(
        "--only",
        action="append",
        choices=(
            "settings",
            "projects",
            "context",
            "memories",
            "goals",
            "schedules",
            "ideas",
            "skills",
            "tickets",
            "conversations",
        ),
        help="import this category only; may be given more than once",
    )
    importing.set_defaults(function=command_import)

    migrating = subparsers.add_parser(
        "migrate", help="this Ponos moved whole to another machine — its vault included — and back"
    )
    moves = migrating.add_subparsers(dest="action", help="what to do (default: check)")
    moves.add_parser(
        "check", help="what stands in the way, the worktrees, the recurrences to look at again"
    )
    packing = moves.add_parser(
        "export", help="write this Ponos, secrets included, to one .tar.gz — sessions stopped"
    )
    packing.add_argument("-o", "--output", default="", help="the file, or the folder, to write")
    unpacking = moves.add_parser(
        "import", help="replace this Ponos with an archive of migrate export; left paused"
    )
    unpacking.add_argument("archive", help="the .tar.gz ponos migrate export wrote")
    unpacking.add_argument(
        "--dry-run", action="store_true", help="say what the import would do, write nothing"
    )
    unpacking.add_argument("--yes", action="store_true", help="confirm without asking")
    migrating.set_defaults(function=command_migrate, action="check")

    updating = subparsers.add_parser("update", help="move the installation to the newest version")
    updating.add_argument(
        "--check", action="store_true", help="say what is available, change nothing"
    )
    updating.add_argument(
        "--environment",
        action="store_true",
        help="make the environment of the version in use again, and nothing else",
    )
    updating.set_defaults(function=command_update)

    opener = subparsers.add_parser("open", help="open a ponos:// session link")
    opener.add_argument("uri", help="ponos://session/<id>?cwd=<path>")
    opener.set_defaults(function=command_open)


def _add_console_commands(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """The service and its console, its MCP server, its tailnet, and the messages sent to your phone."""
    service = subparsers.add_parser(
        "service", help="the daemon and the console: on, off, status, or run in the foreground"
    )
    states = service.add_subparsers(dest="action", help="what to do (default: status)")
    states.add_parser("on", help="write the units, (re)start the daemon and the console")
    states.add_parser("off", help="stop the daemon, the console and the Tailscale doors")
    states.add_parser("status", help="the state of the systemd units")
    serving = states.add_parser(
        "run", help="the web console in this terminal: board, command line and chat"
    )
    serving.add_argument("--host", help="what to bind (default: web.host, 127.0.0.1)")
    serving.add_argument("--port", type=int, help="what port to listen on (default: web.port)")
    serving.add_argument(
        "--print-token", action="store_true", help="print the console's token and exit"
    )
    serving.add_argument(
        "--sign-out-everywhere",
        action="store_true",
        help="end every browser's and every OAuth connector's sign-in to the console, and exit",
    )
    service.set_defaults(function=command_service, action="status")

    serving_mcp = subparsers.add_parser(
        "mcp", help="the MCP server's keys: draw, list, revoke (default: list)"
    )
    actions = serving_mcp.add_subparsers(dest="action", help="what to do (default: list)")
    drawing = actions.add_parser("token", help="draw a token for Claude Code")
    drawing.add_argument("--name", help="who it is for, as the journal will say it")
    drawing.add_argument("--read-only", action="store_true", help="read, never write")
    revoking = actions.add_parser("revoke", help="take back every key of one client")
    revoking.add_argument("client", help="the client's id, as `ponos mcp list` shows it")
    listing_keys = actions.add_parser(
        "list", help="the clients, and the last writes they asked for"
    )
    listing_keys.add_argument(
        "-n", "--number", type=int, default=20, help="how many writes to show (default: 20)"
    )
    serving_mcp.set_defaults(function=command_mcp, action="list", number=20)

    hooking = subparsers.add_parser(
        "hook", help="what Claude Code runs before each tool: `hook pre-tool-use --rules FILE`"
    )
    hooking.add_argument("event", choices=["pre-tool-use"], help="the hook's event")
    hooking.add_argument("--rules", required=True, help="the session's rules file (guards.py)")
    hooking.set_defaults(function=command_hook)

    keeping = subparsers.add_parser(
        "vault", help="Ponos's own vault: the keys sessions are given (default: list)"
    )
    kept = keeping.add_subparsers(dest="action", help="what to do (default: list)")
    kept.add_parser("list", help="the entries, without their values")
    setting = kept.add_parser(
        "set", help="keep a value, read from stdin or asked without echo — never an argument"
    )
    setting.add_argument("name", help="the variable a session sees, NPM_TOKEN")
    setting.add_argument(
        "--project",
        action="append",
        help="a project whose sessions are given it (again for another one)",
    )
    setting.add_argument(
        "--all-projects",
        action="store_true",
        help="given to the sessions of every project, those added later too",
    )
    setting.add_argument(
        "--kind",
        choices=vault_store.KINDS,
        default=vault_store.TOKEN,
        help="token (default), login (<NAME>_USER and <NAME>_PASSWORD) or note",
    )
    setting.add_argument("--description", help="what it is for")
    setting.add_argument("--expires", help="when it expires, YYYY-MM-DD")
    setting.add_argument(
        "--url",
        help="its site (https://…): where a login signs in, where a key is managed — "
        "given to sessions as <NAME>_URL",
    )
    removing = kept.add_parser("rm", help="remove an entry, for good")
    removing.add_argument("name", help="the entry's name")
    removing.add_argument("--yes", action="store_true", help="without asking")
    kept.add_parser("rotate", help="seal every entry again under a new key")
    keeping.set_defaults(function=command_vault, action="list")

    computer = subparsers.add_parser(
        "machine", help="the console's Machine page: `machine totp` draws its second factor"
    )
    doing = computer.add_subparsers(dest="action", help="what to do")
    drawing_code = doing.add_parser(
        "totp", help="draw a TOTP secret, asked before the desktop or the shell opens"
    )
    drawing_code.add_argument("--label", help="the name the authenticator app shows")
    drawing_code.add_argument("--off", action="store_true", help="remove it: no second factor")
    computer.set_defaults(function=command_machine, action="totp")

    using = subparsers.add_parser(
        "computer", help="computer use: the user service of Cua Driver (`install`, `status`)"
    )
    using.add_argument(
        "action",
        choices=("install", "status", "orca"),
        nargs="?",
        default="status",
        help="`install` writes and starts the user service of Cua Driver; `status` says if it "
        "runs; `orca on|off|status` turns the GNOME screen reader on or off, and says if it is on",
    )
    using.add_argument(
        "setting",
        choices=("on", "off", "status"),
        nargs="?",
        default="status",
        help="with `orca`: what to do",
    )
    using.set_defaults(function=command_computer)

    tailnet = subparsers.add_parser(
        "tailscale", help="the console on your tailnet, the MCP connector through Funnel"
    )
    tailnet.add_argument(
        "action",
        nargs="?",
        default="status",
        choices=("status", "apply", "enable", "disable", "watch"),
        help="status (default), apply once, enable the unit, disable and withdraw, or watch",
    )
    tailnet.add_argument(
        "--interval", type=int, default=30, help="seconds between two looks (watch)"
    )
    tailnet.set_defaults(function=command_tailscale)

    notifying = subparsers.add_parser(
        "notify", help="send yourself a test message, or pair a Telegram chat"
    )
    notifying.add_argument("message", nargs="?", help="what to send (default: a test line)")
    notifying.add_argument(
        "--pair", action="store_true", help="find the Telegram chat id and save it"
    )
    notifying.add_argument(
        "--digest", action="store_true", help="send the digest of the period under way now"
    )
    notifying.set_defaults(function=command_notify)


def _add_upkeep_commands(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    """What is left behind."""
    clean = subparsers.add_parser("clean", help="remove worktrees left by failures")
    clean.add_argument(
        "--force",
        action="store_true",
        help="remove the worktrees and scratch directories listed — uncommitted changes go "
        "with them — their branches and the logs older than --days, and stop the containers "
        "and processes they left running; keeps a branch pushed with an open pull request, or "
        "whose worktree held commits absent from the base or uncommitted changes",
    )
    clean.add_argument("--days", type=int, default=14, help="also drop logs older than this")
    clean.set_defaults(function=command_clean)


def subcommands() -> tuple[str, ...]:
    """The verbs this parser offers — which is what the console is allowed to run.

    Read from the parser rather than written down a second time: a command added
    above is a command the web console offers, without anybody having to
    remember to say so twice.
    """
    parser = build_parser()
    for action in parser._actions:
        if isinstance(action, argparse._SubParsersAction):
            return tuple(sorted(action.choices))
    return ()


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if not getattr(args, "function", None):
        welcome(parser)
        return 0
    # Whatever the command, what it logs is kept in ponos.log — see log.py.
    log.setup()
    try:
        code: int = args.function(args)
        return code
    except KeyboardInterrupt:
        return 130
    except db.DatabaseError as error:
        # A local database this code cannot open — most often one written by a
        # newer Ponos — is said in a line, with what to do, not in a trace.
        print(f"error: {error}", file=sys.stderr)
        return 1


def secrets_out_of_config(say: Callable[[str], None] | None = None) -> None:
    """Move the secrets `config.toml` and `secrets.env` still hold into Ponos's vault, and say so.

    Said on stderr, once — the launch that moves them is the only one that has
    something to say. A move that cannot be made, a read-only file in an image
    or a vault whose key is gone, is said at every launch instead, with the
    names to set: the runner reads neither file for a secret, and would
    otherwise only report a missing token.

    The console's password, in the vault, is kept as its digest
    (`config.hash_password`): the same launch, for the same reason.
    """
    say = say or (lambda line: print(line, file=sys.stderr))
    path = config_module.config_path()
    legacy = config_module.legacy_secrets_path(path)
    try:
        moved = config_module.move_secrets(path)
    except (OSError, vault.VaultError, sqlite3.Error) as error:
        moved = []
        say(f"ponos: could not move the secrets into Ponos's vault: {error}")
    if moved:
        say(
            f"ponos: moved {', '.join(moved)} into Ponos's vault — neither {path.name} "
            f"nor {legacy.name} holds a secret any more"
        )
    try:
        if config_module.hash_password():
            say(
                "ponos: the console's password in Ponos's vault is kept as a scrypt digest "
                "now — the same password signs in"
            )
    except (vault.VaultError, sqlite3.Error, OSError) as error:
        say(f"ponos: could not replace the console's password by its digest: {error}")
    left = config_module.exposed(config_module.read_raw(path))
    if left:
        names = ", ".join(
            f"{table}.{key} → {config_module.SECRETS[(table, key)]}" for table, key in left
        )
        say(
            f"ponos: {path} still holds secrets, and they are ignored — set them in the "
            f"console (Settings) or in the environment instead: {names}"
        )
    if legacy.exists():
        say(f"ponos: {legacy} still holds secrets in clear, and they are ignored")


if __name__ == "__main__":
    # Here rather than in `main`, which the tests call: only a real launch
    # moves an installation's secrets — and only a real launch from a checkout
    # is kept off the real state.
    try:
        config_module.refuse_real_state()
    except config_module.RealStateRefused as error:
        print(f"ponos: {error}", file=sys.stderr)
        raise SystemExit(2) from None
    config_module.private_state()
    secrets_out_of_config()
    raise SystemExit(main())
