/**
 * What a few pages read, put together from several tables — the readings of
 * `web/configuration.py` and `web/workflows.py`.
 */

import { join } from "node:path"

import { bare, trim } from "@ponos/core"
import { claudeDir } from "@ponos/core/agent"
import {
  autoAccepts,
  FACT_LIMIT,
  getTicket,
  getWorkflow,
  getWorkflowRun,
  importableMemories,
  lastOutcomes,
  listMemories,
  listWorkflows,
  MEMORY_KINDS,
  MEMORY_PROMPT_LIMIT,
  nodeTitle,
  orderedNodes,
  outputLabel,
  StoreError,
  type Workflow,
  type WorkflowRun,
  workflowRunsOf,
  workflowStepsOf,
} from "@ponos/db"

import { NotThere } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

// -- what Ponos remembers -------------------------------------------------------

/** Where Claude Code keeps the memory of a session opened in the workspace. */
function memoryFolder({ config, machine }: PonosConsole): string {
  const mangled = config.runner.workspace_root.replace(/[^A-Za-z0-9]/g, "-")
  return join(claudeDir(machine), "projects", mangled, "memory")
}

export interface MemoriesAsked {
  /** "" for every scope, "global", or a project's id. */
  scope: string
  kind: string
  status: string
  search: string
}

export function memoriesView(console: PonosConsole, { scope, ...filter }: MemoriesAsked) {
  const { board } = console
  const names = new Map(console.projects().map(({ id, name }) => [id, name]))
  const which = scope ? { scope: scope === "global" ? "" : scope } : {}
  return {
    memories: listMemories(board, { ...filter, ...which }).map((memory) => ({
      ...memory,
      scope_name: names.get(memory.scope) ?? memory.scope,
    })),
    kinds: MEMORY_KINDS,
    auto_accept: autoAccepts(board),
    importable: importableMemories(board, memoryFolder(console)).length,
    limit: FACT_LIMIT,
    capacity: MEMORY_PROMPT_LIMIT,
  }
}

// -- the library ----------------------------------------------------------------

export function libraryView(console: PonosConsole, asked: { project: string; tag: string; search: string }) {
  const { library } = console
  const names = new Map(console.projects().map(({ id, name }) => [id, name]))
  const { files: count, bytes: total } = library.used()
  return {
    files: library.listing(asked).map(({ stored, ...file }) => ({
      ...file,
      path: library.pathOf({ stored }),
      project_names: file.projects.map((id) => names.get(id) ?? id),
    })),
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
