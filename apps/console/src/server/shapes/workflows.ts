import { WORKFLOW_COLORS, WORKFLOW_ICONS } from "@ponos/core"
import { z } from "zod"

export const TicketWorkflowRun = z.object({
  id: z.string(),
  status: z.enum(["running", "done", "failed", "stopped"]),
  created: z.string(),
  ended: z.string(),
  workflow: z.string(),
  name: z.string(),
}).describe("One execution launched from a ticket, as its page lists it.")

export const WorkflowOutput = z.object({
  id: z.string(),
  label: z.string(),
})

export const WorkflowPosition = z.object({
  x: z.number(),
  y: z.number(),
})

export const WorkflowIcon = z.enum(WORKFLOW_ICONS).describe("The icons a node may wear, by their Lucide names.")

export const WorkflowColor = z.enum(WORKFLOW_COLORS).describe("The colour of a node's icon, by its name: the theme says what each is.")

export const WorkflowNode = z.object({
  id: z.string(),
  type: z.enum(["prompt", "if", "switch"]),
  text: z.string().describe("The text of a prompt, the condition of an if, the question of a switch."),
  title: z.string().optional(),
  kind: z.enum(["code", "writing", "external", "publication", "diagnostic"]).optional().describe("The type a prompt's ticket is born with, never classified again; absent, it is guessed."),
  model: z.string().optional().describe("The model of a prompt's ticket; absent, the runner's. Fable gives way to Opus."),
  effort: z.enum(["low", "medium", "high", "xhigh"]).optional().describe("The effort of a prompt's ticket, absent for the default: `max` is written as `xhigh`."),
  validation: z.enum(["forced", "free"]).optional().describe("The Force validated of a prompt's ticket; absent, the project's."),
  icon: z.union([WorkflowIcon, z.string()]).optional().describe("One of the named icons, or one emoji; any other word is refused. Absent, the icon of the ticket's type, or of the node's."),
  color: WorkflowColor.optional().describe("Absent, the colour of the node's type."),
  outputs: z.array(WorkflowOutput).optional(),
  position: WorkflowPosition.optional(),
  status: z.enum(["pending", "running", "done", "failed", "skipped"]).optional().describe("Only on the nodes of an execution."),
}).describe("A node, as react-resource-view's `workflowView()` reads and writes it.")

export const WorkflowEdge = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  output: z.string(),
})

export const WorkflowRunSummary = z.object({
  id: z.string(),
  status: z.enum(["running", "done", "failed", "stopped"]),
  created: z.string(),
  ended: z.string(),
})

export const Workflow = z.object({
  id: z.string(),
  name: z.string(),
  project: z.string(),
  project_name: z.string(),
  nodes: z.array(WorkflowNode),
  edges: z.array(WorkflowEdge),
  last_run: WorkflowRunSummary.optional(),
})

export const WorkflowDetail = z.object({
  id: z.string(),
  name: z.string(),
  project: z.string(),
  project_name: z.string(),
  nodes: z.array(WorkflowNode),
  edges: z.array(WorkflowEdge),
  last_run: WorkflowRunSummary.optional(),
  runs: z.array(WorkflowRunSummary).describe("Its executions, the latest first."),
})

export const WorkflowLaunched = z.object({
  id: z.string().describe("The execution's id."),
})

export const WorkflowNamed = z.object({
  id: z.string(),
  name: z.string(),
})

export const WorkflowStep = z.object({
  node: z.string(),
  title: z.string(),
  type: z.enum(["prompt", "if", "switch"]),
  status: z.enum(["pending", "running", "done", "failed", "skipped"]),
  ticket: z.string().describe("The id of the ticket a prompt node became; empty before its turn."),
  public_id: z.string(),
  ticket_status: z.string().describe("The ticket's status, as the board keys it: what a running node waits on."),
  chosen: z.string().describe("The output an if or a switch went by: \"yes\", \"no\", an output's name or \"default\"."),
  reason: z.string(),
})

export const WorkflowSourceTicket = z.object({
  id: z.string(),
  public_id: z.string(),
  title: z.string(),
}).describe("The ticket an execution was launched from.")

export const WorkflowSourceSchedule = z.object({
  id: z.string(),
  name: z.string(),
  exists: z.boolean().describe("False once the schedule was deleted."),
}).describe("The schedule that launched an execution.")

export const WorkflowRun = z.object({
  id: z.string(),
  workflow: z.string(),
  name: z.string(),
  project: z.string(),
  project_name: z.string(),
  status: z.enum(["running", "done", "failed", "stopped"]),
  note: z.enum(["", "ticket-cancelled", "ticket-deleted", "answer-invalid", "model-failed"]).describe("Why it failed."),
  detail: z.string(),
  created: z.string(),
  ended: z.string(),
  nodes: z.array(WorkflowNode).describe("The graph as it was at the launch, each node with where it stands."),
  edges: z.array(WorkflowEdge),
  steps: z.array(WorkflowStep).describe("The same nodes, in the order they are reached."),
  ticket: WorkflowSourceTicket.optional().describe("Only when it was launched from a ticket."),
  schedule: WorkflowSourceSchedule.optional().describe("Only when a schedule launched it."),
})

export const Workflows = z.object({
  workflows: z.array(Workflow),
})
