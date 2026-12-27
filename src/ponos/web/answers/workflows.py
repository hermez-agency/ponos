"""The workflows and their executions."""

from __future__ import annotations

from typing import Literal

from .base import Shape, omitted

WorkflowNodeState = Literal["pending", "running", "done", "failed", "skipped"]

WorkflowRunState = Literal["running", "done", "failed", "stopped"]


class WorkflowOutput(Shape):
    id: str
    label: str


class WorkflowPosition(Shape):
    x: float
    y: float


class WorkflowNode(Shape):
    """A node, as react-resource-view's `workflowView()` reads and writes it."""

    id: str
    type: Literal["prompt", "if", "switch"]
    text: str
    """The text of a prompt, the condition of an if, the question of a switch."""
    title: str = omitted()
    kind: Literal["code", "writing", "external", "publication", "diagnostic"] = omitted()
    """The type a prompt's ticket is born with, never classified again; absent, it is guessed."""
    model: str = omitted()
    """The model of a prompt's ticket; absent, the runner's. Fable gives way to Opus."""
    effort: Literal["low", "medium", "high", "xhigh"] = omitted()
    """The effort of a prompt's ticket, absent for the default: `max` is written as `xhigh`."""
    validation: Literal["forced", "free"] = omitted()
    """The Force validated of a prompt's ticket; absent, the project's."""
    outputs: list[WorkflowOutput] = omitted()
    position: WorkflowPosition = omitted()
    status: WorkflowNodeState = omitted()
    """Only on the nodes of an execution."""


class WorkflowEdge(Shape):
    id: str
    source: str
    target: str
    output: str


class WorkflowRunSummary(Shape):
    id: str
    status: WorkflowRunState
    created: str
    ended: str


class Workflow(Shape):
    id: str
    name: str
    project: str
    project_name: str
    nodes: list[WorkflowNode]
    edges: list[WorkflowEdge]
    last_run: WorkflowRunSummary = omitted()


class Workflows(Shape):
    workflows: list[Workflow]


class WorkflowDetail(Workflow):
    runs: list[WorkflowRunSummary]
    """Its executions, the latest first."""


class WorkflowStep(Shape):
    node: str
    title: str
    type: Literal["prompt", "if", "switch"]
    status: WorkflowNodeState
    ticket: str
    """The id of the ticket a prompt node became; empty before its turn."""
    public_id: str
    ticket_status: str
    """The ticket's status, as the board keys it: what a running node waits on."""
    chosen: str
    """The output an if or a switch went by: "yes", "no", an output's name or "default"."""
    reason: str


class WorkflowSourceTicket(Shape):
    """The ticket an execution was launched from."""

    id: str
    public_id: str
    title: str


class WorkflowSourceSchedule(Shape):
    """The schedule that launched an execution."""

    id: str
    name: str
    exists: bool
    """False once the schedule was deleted."""


class TicketWorkflowRun(WorkflowRunSummary):
    """One execution launched from a ticket, as its page lists it."""

    workflow: str
    name: str


class WorkflowRun(Shape):
    id: str
    workflow: str
    name: str
    project: str
    project_name: str
    status: WorkflowRunState
    note: Literal["", "ticket-cancelled", "ticket-deleted", "answer-invalid", "model-failed"]
    """Why it failed."""
    detail: str
    created: str
    ended: str
    nodes: list[WorkflowNode]
    """The graph as it was at the launch, each node with where it stands."""
    edges: list[WorkflowEdge]
    steps: list[WorkflowStep]
    """The same nodes, in the order they are reached."""
    ticket: WorkflowSourceTicket = omitted()
    """Only when it was launched from a ticket."""
    schedule: WorkflowSourceSchedule = omitted()
    """Only when a schedule launched it."""


class WorkflowNamed(Shape):
    id: str
    name: str


class WorkflowLaunched(Shape):
    id: str
    """The execution's id."""
