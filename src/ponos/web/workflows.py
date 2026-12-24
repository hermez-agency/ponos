"""The workflows: written here, advanced by the daemon — see workflows.py and workflow_runs.py.

Nothing here starts a session or a ticket: a launch and a stop are rows the
daemon reads at its next look, a couple of seconds later.
"""

from __future__ import annotations

from typing import Any

from .. import state, store, tickets, vault
from .. import workflows as workflows_module
from .base import Base


def _summary(run: workflows_module.Run) -> dict[str, Any]:
    return {"id": run.id, "status": run.status, "created": run.created_at, "ended": run.ended_at}


class Workflows(Base):
    def _workflow_row(
        self, found: workflows_module.Workflow, runs: list[workflows_module.Run]
    ) -> dict[str, Any]:
        return {
            "id": found.id,
            "name": found.name,
            "project": found.project,
            "project_name": self._named_project(found.project),
            "nodes": found.graph["nodes"],
            "edges": found.graph["edges"],
            **({"last_run": _summary(runs[0])} if runs else {}),
        }

    def workflows(self) -> dict[str, Any]:
        return {
            "workflows": [
                self._workflow_row(found, workflows_module.runs(found.id, limit=1))
                for found in workflows_module.listing()
            ]
        }

    def workflow(self, workflow: str) -> dict[str, Any]:
        found = workflows_module.get(workflow)
        if found is None:
            raise LookupError(f"no workflow with id {workflow}")
        runs = workflows_module.runs(found.id, limit=20)
        return {**self._workflow_row(found, runs), "runs": [_summary(run) for run in runs]}

    def save_workflow(self, workflow: str, values: dict[str, Any]) -> dict[str, Any]:
        """Create a workflow ("" for the id) or change one; what is not sent is kept."""
        held = workflows_module.get(workflow) if workflow else None
        if workflow and held is None:
            raise LookupError(f"no workflow with id {workflow}")
        before = held.graph if held else {"nodes": [], "edges": []}
        graph = workflows_module.read_graph(
            values.get("nodes", before["nodes"]), values.get("edges", before["edges"])
        )
        saved = workflows_module.save(
            workflow,
            str(values.get("name", held.name if held else "")),
            str(values.get("project", held.project if held else "")),
            graph,
        )
        return self.workflow(saved.id)

    def delete_workflow(self, workflow: str) -> dict[str, Any]:
        gone = workflows_module.delete(workflow)
        return {"id": gone.id, "name": gone.name}

    def launch_workflow(self, workflow: str) -> dict[str, Any]:
        return {"id": workflows_module.launch(workflow).id}

    def launch_ticket_workflow(self, page_id: str, workflow: str) -> dict[str, Any]:
        """A workflow launched from a ticket: its mission and its result go to the first node."""
        record = tickets.get(page_id)
        if record is None:
            raise LookupError(f"no ticket with id {page_id}")
        name = f"{record.public_id} {record.title}".strip()
        given = [
            (f"{name} — {part}", vault.mask(text.strip()))
            for part, text in (
                ("mission", record.mission),
                ("result", record.result or record.pull_request),
            )
            if text.strip()
        ] or [(name, record.title)]
        run = workflows_module.launch(workflow, ticket=record.id, given=given)
        return {"id": run.id, "name": run.name}

    def ticket_workflow_runs(self, page_id: str) -> list[dict[str, Any]]:
        """The executions launched from a ticket, the latest first."""
        return [
            {**_summary(run), "workflow": run.workflow, "name": run.name}
            for run in workflows_module.runs(ticket=page_id)
        ]

    def _launched_by(self, run: workflows_module.Run) -> dict[str, Any]:
        """The ticket or the schedule behind an execution, for its page to link back to."""
        found: dict[str, Any] = {}
        record = tickets.get(run.ticket) if run.ticket else None
        if record is not None:
            found["ticket"] = {
                "id": record.id,
                "public_id": record.public_id,
                "title": record.title,
            }
        if run.schedule:
            try:
                name = self.runner.client.page(run.schedule).title.strip()
            except store.StoreError:
                # Deleted since: the history of its passes still names it, when it can.
                name = next(
                    (
                        str(entry.get("from") or "")
                        for entry in reversed(state.history(1000))
                        if entry.get("workflow_run") == run.id
                    ),
                    "",
                )
                found["schedule"] = {"id": run.schedule, "name": name, "exists": False}
            else:
                found["schedule"] = {"id": run.schedule, "name": name, "exists": True}
        return found

    def stop_workflow_run(self, run: str) -> dict[str, Any]:
        """No further ticket is created; the one already made goes on, as any ticket."""
        if workflows_module.get_run(run) is None:
            raise LookupError(f"no execution with id {run}")
        if not workflows_module.end(run, workflows_module.STOPPED):
            raise ValueError("this execution is already over")
        return self.workflow_run(run)

    def workflow_run(self, run: str) -> dict[str, Any]:
        found = workflows_module.get_run(run)
        if found is None:
            raise LookupError(f"no execution with id {run}")
        steps = workflows_module.steps(found.id)
        over = found.status != workflows_module.RUNNING
        nodes = []
        for node in found.graph["nodes"]:
            status = steps[node["id"]].status
            # Once over, a node nobody reached is not waiting for anything.
            waiting = status == workflows_module.PENDING and over
            nodes.append(node if waiting else {**node, "status": status})
        rows = []
        for node in workflows_module.ordered(found.graph):
            step = steps[node["id"]]
            record = tickets.get(step.ticket) if step.made else None
            chosen = step.output
            if node["type"] == "switch":
                labels = {one["id"]: one["label"] for one in node.get("outputs") or []}
                chosen = labels.get(chosen, chosen)
            rows.append(
                {
                    "node": node["id"],
                    "title": workflows_module.title_of(node),
                    "type": node["type"],
                    "status": step.status,
                    "ticket": record.id if record else "",
                    "public_id": record.public_id if record else "",
                    "ticket_status": record.status if record else "",
                    "chosen": "" if node["type"] == "prompt" else chosen,
                    "reason": step.reason,
                }
            )
        return {
            "id": found.id,
            "workflow": found.workflow,
            "name": found.name,
            "project": found.project,
            "project_name": self._named_project(found.project),
            "status": found.status,
            "note": found.note,
            "detail": found.detail,
            "created": found.created_at,
            "ended": found.ended_at,
            "nodes": nodes,
            "edges": found.graph["edges"],
            "steps": rows,
            **self._launched_by(found),
        }
