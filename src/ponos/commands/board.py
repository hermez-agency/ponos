"""What reads the board: `list`, `subtypes`, `schedules`, `diagnose`, `projects`."""

from __future__ import annotations

import argparse
import sys
from datetime import datetime

from .. import health, ids, priority, projectless, state, store, subtypes, ticket_page
from .. import schedules as schedules_module
from ..runner import Runner
from ..ticket import Ticket
from .terminal import (
    DIM,
    GREEN,
    RED,
    RESET,
    YELLOW,
    _public,
    _tag,
    bad,
    load_config,
    ok,
    title,
    warn,
)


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
        if schedule.workflow:
            state_of = "still open" if runner._busy(schedule) else "none open"  # noqa: SLF001
            print(f"     {DIM}launches a workflow — execution: {state_of}{RESET}")
        elif schedule.last_ticket:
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
        what = "execution" if schedule.workflow else "ticket"
        warn(f"{schedule.name} — its last {what} is still open")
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
    if schedule.workflow:
        ok(f"{entry['ticket']} — workflow launched")
    else:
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
