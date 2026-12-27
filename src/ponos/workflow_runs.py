"""Advancing the executions of the workflows — see workflows.py.

Read off `ponos.db` at every look, never held in memory: a daemon restarted in
the middle of an execution finds it where it was, and the console, which only
writes a launch or a stop there, needs no line to this process.

**A ticket's id is drawn and written down before the ticket is.** A daemon
killed between the two writes then creates the ticket it had announced, not a
second one; `made` tells that ticket from one somebody deleted since.

**A node waits for its ticket to be done**, not merely validated: what follows
may well build on what it merged. A ticket blocked — a question, a failure — or
waiting for a review holds the execution where it is, which the console says;
cancelled or deleted, it can never be done, and ends it.

**A condition is asked with no tool at all.** What it judges is what an earlier
session wrote, which may quote a web page or an issue: the model that reads it
can only answer.
"""

from __future__ import annotations

import logging
import shutil
import time
import uuid

from . import db, disk, pause, state, store, tickets, vault, workflows
from . import voice as voice_module
from .base import Base
from .config import state_dir

logger = logging.getLogger(__name__)

# How long a condition may take to be answered.
TIMEOUT_MINUTES = 3


class WorkflowRuns(Base):
    def advance_workflows(self) -> None:
        """Take every running execution as far as it can go now.

        Never raises: one execution that cannot be read or written is said, and
        the others go on.
        """
        if self.dry_run:
            return
        try:
            running = workflows.runs(status=workflows.RUNNING, limit=1000)
        except db.ERRORS as error:
            self.say(f"  ! workflows not read: {voice_module.line(error)}")
            return
        for run in running:
            try:
                self._advance(run)
            except (store.StoreError, ValueError, OSError, *db.ERRORS) as error:
                self.say(f"  ! workflow {run.name} — {voice_module.line(error)}")

    def _advance(self, run: workflows.Run) -> None:
        graph = run.graph
        steps = workflows.steps(run.id)
        for node in workflows.ordered(graph):
            step = steps[node["id"]]
            if step.status in (workflows.DONE, workflows.SKIPPED, workflows.FAILED):
                continue
            if step.status == workflows.RUNNING:
                if not self._follow(run, node, step):
                    return
                continue
            coming = workflows.taken(graph, steps, node["id"])
            if coming is None:
                continue
            linked = any(edge["target"] == node["id"] for edge in graph["edges"])
            if linked and not coming:
                step.status = workflows.SKIPPED
                if not workflows.keep(run.id, step):
                    return
            elif node["type"] == "prompt":
                step.status, step.ticket = workflows.RUNNING, uuid.uuid4().hex
                if not workflows.keep(run.id, step) or not self._follow(run, node, step):
                    return
            elif not self._decide(run, node, step, steps):
                return
        if all(step.status in (workflows.DONE, workflows.SKIPPED) for step in steps.values()):
            if workflows.end(run.id, workflows.DONE):
                self.say(f"  ✓ workflow {run.name} — done")

    def _stop_workflow(
        self, run: workflows.Run, step: workflows.Step, note: str, detail: str = ""
    ) -> bool:
        """End an execution on the node that cannot go on. Always False, for `_advance`."""
        step.status = workflows.FAILED
        if workflows.keep(run.id, step) and workflows.end(run.id, workflows.FAILED, note, detail):
            self.say(f"  ! workflow {run.name} stopped — {note} {detail}".rstrip())
        return False

    def _follow(self, run: workflows.Run, node: dict[str, object], step: workflows.Step) -> bool:
        """A prompt node under way: its ticket created, or read. False once the run is over."""
        record = tickets.get(step.ticket)
        if not step.made:
            if record is None:
                record = self._ticket_of(run, str(node["id"]), step.ticket)
            step.made = True
            return workflows.keep(run.id, step)
        if record is None:
            return self._stop_workflow(run, step, "ticket-deleted", workflows.title_of(node))
        if record.status == "cancelled":
            named = record.public_id or record.title
            return self._stop_workflow(run, step, "ticket-cancelled", named)
        if record.status != "done":
            return True
        step.status, step.output = workflows.DONE, workflows.NEXT
        return workflows.keep(run.id, step)

    def _results(
        self, run: workflows.Run, steps: dict[str, workflows.Step], node: str
    ) -> list[tuple[str, str]]:
        """(name, result) of what reaches a node, as the tickets ended.

        A node no prompt comes before — the first one, or what an `if` or a
        switch leads to from it — is handed what the launch was given.
        """
        sources = workflows.carried(run.graph, steps, node)
        if not sources:
            return list(run.given)
        found = []
        for source in sources:
            record = tickets.get(steps[source["id"]].ticket)
            result = (record.result or record.pull_request) if record else ""
            found.append((workflows.title_of(source), result))
        return found

    def _ticket_of(self, run: workflows.Run, node_id: str, ticket: str) -> tickets.Record:
        node = next(one for one in run.graph["nodes"] if one["id"] == node_id)
        body = node["text"].strip()
        results = self._results(run, workflows.steps(run.id), node_id)
        if results:
            said = self.voice
            key = "workflow-given" if results == list(run.given) else "workflow-context"
            body += f"\n\n---\n\n{said.say(key)}\n\n" + "\n\n".join(
                f"**{name}**\n\n{workflows.quoted(result)}" for name, result in results
            )
        record = tickets.create(
            vault.mask(workflows.title_of(node)),
            id=ticket,
            project=run.project,
            status="ready",
            mission=vault.mask(body),
            **workflows.settings_of(node),
        )
        self.say(f"  ✳ {record.public_id} — created by the workflow {run.name}, ready")
        return record

    def _decide(
        self,
        run: workflows.Run,
        node: dict[str, object],
        step: workflows.Step,
        steps: dict[str, workflows.Step],
    ) -> bool:
        """Ask which way an `if` or a switch goes. False once the run is over.

        Held, the node left pending, while nothing new may be started.
        """
        if time.time() < step.retry_at or pause.current() is not None or self.under_reserve():
            return True
        prompt = workflows.decision_prompt(dict(node), self._results(run, steps, step.node))
        light = self.config.runner.classify_model
        workdir = state_dir() / "scratch" / f"workflow-{run.id[:8]}-{uuid.uuid4().hex[:8]}"
        try:
            disk.private_dir(workdir)
            outcome = self._paid(
                "",
                prompt,
                cwd=workdir,
                log=state.log_file(f"workflow-{run.id[:8]}"),
                model=self.config.runner.allowed(light),
                permission_mode=self.config.runner.reply_permission_mode,
                timeout_minutes=TIMEOUT_MINUTES,
                environment=self.environment_for(light),
                chrome=False,
                tools=False,
            )
        finally:
            shutil.rmtree(workdir, ignore_errors=True)
        # A quota or a sign-in gone is no try of this node: it waits, pending,
        # like everything else that would start now.
        self._hold_credits(outcome)
        if self._out_of_credit(outcome):
            return True
        if not outcome.ok:
            step.tries += 1
            step.retry_at = time.time() + workflows.RETRY_SECONDS
            if step.tries >= workflows.TRIES:
                return self._stop_workflow(run, step, "model-failed", workflows.title_of(node))
            return workflows.keep(run.id, step)
        chosen = workflows.decision(dict(node), outcome.answer)
        if chosen is None:
            said = vault.mask(" ".join(outcome.answer.split())[:300])
            return self._stop_workflow(run, step, "answer-invalid", said)
        step.status = workflows.DONE
        step.output, step.reason = chosen[0], vault.mask(chosen[1])
        return workflows.keep(run.id, step)
