"""`recurrence.py`: the tickets that come back on their own."""

from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, cast
from unittest import mock

from support import (
    _recurring,
    _schedule_page,
    _ScheduleClient,
    case,
)

from ponos import projects, schedules, state, store, workflows, workspace
from ponos import ticket as ticket_module
from ponos.runner import Runner

# -- what comes back on its own ----------------------------------------------


def _after(text: str) -> datetime:
    """A naive local moment to compute the next occurrence from."""
    return datetime.fromisoformat(text)


@case
def each_cadence_lands_on_the_first_moment_after_now() -> None:
    """The four cadences, read against a Wednesday afternoon."""
    now = _after("2026-09-09T14:20:00")  # a Wednesday

    hourly = schedules.next_occurrence("Hourly", "09:35", after=now)
    assert hourly == _after("2026-09-09T14:35:00")
    # An empty hour means the top of the hour, not nine in the morning.
    assert schedules.next_occurrence("Hourly", "", after=now) == _after("2026-09-09T15:00:00")

    daily = schedules.next_occurrence("Daily", "09:00", after=now)
    assert daily == _after("2026-09-10T09:00:00"), "the hour is behind us: tomorrow"
    assert schedules.next_occurrence("Daily", "18:30", after=now) == _after("2026-09-09T18:30:00")

    weekly = schedules.next_occurrence("Weekly", "09:00", "Monday", after=now)
    assert weekly == _after("2026-09-14T09:00:00")
    # No day named: the weekday the schedule is read on, a week from now since
    # this Wednesday's nine o'clock has already gone.
    assert schedules.next_occurrence("Weekly", "09:00", after=now) == _after("2026-09-16T09:00:00")

    monthly = schedules.next_occurrence("Monthly", "08:00", "1", after=now)
    assert monthly == _after("2026-10-01T08:00:00")


@case
def a_monthly_schedule_on_the_31st_lands_on_the_last_day_february_has() -> None:
    """Seven months have a 31st. A schedule set on it does not skip the others."""
    from_january = schedules.next_occurrence(
        "Monthly", "07:00", "31", after=_after("2026-01-31T09:00:00")
    )
    assert from_january == _after("2026-02-28T07:00:00")
    leap = schedules.next_occurrence("Monthly", "07:00", "31", after=_after("2028-01-31T09:00:00"))
    assert leap == _after("2028-02-29T07:00:00")


@case
def an_occurrence_is_always_strictly_after_the_moment_it_is_computed_from() -> None:
    """Landing *on* `after` would have a pass fire the same occurrence twice."""
    exactly = _after("2026-09-09T09:00:00")
    assert schedules.next_occurrence("Daily", "09:00", after=exactly) == _after(
        "2026-09-10T09:00:00"
    )
    assert schedules.next_occurrence("Hourly", "00", after=exactly) == _after("2026-09-09T10:00:00")


@case
def a_schedule_nobody_can_read_is_none_rather_than_an_exception() -> None:
    now = _after("2026-09-09T14:20:00")
    assert schedules.next_occurrence("Fortnightly", "09:00", after=now) is None
    assert schedules.next_occurrence("", "09:00", after=now) is None
    assert schedules.next_occurrence("Daily", "bientôt", after=now) is None
    assert schedules.next_occurrence("Daily", "31:00", after=now) is None
    assert schedules.next_occurrence("Weekly", "09:00", "Lunedì", after=now) is None
    assert schedules.next_occurrence("Monthly", "09:00", "quarante", after=now) is None
    # And an aware moment comes back aware, in this machine's timezone: the same
    # reading `scheduled_for` gives a date written on a ticket.
    aware = schedules.next_occurrence("Daily", "09:00", after=now.astimezone())
    assert aware is not None and aware.tzinfo is not None


def _ticket_page(page_id: str, status: str) -> store.Page:
    return store.Page(
        id=page_id,
        url="",
        title=page_id,
        properties={"statut": {"type": "status", "status": {"name": status}}},
    )


def _schedules(runner: Runner) -> _ScheduleClient:
    """The fake `_recurring` gave the runner, to read what was written on it."""
    return cast(_ScheduleClient, runner.client)


def _written(runner: Runner, name: str) -> object:
    """The last value written into one column of the schedule, or None."""
    for _, values in reversed(_schedules(runner).written):
        if name in values:
            return values[name]
    return None


@case
def a_machine_that_was_off_for_three_days_produces_one_ticket_and_not_twelve() -> None:
    """Anacron, not cron: waking up must not set off an avalanche of sessions."""
    stale = (datetime.now().astimezone() - timedelta(days=3)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)])
    born = runner.recur()

    assert len(born) == 1 and born[0]["status"] == "scheduled"
    assert born[0]["from"] == "Revue des dépendances"
    assert len(_schedules(runner).created) == 1, "one ticket, not one per day missed"
    title_, values = _schedules(runner).created[0]
    assert title_.startswith("Revue des dépendances — ")
    assert values["statut"] == "ready"
    assert values["Project"] == "p-northwind" and values["Priorité"] == 40

    # The next moment is computed from now, never by stacking up what was lost.
    ahead = schedules.scheduled_for(_written(runner, "Next"))
    assert ahead is not None and ahead > datetime.now().astimezone()
    # A daily schedule is a wall-clock hour: across a change of clocks, tomorrow's
    # 09:00 is 23 or 25 hours away, so the day is measured on the wall, not in UTC.
    now = datetime.now().astimezone()
    assert ahead.astimezone().replace(tzinfo=None) - now.replace(tzinfo=None) < timedelta(days=1), (
        "the next one, not the fourth"
    )


@case
def a_schedule_never_gives_its_ticket_fable() -> None:
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring([_schedule_page("s-9", next=stale, type="Code", model="fable")])
    assert len(runner.recur()) == 1
    _, values = _schedules(runner).created[0]
    assert values["Model"] == "opus"


@case
def a_schedule_gives_its_ticket_its_effort_and_never_the_maximum() -> None:
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    for written, born in (("high", "high"), ("max", "xhigh"), ("", None), ("huge", None)):
        runner = _recurring([_schedule_page(f"s-{written}", next=stale, effort=written)])
        assert len(runner.recur()) == 1
        _, values = _schedules(runner).created[0]
        assert values.get("Effort") == born, (written, values)


@case
def a_code_schedule_makes_a_code_ticket_that_nobody_classifies() -> None:
    """A long, well-written brief read as « Rédaction » by the classifier sent
    four Whisper Desk tickets to done with their pull requests lost: the
    schedule says what its tickets are, and the ticket is born with it."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring(
        [_schedule_page("s-1", next=stale, type="Code", subtype="Feature", model="opus")]
    )
    assert len(runner.recur()) == 1
    _, values = _schedules(runner).created[0]
    assert values["Type"] == "Code" and values["Sous-type"] == "Feature"
    assert values["Model"] == "opus" and values["Priorité"] == 40

    # Born typed, it is never handed to the classifier.
    born = store.Page(
        id="t-1",
        url="",
        title="Revue — 2026-10-16",
        properties={
            "Type": {"type": "select", "select": {"name": values["Type"]}},
            "Sous-type": {"type": "select", "select": {"name": values["Sous-type"]}},
        },
    )
    runner.client.schema = lambda database_id: {  # type: ignore[method-assign]  # a double: a typed board
        "statut": "status",
        "Type": "select",
        "Sous-type": "select",
    }

    def classified(*_: Any) -> Any:
        raise AssertionError("a typed ticket is not classified")

    runner._classify = classified  # type: ignore[method-assign, assignment]  # a double: never to be called
    runner._ask_subtype = classified  # type: ignore[method-assign, assignment]  # the same
    assert runner._kind(ticket_module.Ticket(born), "", projects.Project(name="", path=None)) == (
        "code",
        "",
    )
    assert runner._subtype(ticket_module.Ticket(born), "") == ("feature", "")


@case
def a_schedule_without_a_type_leaves_its_ticket_to_be_classified(state_home: Path) -> None:
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)])
    runner.recur()
    _, values = _schedules(runner).created[0]
    assert "Type" not in values and "Sous-type" not in values


@case
def a_schedules_database_without_a_type_column_makes_its_repository_tickets_code(
    state_home: Path,
) -> None:
    """“Whisper Desk — rattraper Wispr Flow” was born « Rédaction » twice: its
    schedules database had no Type to say Code, and the classifier read its brief.
    Until the column is there, a project with a repository is enough to say it."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    project = store.Page(
        id="p-northwind",
        url="",
        title="Northwind",
        properties={
            "Repository": {
                "type": "url",
                "url": "https://github.com/hermez-agency/northwind",
            }
        },
    )
    runner = _recurring([_schedule_page("s-1", next=stale)], tickets={"p-northwind": project})
    runner.recur()
    _, values = _schedules(runner).created[0]
    assert values["Type"] == "Code", values
    assert "Sous-type" not in values, "the sub-type is still the ticket's own to find"

    # A project without one is a document: left to the classifier, as before.
    paper = store.Page(id="p-northwind", url="", title="Northwind", properties={})
    later = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=later)], tickets={"p-northwind": paper})
    runner.recur()
    assert "Type" not in _schedules(runner).created[0][1]

    # And a database that has the column says what it says, even nothing.
    runner = _recurring(
        [
            _schedule_page(
                "s-1", next=(datetime.now().astimezone() - timedelta(hours=5)).isoformat()
            )
        ],
        tickets={"p-northwind": project},
        columns={"Type": "select", "Sous-type": "select"},
    )
    runner.recur()
    assert "Type" not in _schedules(runner).created[0][1], "an empty Type is a choice: guessed"


@case
def launching_a_schedule_by_hand_makes_the_ticket_and_leaves_its_next_moment_alone() -> None:
    """Even paused: that is how one is tried. `Last` moves, `Next` does not."""
    later = (datetime.now().astimezone() + timedelta(days=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=later, active=False)])
    recorded: list[dict[str, Any]] = []
    original = state.record
    state.record = recorded.append  # type: ignore[assignment]  # a double: what was recorded is kept
    try:
        entry = runner.launch("s-1")
    finally:
        state.record = original

    assert len(_schedules(runner).created) == 1 and entry["id"] == "t1"
    assert _schedules(runner).created[0][1]["statut"] == "ready"
    assert _written(runner, "Last") is not None
    assert _written(runner, "Next") is None, "the planned occurrence is untouched"
    assert _written(runner, "Active") is None, "a paused schedule stays paused"
    assert recorded and recorded[0]["status"] == "scheduled"


@case
def a_launch_that_fails_is_raised_and_leaves_last_alone() -> None:
    runner = _recurring([_schedule_page("s-1")], refuses="400 body failed validation")
    try:
        runner.launch("s-1")
    except store.StoreError:
        pass
    else:
        raise AssertionError("the failure has to reach whoever asked")
    assert _written(runner, "Last") is None


@case
def the_body_of_the_schedule_is_copied_into_the_ticket_it_makes() -> None:
    """The ticket has to read on its own, and say where it came from."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)])
    runner.recur()

    page_id, body = _schedules(runner).appended[0]
    assert page_id == "t-1"
    assert "Revue des dépendances" in body and "https://board.invalid/s-1" in body
    assert "Lister les dépendances en retard" in body
    # And the schedule is told what it produced, which is how the next pass
    # knows whether this occurrence is over.
    assert _written(runner, "Last ticket") == "t-1"


@case
def an_occurrence_still_open_never_produces_a_second_one(state_home: Path) -> None:
    """A schedule whose last ticket is still waiting to be reviewed must not fill the board with copies."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    for status in ("ready", "progress", "review", "validated"):
        runner = _recurring(
            [_schedule_page("s-1", next=stale, last_ticket="t-old")],
            tickets={"t-old": _ticket_page("t-old", status)},
        )
        assert runner.recur() == [], status
        assert _schedules(runner).created == [], status
        # Next moves on regardless, or the schedule would keep re-firing.
        ahead = schedules.scheduled_for(_written(runner, "Next"))
        assert ahead is not None and ahead > datetime.now().astimezone(), status

    for status in ("done", "blocked"):
        # Another due moment each time: one occurrence is taken once.
        stale = (datetime.now().astimezone() - timedelta(hours=3 + len(status))).isoformat()
        runner = _recurring(
            [_schedule_page("s-1", next=stale, last_ticket="t-old")],
            tickets={"t-old": _ticket_page("t-old", status)},
        )
        assert len(runner.recur()) == 1, status


@case
def a_last_ticket_that_no_longer_exists_never_wedges_its_schedule(state_home: Path) -> None:
    """A page somebody deleted would otherwise stop it being born for good."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale, last_ticket="t-gone")])
    assert len(runner.recur()) == 1


def _one_node_workflow() -> str:
    graph = workflows.read_graph([{"id": "a", "type": "prompt", "text": "Faire le point."}], [])
    return workflows.save("", "Le point", "", graph).id


@case
def a_schedule_of_a_workflow_launches_it_and_waits_for_its_execution(state_home: Path) -> None:
    """No ticket of its own, and the rule of a ticket for the previous execution."""
    workflow = _one_node_workflow()

    def due(hours: int, status: str = "") -> Runner:
        stale = (datetime.now().astimezone() - timedelta(hours=hours)).isoformat()
        return _recurring(
            [_schedule_page("s-1", next=stale, workflow=workflow)],
            tickets={"t-node": _ticket_page("t-node", status)} if status else {},
        )

    runner = due(2)
    (born,) = runner.recur()
    assert _schedules(runner).created == [], "the daemon makes the tickets, node by node"
    (run,) = workflows.runs(schedule="s-1")
    assert born["run"] == run.id and run.status == "running"
    assert [row["run"] for row in state.occurrences("s-1")] == [run.id]

    # Under way, its node not decided yet, then on a ticket still open: skipped.
    assert due(3).recur() == []
    step = workflows.steps(run.id)["a"]
    step.status, step.ticket = workflows.RUNNING, "t-node"
    workflows.keep(run.id, step)
    for hours, status in enumerate(("ready", "progress", "review", "validated"), 4):
        assert due(hours, status).recur() == [], status
    assert len(workflows.runs(schedule="s-1")) == 1
    assert state.occurrences("s-1")[0]["outcome"] == "skipped"

    # Held on a blocked ticket is blocked: the next occurrence is a fresh try.
    assert len(due(9, "blocked").recur()) == 1
    for one in workflows.runs(schedule="s-1"):
        workflows.end(one.id, workflows.DONE)
    assert len(due(10).recur()) == 1


@case
def a_schedule_whose_workflow_was_deleted_says_so_and_makes_nothing(state_home: Path) -> None:
    workflow = _one_node_workflow()
    workflows.delete(workflow)
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale, workflow=workflow)])
    assert runner.recur() == []
    assert _schedules(runner).created == []
    (row,) = state.occurrences("s-1")
    assert (row["outcome"], row["reason"]) == ("failed", "its workflow was deleted")
    try:
        runner.launch("s-1")
    except ValueError as error:
        assert "deleted" in str(error)
    else:
        raise AssertionError("a deleted workflow was launched")


@case
def a_schedule_written_this_minute_does_not_fire_this_minute() -> None:
    """“Weekly / Monday” written on a Tuesday must not produce a ticket now."""
    runner = _recurring([_schedule_page("s-1", cadence="Weekly", day="Monday", next="")])
    assert runner.recur() == []
    assert _schedules(runner).created == []
    ahead = schedules.scheduled_for(_written(runner, "Next"))
    assert ahead is not None and ahead > datetime.now().astimezone()
    assert _written(runner, "Last") is None, "nothing happened, so nothing was the last"


@case
def a_schedule_in_the_future_and_one_that_is_off_both_cost_nothing() -> None:
    later = (datetime.now().astimezone() + timedelta(days=1)).isoformat()
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()

    ahead = _recurring([_schedule_page("s-1", next=later)])
    assert ahead.recur() == [] and _schedules(ahead).written == []

    unticked = _recurring([_schedule_page("s-1", next=stale, active=False)])
    assert unticked.recur() == [] and _schedules(unticked).written == []

    # One line turns every schedule off, without unticking a single row — and
    # without the database being read at all.
    off = _recurring([_schedule_page("s-1", next=stale)], schedule=False)
    assert off.recur() == [] and _schedules(off).written == []

    # A schedule nobody can read holds nobody up.
    broken = _recurring(
        [
            _schedule_page("s-broken", cadence="Fortnightly", next=stale),
            _schedule_page("s-fine", next=stale),
        ]
    )
    assert len(broken.recur()) == 1
    assert _schedules(broken).created[0][0].startswith("Revue")


@case
def a_dry_run_says_what_would_be_born_and_writes_nowhere() -> None:
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)], dry_run=True)
    born = runner.recur()
    assert len(born) == 1 and born[0]["status"] == "dry-run"
    assert _schedules(runner).created == [] and _schedules(runner).written == []


@case
def the_occurrence_is_taken_before_it_is_made() -> None:
    """A crash between the two loses one occurrence; the other order makes two.

    So a ticket the board refuses still leaves `Next` moved on: one lost report
    beats two identical tickets and the session each of them costs.
    """
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)], refuses="400 body failed validation")
    assert runner.recur() == []
    ahead = schedules.scheduled_for(_written(runner, "Next"))
    assert ahead is not None and ahead > datetime.now().astimezone()
    assert _written(runner, "Last ticket") is None, "nothing was made to point at"


@case
def an_occurrence_that_could_not_be_taken_makes_no_ticket() -> None:
    """`Next` left in the past by a refused write would fire on every pass.

    The board refusing the write on the schedule's row, the ticket would
    still be made, and the next pass would read the same `Next` and make it
    again: two passes, two tickets for one occurrence.
    """
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)], marks="500 internal server error")
    assert runner.recur() == [] and runner.recur() == []
    assert _schedules(runner).created == [], "not taken, not made"


@case
def a_workspace_with_nothing_that_repeats_is_a_workspace_that_runs() -> None:
    """The whole feature is optional: a Runner reading a workspace without it asks nothing."""
    runner = _recurring([])
    runner._workspace = workspace.Workspace(tickets="db-tickets")
    assert runner.recur() == [] and runner.schedules() == []


@case
def every_occurrence_is_kept_with_the_ticket_it_made_or_why_it_made_none(state_home: Path) -> None:
    """The schedule's row keeps only its last ticket: `ponos.db` keeps them all,
    and the passes that made none, for the schedule's page in the console."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)])
    runner.recur()
    runner.launch("s-1")
    kept = state.occurrences("s-1")
    assert [row["outcome"] for row in kept] == ["launched", "born"], "the latest first"
    assert all(row["ticket"] and row["title"].startswith("Revue") for row in kept)

    busy = _recurring(
        [_schedule_page("s-2", next=stale, last_ticket="t-old")],
        tickets={"t-old": _ticket_page("t-old", "review")},
    )
    busy.recur()
    (skipped,) = state.occurrences("s-2")
    assert skipped["outcome"] == "skipped" and skipped["ticket"] == ""
    assert "told" in skipped["reason"], "the ticket still open, by its id"

    refused = _recurring([_schedule_page("s-3", next=stale)], refuses="400 body failed validation")
    refused.recur()
    (failed,) = state.occurrences("s-3")
    assert failed["outcome"] == "failed" and "400" in failed["reason"]


@case
def a_dry_run_keeps_no_occurrence(state_home: Path) -> None:
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring([_schedule_page("s-1", next=stale)], dry_run=True)
    runner.recur()
    assert state.occurrences("s-1") == []


def _goal_page(page_id: str, status: str = "") -> store.Page:
    return store.Page(
        id=page_id,
        url="",
        title="Hermez se voit",
        properties={"Statut": {"type": "select", "select": {"name": status}}} if status else {},
    )


@case
def a_schedule_that_serves_a_goal_makes_tickets_that_serve_it(state_home: Path) -> None:
    """The goal goes into the column a ticket created with a goal has, whether the
    occurrence comes from a pass or from the button — and a schedule with none writes none."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring(
        [_schedule_page("s-1", next=stale, goal="g-1"), _schedule_page("s-2", next=stale)],
        tickets={"g-1": _goal_page("g-1")},
    )
    assert len(runner.recur()) == 2
    (_, served), (_, free) = _schedules(runner).created
    assert served["Objectif"] == ["g-1"]
    assert "Objectif" not in free

    runner.launch("s-1")
    assert _schedules(runner).created[-1][1]["Objectif"] == ["g-1"]


@case
def a_schedule_with_an_on_prompt_makes_tickets_that_carry_it(state_home: Path) -> None:
    """The prompt is copied as written, by a pass and by the button; a schedule
    without one makes tickets without one, and editing it leaves the born ones alone."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    prompt = "Si le ticket passe à Done, crée « Relayer l'article ».\n  Sinon rien."
    runner = _recurring(
        [_schedule_page("s-1", next=stale, on=prompt), _schedule_page("s-2", next=stale)]
    )
    assert len(runner.recur()) == 2
    (_, with_on), (_, without) = _schedules(runner).created
    assert with_on["On"] == prompt
    assert "On" not in without

    # Edited on the schedule: only the next occurrence reads the new one.
    changed = _recurring([_schedule_page("s-1", next=stale, on="Autre prompt")])
    changed.launch("s-1")
    assert _schedules(changed).created[-1][1]["On"] == "Autre prompt"
    assert with_on["On"] == prompt, "the ticket already born keeps its own"


@case
def a_schedule_with_a_validation_writes_it_on_each_ticket_it_makes(state_home: Path) -> None:
    """Forced or free goes on the ticket, by a pass and by the button; inherited
    writes nothing, and editing the schedule leaves the tickets already born alone."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring(
        [
            _schedule_page("s-1", next=stale, validation="forced"),
            _schedule_page("s-2", next=stale, validation="free"),
            _schedule_page("s-3", next=stale),
        ]
    )
    with mock.patch("ponos.tickets.update") as update:
        assert len(runner.recur()) == 3
        assert [call.kwargs for call in update.call_args_list] == [
            {"validation": "forced"},
            {"validation": "free"},
        ]
        runner.launch("s-1")
        assert update.call_args.kwargs == {"validation": "forced"}


@case
def a_goal_that_is_gone_or_over_leaves_the_schedule_running_without_it(state_home: Path) -> None:
    """Deleted (no page), in the trash or marked reached: the ticket is born all the
    same, serving nothing."""
    stale = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    trashed = _goal_page("g-2")
    trashed.raw["in_trash"] = True
    runner = _recurring(
        [
            _schedule_page("s-1", next=stale, goal="g-gone"),
            _schedule_page("s-2", next=stale, goal="g-2"),
            _schedule_page("s-3", next=stale, goal="g-3"),
        ],
        tickets={"g-2": trashed, "g-3": _goal_page("g-3", "Atteint")},
    )
    assert len(runner.recur()) == 3
    for _, values in _schedules(runner).created:
        assert "Objectif" not in values


@case
def two_passes_on_a_due_schedule_make_one_ticket(state_home: Path) -> None:
    """Both read the same late `Next`: the key (schedule, due moment) lets one through."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    first = _recurring([_schedule_page("s-1", next=stale)])
    second = _recurring([_schedule_page("s-1", next=stale)])
    assert len(first.recur()) == 1
    assert second.recur() == [], "the occurrence is taken"
    assert len(_schedules(second).created) == 0
    # A restart replays the same read: still the same occurrence.
    assert _recurring([_schedule_page("s-1", next=stale)]).recur() == []


@case
def the_upkeep_does_not_write_a_birth_a_second_time_in_the_history() -> None:
    """`born` records each birth itself; what the upkeep hands on to be recorded is not it."""
    import threading
    from unittest import mock

    from ponos import scheduler

    upkeep = mock.MagicMock()
    upkeep.dry_run = True
    upkeep._lock = threading.Lock()
    upkeep._said, upkeep._publishing = [], []
    upkeep.transitions.return_value = []
    upkeep.born.return_value = [{"id": "t1", "status": "scheduled"}]
    upkeep.delivering.return_value = ([], [])
    scheduler.Scheduler._upkeep_once(upkeep)
    assert upkeep._said == [], "recorded once, by `born`"


@case
def running_a_schedule_by_hand_twice_in_a_day_is_refused_without_force(state_home: Path) -> None:
    """Even when the first ticket is already closed."""
    assert not state.made_since("s-1", datetime.now().astimezone() - timedelta(days=1))
    state.occurred("s-1", "launched", ticket="t1", title="x")
    assert state.made_since("s-1", datetime.now().astimezone() - timedelta(days=1))
    assert not state.made_since("s-2", datetime.now().astimezone() - timedelta(days=1))


def _project_page(*, shelved: bool) -> store.Page:
    return store.Page(
        id="p-northwind",
        url="",
        title="Northwind",
        properties={projects.SHELVED: {"type": "checkbox", "checkbox": shelved}},
    )


@case
def an_archived_project_lets_its_schedules_go_by_and_unarchiving_starts_them_again(
    state_home: Path,
) -> None:
    """Archived, its occurrences pass without a ticket — said; unarchived, the next one is born."""
    stale = (datetime.now().astimezone() - timedelta(hours=2)).isoformat()
    runner = _recurring(
        [_schedule_page("s-1", next=stale)],
        tickets={"p-northwind": _project_page(shelved=True)},
    )
    assert runner.recur() == []
    assert _schedules(runner).created == [], "no ticket while its project is archived"
    # The occurrence goes by: the next one is drawn, so nothing piles up.
    ahead = schedules.scheduled_for(_written(runner, "Next"))
    assert ahead is not None and ahead > datetime.now().astimezone()
    said = state.occurrences("s-1")
    assert said and said[0]["outcome"] == "skipped", said
    assert "archived" in said[0]["reason"], said

    later = (datetime.now().astimezone() - timedelta(hours=1)).isoformat()
    runner = _recurring(
        [_schedule_page("s-1", next=later)],
        tickets={"p-northwind": _project_page(shelved=False)},
    )
    assert len(runner.recur()) == 1
    assert len(_schedules(runner).created) == 1
