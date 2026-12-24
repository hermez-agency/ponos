/**
 * What a few pages read, put together from several tables — the readings of
 * `web/configuration.py` and `web/workflows.py`.
 */

import { bare, FACT_LIMIT, Invalid, MEMORY_KINDS, trim } from "@ponos/core"
import {
  getTicket,
  getWorkflow,
  getWorkflowRun,
  lastOutcomes,
  type LibraryFile,
  listWorkflows,
  Memories,
  MEMORY_PROMPT_LIMIT,
  memoryFolder,
  nodeTitle,
  orderedNodes,
  outputLabel,
  projectKey,
  saveWorkflow,
  StoreError,
  type Workflow,
  type WorkflowRun,
  workflowRunsOf,
  workflowStepsOf,
} from "@ponos/db"

import { NotThere, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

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

function summary({ id, status, created_at, ended_at }: WorkflowRun) {
  return { id, status, created: created_at, ended: ended_at }
}

function workflowRow(console: PonosConsole, { id, name, project, graph }: Workflow, [last]: readonly WorkflowRun[]) {
  const about = { id, name, project, project_name: console.projectName(project), ...graph }
  return { ...about, ...(last && { last_run: summary(last) }) }
}

export function workflowsView(console: PonosConsole) {
  const { board } = console
  return {
    workflows: listWorkflows(board).map((one) => workflowRow(console, one, workflowRunsOf(board, one.id, 1))),
  }
}

export function workflowView(console: PonosConsole, id: string) {
  const found = getWorkflow(console.board, id)
  if (!found) throw new NotThere(`no workflow with id ${id}`)
  const runs = workflowRunsOf(console.board, id, 20)
  return { ...workflowRow(console, found, runs), runs: runs.map(summary) }
}

/** Create a workflow, "" for its id, or change one; what is not sent is kept. */
export function savedWorkflow(console: PonosConsole, id: string, given: Readonly<Record<string, unknown>>) {
  const { name, project, nodes, edges } = given
  const saved = saveWorkflow(console.board, id, {
    ...(name !== undefined && { name: text(name) }),
    ...(project !== undefined && { project: text(project) }),
    ...(nodes !== undefined && { nodes }),
    ...(edges !== undefined && { edges }),
  })
  return workflowView(console, saved)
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

export function workflowRunView(console: PonosConsole, id: string) {
  const { board } = console
  const run = getWorkflowRun(board, id)
  if (!run) throw new NotThere(`no execution with id ${id}`)
  const steps = workflowStepsOf(board, run.id)
  const over = run.status !== "running"
  return {
    ...summary(run),
    workflow: run.workflow,
    name: run.name,
    project: run.project,
    project_name: console.projectName(run.project),
    note: run.note,
    detail: run.detail,
    nodes: run.graph.nodes.map((node) => {
      const status = steps.get(node.id)?.status ?? "pending"
      // Once over, a node nobody reached is not waiting for anything.
      return over && status === "pending" ? node : { ...node, status }
    }),
    edges: run.graph.edges,
    steps: orderedNodes(run.graph).map((node) => {
      const step = steps.get(node.id)
      const ticket = step?.made ? getTicket(board, bare(step.ticket)) : null
      return {
        node: node.id,
        title: nodeTitle(node),
        type: node.type,
        status: step?.status ?? "pending",
        ticket: ticket?.id ?? "",
        public_id: ticket ? publicId(ticket) : "",
        ticket_status: ticket?.status ?? "",
        chosen: node.type === "prompt" ? "" : outputLabel(node, step?.output ?? ""),
        reason: step?.reason ?? "",
      }
    }),
    ...launchedBy(console, run),
  }
}
