"""Tickets that come back on their own, from a row in the Schedules database.

`schedules.py` answers *when*: it reads a cadence and works out the moment the
next occurrence falls on. This is what happens when that moment comes — and
what comes of it is an ordinary ticket, in the ready column, with the same
file, the same session and the same pull request as one you wrote by hand. A
schedule only presses the button for you.

A pass of its own, between `deliver` and the queue: before the queue on
purpose, so a ticket born at 09:00 is claimed by the very pass that made it
rather than by the next one. `recur` holds the four rules that make that safe
to run every ten seconds — catching up, overlapping, idempotence, and whose
clock it all reads.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from . import (
    db,
    effort,
    goals,
    models,
    priority,
    project_settings,
    projects,
    state,
    store,
    ticket_page,
)
from . import schedules as schedules_module
from . import tickets as tickets_module
from . import voice as voice_module
from . import workflows as workflows_module
from .base import Base


class Recurrence(Base):
    """What a due schedule becomes, and what is written back on it."""

    def schedules(self) -> list[schedules_module.Schedule]:
        """Every row of the Schedules database, or none where there is no such
        database. Read rather than acted on: `list` and `doctor` want it too."""
        database = self.workspace.schedules
        if not database:
            return []
        settings = self.config.board
        return [schedules_module.read(page, settings) for page in self.client.query(database)]

    def born(self) -> list[dict[str, Any]]:
        """`recur`, with each birth written into the history — none in a dry run.

        Before the queue, so a ticket born at 09:00 is claimed by the very pass
        that made it rather than by the next one. A birth is an entry of its own
        kind: `ponos history` shows it as it shows a merge.

        A Schedules database that no longer answers — taken out of the
        integration, say — costs a line here and nothing else: the queue that
        follows is the runner's own business, not this one's.
        """
        try:
            born = self.recur()
        except store.Unreachable:
            raise
        except store.StoreError as error:
            self.say(f"  ! the schedules could not be read: {voice_module.line(error)}")
            return []
        newborns = [entry for entry in born if entry.get("status") != "dry-run"]
        for entry in newborns:
            state.record(entry)
        return newborns

    def recur(self) -> list[dict[str, Any]]:
        """The schedules whose moment has come, turned into tickets.

        A pass of its own, between `deliver` and the queue — before the queue on
        purpose, so a ticket born at 09:00 is claimed by the very pass that made
        it rather than by the next one. What it produces is an ordinary ticket:
        same ready column, same file, same session, same pull request. The
        schedule only presses the button for you.

        Four rules, and they are the whole of it.

        - **Catching up: one occurrence, and the missed ones are dropped.**
          Machine off for three days, timer stopped, laptop shut: waking up
          gives you one ticket for the occurrence that is due, not twelve. The
          next moment is computed *from now*, never by stacking up what was
          lost. This is anacron, not cron — turning a laptop back on must not
          set off an avalanche of sessions.
        - **Overlapping: skipped, and said out loud.** While the ticket of the
          previous occurrence is neither done nor failed, no new one is made.
          The next moment moves on regardless. Without that, one schedule stuck
          on a question fills the board with twenty identical tickets.
        - **Idempotence: the occurrence is taken before it is acted on.** `Next`
          and `Last` are written first, the ticket second. A crash in between
          loses one occurrence; the other order would create two, which costs a
          session and dirties the board. A second runner on another machine
          reads a `Next` that has already moved, and does nothing. And an
          occurrence that could not be taken — the write refused — is not acted
          on at all.
        - **The timezone is this machine's**, the same reading `scheduled_for`
          gives a date on a ticket.

        A schedule whose project is archived lets its occurrences go by, each
        one said, and makes no ticket until the project is unarchived. One that
        launches a workflow instead of making a ticket follows the same rules:
        its execution is the ticket, and the workflow's project the schedule's.
        """
        if not self.config.runner.schedule:
            return []
        born: list[dict[str, Any]] = []
        now = datetime.now().astimezone()
        for schedule in self.schedules():
            if not schedule.active or schedule.problem:
                # A schedule nobody can read holds nobody up: `doctor` names it,
                # and the others go on being born.
                continue
            upcoming = schedules_module.next_occurrence(
                schedule.cadence, schedule.at, schedule.day, after=now
            )
            if schedule.next is None:
                # A new schedule does not fire the second it is written: writing
                # “Weekly / Monday” on a Tuesday must not produce a ticket now.
                if upcoming:
                    self._mark(schedule, {self.config.board.prop("next_run"): upcoming})
                    self.say(
                        f"  ⧗ {schedule.name} — first occurrence "
                        f"{upcoming.strftime('%Y-%m-%d %H:%M')}"
                    )
                continue
            if schedule.next > now or upcoming is None:
                # `problem` already caught everything that makes a cadence
                # uncomputable; taking an occurrence without knowing when the
                # next one falls would have this fire on every single pass.
                continue
            if self.dry_run:
                self.say(f"  (dry run) {schedule.name} — due: would create a ticket")
                born.append({"ticket": schedule.name, "status": "dry-run"})
                continue
            # Taken before it is done: see the third rule above. Not taken, not
            # done — a `Next` left in the past would make the same ticket again
            # on every pass.
            if not self._mark(
                schedule,
                {
                    self.config.board.prop("next_run"): upcoming,
                    self.config.board.prop("last_run"): now,
                },
            ):
                continue
            # And taken on this side too, by the key (schedule, due moment): the
            # write above is read-then-write, and two passes that read the same
            # late `Next` both got through it. Only the one that takes the slot
            # makes the ticket.
            if not state.take_slot(schedule.page.id, schedule.next):
                continue
            if self._shelved(schedule):
                # Its project is put away: the occurrence goes by, said, and the
                # next one is drawn as usual — so unarchiving it starts it again
                # at its next moment, not with a pile of missed ones.
                self.say(f"  · {schedule.name} — its project is archived, no ticket made")
                state.occurred(schedule.page.id, "skipped", reason="its project is archived")
                continue
            if self._busy(schedule):
                if schedule.workflow:
                    said = "its last execution is still open"
                    reason = said
                else:
                    said = "its last ticket is still open"
                    reason = f"{said} ({schedule.last_ticket.replace('-', '')})"
                self.say(f"  · {schedule.name} — {said}, no second one made")
                state.occurred(schedule.page.id, "skipped", reason=reason)
                continue
            entry = self._born(schedule)
            if entry:
                born.append(entry)
        return born

    def launch(self, page_id: str) -> dict[str, Any]:
        """One schedule's occurrence, now, whatever its clock says.

        What the console's “Run now” presses. The ticket is the one `recur`
        would have made, but the bookkeeping is not: `Next` stays where it is,
        so the planned occurrence still happens, and only `Last` moves. A paused
        schedule launches too — that is how one is tried before it is turned on —
        and stays paused. The previous ticket still being open is no reason to
        refuse: somebody asked, which a pass cannot say.

        A failure is raised rather than said, since there is somebody to tell.
        """
        wanted = page_id.replace("-", "")
        schedule = next(
            (item for item in self.schedules() if item.page.id.replace("-", "") == wanted), None
        )
        if schedule is None:
            raise LookupError(f"no schedule with id {wanted}")
        if schedule.problem:
            raise ValueError(schedule.problem)
        entry = self._born(schedule, strict=True)
        assert entry is not None
        # After the ticket rather than before, unlike a pass: nobody is racing
        # this one for the occurrence, and a `Last` that moved for a ticket that
        # was never made would be a lie.
        self._mark(schedule, {self.config.board.prop("last_run"): datetime.now().astimezone()})
        state.record(entry)
        return entry

    def _shelved(self, schedule: schedules_module.Schedule) -> bool:
        """Is the project its tickets are for archived (`projects.SHELVED`)?

        A project the integration cannot read is not: whatever went wrong with
        it is said by the ticket that tries it, not hidden as an archive.
        """
        project = schedule.project
        if schedule.workflow:
            found = workflows_module.get(schedule.workflow)
            project = found.project if found else ""
        if not project:
            return False
        try:
            return projects.shelved(self.client.page(project))
        except store.StoreError:
            return False

    def _busy(self, schedule: schedules_module.Schedule) -> bool:
        """Is the previous occurrence still going?

        Anywhere but done, blocked or cancelled — so still ready, in progress, in
        review or validated — means yes. Blocked is the one status for a ticket
        that stopped, a crash as much as a question, and a schedule waits for
        neither: its next occurrence is a fresh try. A
        ticket the integration can no longer read is not one of those: a page
        somebody deleted would otherwise wedge its schedule for good.

        For a workflow, the previous occurrence is its execution: see `_held`.
        """
        if schedule.workflow:
            return self._held(schedule)
        if not schedule.last_ticket:
            return False
        settings = self.config.board
        try:
            page = self.client.page(schedule.last_ticket)
        except store.StoreError:
            return False
        status = str(store.read(page, settings.prop("status")) or "")
        return status not in (
            settings.state("done"),
            settings.state("blocked"),
            settings.state("cancelled"),
        )

    def _held(self, schedule: schedules_module.Schedule) -> bool:
        """Is an execution this schedule launched still going?

        The rule of a ticket, read on the execution: one that ended is not, nor
        one every node under way of which waits on a blocked ticket — that is a
        blocked ticket, and the next occurrence is a fresh try.
        """
        settings = self.config.board
        for run in workflows_module.runs(
            schedule=schedule.page.id, status=workflows_module.RUNNING
        ):
            under_way = [
                step
                for step in workflows_module.steps(run.id).values()
                if step.status == workflows_module.RUNNING
            ]
            if not under_way:
                return True
            for step in under_way:
                try:
                    page = self.client.page(step.ticket)
                except store.StoreError:
                    # Not made yet, or deleted: the next look of the daemon says which.
                    return True
                if str(store.read(page, settings.prop("status")) or "") != settings.state(
                    "blocked"
                ):
                    return True
        return False

    def _launched_workflow(
        self, schedule: schedules_module.Schedule, *, strict: bool
    ) -> dict[str, Any] | None:
        """One schedule, one execution of its workflow. Fails as `_born` does."""
        try:
            run = workflows_module.launch(schedule.workflow, schedule=schedule.page.id)
        except (LookupError, ValueError, *db.ERRORS) as error:
            reason = (
                "its workflow was deleted"
                if isinstance(error, LookupError)
                else voice_module.line(error)
            )
            state.occurred(schedule.page.id, "failed", reason=reason)
            if strict:
                raise ValueError(reason) from error
            self.say(f"  ! {schedule.name} — the workflow could not be launched: {reason}")
            return None
        state.occurred(
            schedule.page.id, "launched" if strict else "born", title=run.name, run=run.id
        )
        self.say(f"  ✳ {schedule.name} — workflow {run.name} launched by a schedule")
        return {
            "ticket": run.name,
            "id": "",
            "run": run.id,
            "status": "scheduled",
            "from": schedule.name,
            "schedule": schedule.page.id.replace("-", ""),
        }

    def _born(
        self, schedule: schedules_module.Schedule, *, strict: bool = False
    ) -> dict[str, Any] | None:
        """One schedule, one ticket, in the ready column.

        The body is a line saying where it came from, then the schedule page's
        own body copied under it — the same road a report travels. Copied rather
        than linked, so the ticket reads on its own and its history shows what
        was actually asked for that day.

        The project, the model, the effort, the priority, the type, the sub-type and the
        `On` prompt are copied too, and the « Force validated » when it says one
        (the prompt as written: changing it on the
        schedule leaves the tickets already born alone). The type above all: a ticket born with one is never
        classified (see `Preparation._kind`), and a brief long and well written
        enough reads as « Rédaction » to a classifier — a code ticket that then
        writes its answer in the page and goes to done, its pull request opened
        by hand and lost to the board.

        The goal it serves, if it has one and that goal still stands, is written
        the way a ticket created with a goal has it. One deleted, over or in the
        trash is skipped without a word: the ticket is born without it.

        A schedule that fails takes only itself down: the pass says so and moves
        on to the next one. `strict`, for a launch somebody asked for: the
        failure is raised to them instead.

        A schedule that launches a workflow makes no ticket here: the daemon
        makes those of its nodes, as their turn comes.
        """
        if schedule.workflow:
            return self._launched_workflow(schedule, strict=strict)
        settings = self.config.board
        moment = datetime.now().astimezone()
        stamp = moment.strftime("%Y-%m-%d %H:%M" if schedule.cadence == "Hourly" else "%Y-%m-%d")
        title = f"{schedule.name} — {stamp}"
        values: dict[str, object] = {settings.prop("status"): settings.state("ready")}
        # A schedule is not a person at the console: it never makes a ticket's
        # Fable (see models.py), nor its `max` effort (see effort.py).
        for key, value in (
            ("project", schedule.project),
            ("model", models.allowed(schedule.model)),
            ("effort", effort.allowed(schedule.effort)),
            ("type", schedule.kind),
            ("subtype", schedule.subtype),
            ("on", schedule.on),
        ):
            if value:
                values[settings.prop(key)] = value
        if schedule.goal and goals.resolve(self.client, schedule.goal):
            # Through the column a ticket written with a goal uses. A goal that
            # is gone, in the trash or over is not served: the ticket is born
            # without one and the schedule goes on.
            values[settings.prop("goal")] = [schedule.goal]
        if not schedule.kind and self._untyped(schedule):
            values[settings.prop("type")] = settings.kind("code")
        # Always written: a ticket a schedule makes says its score on the board,
        # the schedule's or the middle one.
        values[settings.prop("priority")] = self.priority_cell(
            priority.DEFAULT if schedule.priority is None else schedule.priority
        )
        # The brief is read before anything is written: the page it comes from is
        # the likeliest thing to be unreadable, and a ticket that is all title
        # would run on nothing at all.
        try:
            brief = self.client.blocks_text(schedule.page.id, live=False)
            page_id = self.client.create_row(self.database, title, values)
        except store.StoreError as error:
            state.occurred(schedule.page.id, "failed", reason=voice_module.line(error))
            if strict:
                raise
            self.say(
                f"  ! {schedule.name} — the ticket could not be created: {voice_module.line(error)}"
            )
            return None
        # « Force validated » of its own, when the schedule says one: written on
        # the ticket, as the console does for a ticket made by hand. Only the
        # tickets born from now on — the ones already made keep what they have.
        if schedule.validation in (project_settings.FORCED, project_settings.FREE):
            tickets_module.update(page_id, validation=schedule.validation)
        # Linked first, so that a body the board refuses still leaves the schedule
        # knowing what it produced — otherwise the next occurrence makes a twin.
        self._mark(schedule, {settings.prop("last_ticket"): page_id})
        # And kept on this side, every one of them: the page above only ever
        # holds the last, and the console lists them all (see `web/lineage.py`).
        state.occurred(
            schedule.page.id, "launched" if strict else "born", ticket=page_id, title=title
        )
        try:
            # The schedule's page is the mission of every ticket it makes —
            # its own mission, when it was written in the two parts too.
            self.client.append_markdown(
                page_id,
                ticket_page.template(
                    self.voice,
                    self.voice.say(
                        "born-of-schedule", name=schedule.name, stamp=stamp, url=schedule.page.url
                    )
                    + "\n"
                    + (f"\n{mission}\n" if (mission := ticket_page.mission(brief)) else ""),
                ),
            )
        except store.StoreError as error:
            self.say(f"  ! {title} — created, but its body was refused: {voice_module.line(error)}")
        born = tickets_module.get(page_id)
        named = f"{title} ({born.public_id})" if born and born.public_id else title
        self.say(f"  ✳ {named} — created by a schedule, ready")
        return {
            "ticket": title,
            "id": page_id.replace("-", ""),
            "status": "scheduled",
            "from": schedule.name,
            "schedule": schedule.page.id.replace("-", ""),
        }

    def _untyped(self, schedule: schedules_module.Schedule) -> bool:
        """Is this a schedule that could not say Code, for a project that is?

        A schedules database built before the Type column has nowhere to write
        it, and its tickets were classified on their brief — a long one read as
        « Rédaction », its pull request never opened. Until `init` or the fix
        `doctor` offers adds the column, a project with a repository says it.
        An empty Type on a database that has one is somebody's choice: guessed.
        """
        if not schedule.project or not self.workspace.schedules:
            return False
        try:
            schema = self.client.schema(self.workspace.schedules)
        except store.StoreError:
            return False
        if self.config.board.prop("type") in schema:
            return False
        return self.resolver.declares(self.client, schedule.project)

    def _mark(self, schedule: schedules_module.Schedule, values: dict[str, object]) -> bool:
        """Write back onto a schedule. Never a reason to fail a pass.

        But a reason not to go on: whether the write landed is what is answered,
        and `recur` makes no ticket for an occurrence it could not take.

        Dates go over as ISO 8601 rather than as `str(datetime)`, which spells
        the separator as a space and is not what is read back.
        """
        if self.dry_run or not self.workspace.schedules:
            return True
        written = {
            name: value.isoformat() if isinstance(value, datetime) else value
            for name, value in values.items()
        }
        try:
            self.client.update(self.workspace.schedules, schedule.page.id, written)
        except store.StoreError as error:
            self.say(
                f"  ! {schedule.name} — the board refused the write: {voice_module.line(error)}"
            )
            return False
        return True
