/**
 * What a few pages read, put together from several tables — the readings of
 * `web/configuration.py` and `web/workflows.py`.
 */

import { bare, causeOf, FACT_LIMIT, Invalid, knownBlock, MEMORY_KINDS, STATUS, trim } from "@ponos/core"
import {
  duplicateWorkflow,
  endWorkflowRun,
  getTicket,
  getWorkflow,
  getWorkflowRun,
  lastOutcomes,
  latestRuns,
  type LibraryFile,
  listWorkflows,
  Memories,
  MEMORY_PROMPT_LIMIT,
  memoryFolder,
  nodeTitle,
  orderedNodes,
  outputLabel,
  projectKey,
  readSchedule,
  resumableAt,
  resumptionsOf,
  rewoundFrom,
  type RunHead,
  saveWorkflow,
  StoreError,
  type TicketRecord,
  type Workflow,
  type WorkflowNode,
  type WorkflowRun,
  workflowRunsOf,
  type WorkflowStep,
  workflowStepsOf,
} from "@ponos/db"

import { NotThere, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { touching } from "./touches.ts"

// -- what Ponos remembers -------------------------------------------------------

/** The memory files of the assistant, for a session opened in the workspace. */
export function assistantFolder({ config, machine }: PonosConsole): string {
  return memoryFolder(config.runner.workspace_root, machine)
}

export interface MemoriesAsked {
  /** "" for every scope, "global", or a project's id. */
  scope?: string
  kind?: string
  status?: string
  search?: string
}

export function memoriesView(console: PonosConsole, { scope = "", ...filter }: MemoriesAsked = {}) {
  const memories = new Memories(console.board)
  const names = new Map(console.projects().map(({ id, name }) => [id, name]))
  const which = scope ? { scope: scope === "global" ? "" : scope } : {}
  return {
    memories: memories.listing({ ...filter, ...which }).map((memory) => ({
      ...memory,
      scope_name: names.get(memory.scope) ?? memory.scope,
    })),
    kinds: MEMORY_KINDS,
    auto_accept: memories.autoAccept,
    importable: memories.importable(assistantFolder(console)).length,
    limit: FACT_LIMIT,
    capacity: MEMORY_PROMPT_LIMIT,
  }
}

/** The scope a memory is given: "" for everywhere, or a project's id. */
export function memoryScope(given: unknown): string {
  if (given === undefined || given === null || given === "global") return ""
  if (typeof given !== "string") throw new Invalid("a scope is “global” or a project")
  return projectKey(given)
}

/** Accept or refuse a proposal, or delete a memory; the memories left. */
export function decideMemory(console: PonosConsole, id: number, action: string) {
  const memories = new Memories(console.board)
  if (action === "accept") memories.accept(id)
  else if (action === "refuse") memories.refuse(id)
  else if (action === "delete") memories.delete(id)
  else throw new Invalid("say what to do with the memory: accept, refuse or delete")
  console.hub.publish("memory", { id })
  return memoriesView(console)
}

// -- the library ----------------------------------------------------------------

/** A file as the page reads it: no stored name, its path, its projects by name. */
export function libraryFileView(console: PonosConsole, { stored, ...file }: LibraryFile) {
  const names = new Map(console.projects().map(({ id, name }) => [id, name]))
  const path = console.library.pathOf({ stored })
  return { ...file, path, project_names: file.projects.map((id) => names.get(id) ?? id) }
}

export function libraryView(console: PonosConsole, asked: { project?: string; tag?: string; search?: string } = {}) {
  const { library } = console
  const { files: count, bytes: total } = library.used()
  return {
    files: library.listing(asked).map((file) => libraryFileView(console, file)),
    tags: library.tags(),
    count,
    total,
    max_mb: console.config.web.library_max_mb,
  }
}

// -- the workflows --------------------------------------------------------------

function summary({ id, status, created_at, ended_at }: RunHead) {
  return { id, status, created: created_at, ended: ended_at }
}

/** The schedules that launch a workflow, by its id, in the order of the board. */
function launchers({ pages }: PonosConsole) {
  const found = new Map<string, { id: string; name: string; active: boolean }[]>()
  for (const { page, name, active, workflow } of pages.query("schedules").map(readSchedule)) {
    if (workflow) found.set(workflow, [...(found.get(workflow) ?? []), { id: bare(page.id), name, active }])
  }
  return found
}

function workflowRow(console: PonosConsole, workflow: Workflow, runs: readonly RunHead[], schedules = launchers(console)) {
  const { id, name, project, graph, icon, color, description } = workflow
  const [last] = runs
  return {
    id,
    name,
    ...(icon && { icon }),
    ...(color && { color }),
    ...(description && { description }),
    project,
    project_name: console.projectName(project),
    ...graph,
    schedules: schedules.get(id) ?? [],
    ...(last && { last_run: summary(last) }),
    runs: runs.map(summary),
  }
}

/** How many executions a card of the list says at a glance. */
const AT_A_GLANCE = 8

export function workflowsView(console: PonosConsole) {
  const { board } = console
  const [runs, schedules] = [latestRuns(board, AT_A_GLANCE), launchers(console)]
  return { workflows: listWorkflows(board).map((one) => workflowRow(console, one, runs.get(one.id) ?? [], schedules)) }
}

export function workflowView(console: PonosConsole, id: string) {
  const found = getWorkflow(console.board, id)
  if (!found) throw new NotThere(`no workflow with id ${id}`)
  return workflowRow(console, found, workflowRunsOf(console.board, id, 20))
}

/** Create a workflow, "" for its id, or change one; what is not sent is kept. */
export function savedWorkflow(console: PonosConsole, id: string, given: Readonly<Record<string, unknown>>) {
  const { name, project, icon, color, description, nodes, edges } = given
  return touching(console, { kind: "workflow", action: id ? "modified" : "created", id: (made) => made.id }, () => {
    const saved = saveWorkflow(console.board, id, {
      ...(name !== undefined && { name: text(name) }),
      ...(project !== undefined && { project: text(project) }),
      ...(icon !== undefined && { icon: text(icon) }),
      ...(color !== undefined && { color: text(color) }),
      ...(description !== undefined && { description: text(description) }),
      ...(nodes !== undefined && { nodes }),
      ...(edges !== undefined && { edges }),
    })
    return workflowView(console, saved)
  })
}

export function duplicatedWorkflow(console: PonosConsole, id: string, name?: string) {
  return touching(console, { kind: "workflow", action: "created", id: (made) => made.id }, () =>
    workflowView(console, duplicateWorkflow(console.board, id, name)),
  )
}

/** The ticket or the schedule behind an execution, for its page to link back to. */
function launchedBy({ board, pages }: PonosConsole, run: WorkflowRun) {
  const ticket = run.ticket ? getTicket(board, run.ticket) : null
  const schedule = () => {
    try {
      return { id: run.schedule, name: trim(pages.page(run.schedule).title), exists: true }
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      // Deleted since: the history of its passes still names it, when it can.
      const passed = lastOutcomes(board, 1000).findLast((entry) => entry["run"] === run.id)
      return { id: run.schedule, name: String(passed?.["from"] ?? ""), exists: false }
    }
  }
  return {
    ...(ticket && { ticket: { id: ticket.id, public_id: publicId(ticket), title: ticket.title } }),
    ...(run.schedule && { schedule: schedule() }),
  }
}

function publicId({ prefix, number }: { prefix: string; number: number | null }): string {
  return number ? `${prefix}-${number}` : ""
}

/** Seconds from one moment to another, "" for now; null when it is not known when it began. */
function lasted(from: string, to: string): number | null {
  if (!from) return null
  return Math.max(0, Math.round(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 1000))
}

/** What holds a ticket under way, when it is not the work itself: somebody, or its turn. */
function waitsOf({ status, block }: TicketRecord) {
  if (status === STATUS.blocked) {
    const known = knownBlock(block)
    return known && causeOf(known).family === "question" ? "answer" : "unblock"
  }
  if (status === STATUS.review) return "review"
  if (status === STATUS.paused || status === STATUS.draft) return "paused"
  return status === STATUS.ready || status === STATUS.waiting ? "turn" : ""
}

/** A condition being asked is still pending in the database, which tells it by when it began. */
function standsAt(run: WorkflowRun, { status, started }: WorkflowStep) {
  if (status !== "running" && !(status === "pending" && started)) return status
  return run.status === "running" ? "running" : "stopped"
}

function stepView(board: PonosConsole["board"], run: WorkflowRun, node: WorkflowNode, step: WorkflowStep) {
  const ticket = step.made ? getTicket(board, bare(step.ticket)) : null
  const status = standsAt(run, step)
  const isUnderWay = status === "running" || status === "stopped"
  // An execution from before the steps kept their times: its ticket says when it was made.
  const [started, ended] = [step.started || (ticket?.created_at ?? ""), step.ended || (isUnderWay ? run.ended_at : "")]
  return {
    node: node.id,
    title: nodeTitle(node),
    type: node.type,
    kind: ticket?.kind || (typeof node["kind"] === "string" ? node["kind"] : ""),
    status,
    ticket: ticket?.id ?? "",
    public_id: ticket ? publicId(ticket) : "",
    ticket_status: ticket?.status ?? "",
    waits: ticket && status === "running" ? waitsOf(ticket) : "",
    seconds: ended || status === "running" ? lasted(started, ended) : null,
    cost: step.cost + (ticket?.cost ?? 0),
    chosen: node.type === "prompt" ? "" : outputLabel(node, step.output),
    reason: step.reason,
  }
}

/** An execution another is tied to, and the step the later of the two began again at. */
function tiedTo(run: WorkflowRun, node: string) {
  const at = run.graph.nodes.find(({ id }) => id === node)
  return { ...summary(run), node, title: at ? nodeTitle(at) : "" }
}

export function workflowRunView(console: PonosConsole, id: string) {
  const { board } = console
  const run = getWorkflowRun(board, id)
  if (!run) throw new NotThere(`no execution with id ${id}`)
  const [rows, resumable] = [workflowStepsOf(board, run.id), resumableAt(board, run)]
  const again = run.resumed ? rewoundFrom(run.graph, run.resumed.node) : null
  const steps = orderedNodes(run.graph).flatMap((node) => {
    const step = rows.get(node.id)
    if (!step) return []
    const kept = again !== null && !again.has(node.id) && step.status === "done"
    return [
      {
        ...stepView(board, run, node, step),
        kept,
        ...(resumable.includes(node.id) && { replays: [...rewoundFrom(run.graph, node.id)] }),
      },
    ]
  })
  const status = new Map(steps.map((step) => [step.node, step.status]))
  const before = run.resumed ? getWorkflowRun(board, run.resumed.run) : null
  const after = resumptionsOf(board, run)
  return {
    ...summary(run),
    workflow: run.workflow,
    name: run.name,
    project: run.project,
    project_name: console.projectName(run.project),
    note: run.note,
    detail: run.detail,
    seconds: lasted(run.created_at, run.ended_at) ?? 0,
    // What a step kept had cost is the other execution's.
    cost: steps.reduce((sum, step) => (step.kept ? sum : sum + step.cost), 0),
    nodes: run.graph.nodes.map((node) => {
      const stands = status.get(node.id) ?? "pending"
      // Once over, a node nobody reached is not waiting for anything, and none is at work.
      return stands === "stopped" || (stands === "pending" && run.status !== "running") ? node : { ...node, status: stands }
    }),
    edges: run.graph.edges,
    steps,
    ...launchedBy(console, run),
    ...(before && run.resumed && { resumed_from: tiedTo(before, run.resumed.node) }),
    ...(after.length > 0 && { resumed_by: after.map((one) => tiedTo(one, one.resumed?.node ?? "")) }),
  }
}

/** No further ticket is created; the one already made goes on, as any ticket. */
export function stoppedWorkflowRun(console: PonosConsole, id: string) {
  if (!getWorkflowRun(console.board, id)) throw new NotThere(`no execution with id ${id}`)
  if (!endWorkflowRun(console.board, id, "stopped")) throw new Invalid("this execution is already over")
  return workflowRunView(console, id)
}
