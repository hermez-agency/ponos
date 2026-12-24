"""The workflows: written here, advanced by the daemon — see workflows.py and workflow_runs.py.

Nothing here starts a session or a ticket: a launch and a stop are rows the
daemon reads at its next look, a couple of seconds later.
"""

from __future__ import annotations

from typing import Any

from .. import tickets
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
        }
