/**
 * The workflows, a graph of prompts, and the executions launched from it — the console's
 * half of `workflows.py`: read, written, launched and stopped. The daemon advances them.
 *
 * **There is no second engine**: a prompt node is an ordinary ticket, created when its turn
 * comes. What is kept here is what the board cannot say: which node is which ticket, which
 * way a condition went and why, and the graph as it was at the launch — a workflow edited
 * afterwards changes nothing of what is running.
 */

import { randomUUID } from "node:crypto"

import { casefold, flat, head, Invalid, lines, PROJECTLESS_ID, said, trim } from "@ponos/core"
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { NotFound } from "./errors.ts"
import { record } from "./json.ts"
import { workflowRuns, workflows, workflowSteps } from "./schema.ts"

const LONGEST_NAME = 120
const LONGEST_TEXT = 20_000
const MOST_NODES = 20
/** Where an if or a switch goes when nothing else was chosen, and a prompt always. */
const [OTHERWISE, NEXT] = ["default", "next"]

export type WorkflowNode = Record<string, unknown> & { id: string; type: string }
export type WorkflowEdge = Record<string, unknown> & { id: string; source: string; target: string }
export interface Graph {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

export type Workflow = Omit<typeof workflows.$inferSelect, "graph"> & { graph: Graph }
export type WorkflowRun = Omit<typeof workflowRuns.$inferSelect, "graph" | "given"> & { graph: Graph }
export type WorkflowStep = Omit<typeof workflowSteps.$inferSelect, "run">

function objects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.flatMap((one) => (typeof one === "object" && one ? [{ ...one }] : [])) : []
}

function graphOf(text: string): Graph {
  const { nodes, edges } = record(text) ?? {}
  return {
    nodes: objects(nodes).map((node) => ({ ...node, id: said(node["id"]), type: said(node["type"]) })),
    edges: objects(edges).map((edge) => ({
      ...edge,
      id: said(edge["id"]),
      source: said(edge["source"]),
      target: said(edge["target"]),
    })),
  }
}

/** What a node is called: its title, or the first line of its text. */
export function nodeTitle(node: WorkflowNode): string {
  const title = node.type === "prompt" ? trim(said(node["title"])) : ""
  return head(title || (lines(trim(said(node["text"])))[0] ?? "") || "Untitled", LONGEST_NAME)
}

/** The name a switch gives one of its outputs, the output itself when it has none. */
export function outputLabel(node: WorkflowNode, output: string): string {
  const named = objects(node["outputs"]).find((one) => one["id"] === output)
  return node.type === "switch" && named ? said(named["label"]) : output
}

/** The nodes, each after every node leading to it. A graph that loops was never launched. */
export function orderedNodes({ nodes, edges }: Graph): WorkflowNode[] {
  const waiting = new Map(nodes.map((node) => [node.id, edges.filter((edge) => edge.target === node.id).length]))
  const ready = nodes.filter((node) => waiting.get(node.id) === 0)
  for (const { id } of ready) {
    for (const { target } of edges.filter((edge) => edge.source === id)) {
      const left = (waiting.get(target) ?? 0) - 1
      waiting.set(target, left)
      if (left === 0) ready.push(...nodes.filter((node) => node.id === target))
    }
  }
  return ready
}

export function listWorkflows(board: Database): Workflow[] {
  const rows = board.read((orm) => orm.select().from(workflows).orderBy(asc(workflows.name)).all())
  return rows.map((row) => ({ ...row, graph: graphOf(row.graph) }))
}

export function getWorkflow(board: Database, id: string): Workflow | null {
  const row = board.read((orm) => orm.select().from(workflows).where(eq(workflows.id, id)).get())
  return row ? { ...row, graph: graphOf(row.graph) } : null
}

function runOf({ given: _given, graph, ...row }: typeof workflowRuns.$inferSelect): WorkflowRun {
  return { ...row, graph: graphOf(graph) }
}

export function getWorkflowRun(board: Database, id: string): WorkflowRun | null {
  const row = board.read((orm) => orm.select().from(workflowRuns).where(eq(workflowRuns.id, id)).get())
  return row ? runOf(row) : null
}

/** The executions of one workflow, the latest first. */
export function workflowRunsOf(board: Database, workflow: string, limit = 50): WorkflowRun[] {
  const rows = board.read((orm) =>
    orm
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.workflow, workflow))
      .orderBy(desc(workflowRuns.created_at), desc(sql`rowid`))
      .limit(limit)
      .all(),
  )
  return rows.map(runOf)
}

/** The executions a schedule launched that are still going. */
export function goingRunsOf(board: Database, schedule: string): WorkflowRun[] {
  const which = and(eq(workflowRuns.schedule, schedule.replaceAll("-", "")), eq(workflowRuns.status, "running"))
  return board.read((orm) => orm.select().from(workflowRuns).where(which).all()).map(runOf)
}

/** Where each node of an execution stands, by node. */
export function workflowStepsOf(board: Database, run: string): Map<string, WorkflowStep> {
  const rows = board.read((orm) => orm.select().from(workflowSteps).where(eq(workflowSteps.run, run)).all())
  return new Map(rows.map(({ run: _run, ...step }) => [step.node, step]))
}

// -- the graph as it is written ----------------------------------------------

const newId = () => randomUUID().replaceAll("-", "")

function outputsOf(node: WorkflowNode): string[] {
  if (node.type === "if") return ["yes", "no"]
  return node.type === "switch" ? [...objects(node["outputs"]).map((one) => said(one["id"])), OTHERWISE] : [NEXT]
}

function writtenNode(raw: unknown, seen: Set<string>): WorkflowNode {
  const [given] = objects([raw])
  const type = given?.["type"]
  if (!given || (type !== "prompt" && type !== "if" && type !== "switch")) {
    throw new Invalid("a node is a prompt, an if or a switch")
  }
  const id = trim(said(given["id"]))
  if (!id || seen.has(id)) throw new Invalid("every node needs an id of its own")
  seen.add(id)
  const node: WorkflowNode = { id, type, text: head(said(given["text"]), LONGEST_TEXT) }
  if (type === "prompt") node["title"] = head(said(given["title"]), LONGEST_NAME)
  if (type === "switch") {
    node["outputs"] = objects(given["outputs"])
      .map((one) => ({ id: said(one["id"]), label: head(said(one["label"]), LONGEST_NAME) }))
      .filter((one) => one.id !== "" && one.id !== OTHERWISE)
      .slice(0, MOST_NODES)
  }
  const [{ x, y } = {}] = objects([given["position"]])
  if (typeof x === "number" && typeof y === "number") node["position"] = { x, y }
  return node
}

/**
 * The graph as it is kept: only what the view writes, and never a status. A link to a node
 * that is not there is dropped, as the view does.
 */
export function readGraph(nodes: unknown, edges: unknown): Graph {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    throw new Invalid("a workflow is a list of nodes and a list of links")
  }
  if (nodes.length > MOST_NODES) throw new Invalid(`a workflow holds at most ${MOST_NODES} nodes`)
  const seen = new Set<string>()
  const kept = nodes.map((node) => writtenNode(node, seen))
  const links = objects(edges.slice(0, MOST_NODES * MOST_NODES))
    .map((edge) => ({
      id: said(edge["id"]) || newId().slice(0, 8),
      source: said(edge["source"]),
      target: said(edge["target"]),
      output: said(edge["output"]),
    }))
    .filter((edge) => seen.has(edge.source) && seen.has(edge.target))
  return { nodes: kept, edges: links }
}

/** Throws, saying the first thing that keeps this graph from being launched. */
export function checkGraph(graph: Graph): void {
  const { nodes, edges } = graph
  if (nodes.length === 0) throw new Invalid("the workflow has no node")
  if (nodes.length > MOST_NODES) throw new Invalid(`a workflow holds at most ${MOST_NODES} nodes`)
  for (const node of nodes) {
    if (!trim(said(node["text"]))) throw new Invalid(`the node “${nodeTitle(node)}” has no text`)
    if (node.type !== "switch") continue
    const labels = objects(node["outputs"]).map((one) => casefold(trim(said(one["label"]))))
    if (labels.length === 0 || labels.includes("") || new Set(labels).size < labels.length) {
      throw new Invalid(`the outputs of the switch “${nodeTitle(node)}” need names, all different`)
    }
  }
  const taken = new Set<string>()
  for (const edge of edges) {
    const source = nodes.find((node) => node.id === edge.source)
    const [output, key] = [said(edge["output"]), JSON.stringify([edge.source, edge["output"]])]
    if (!source || !outputsOf(source).includes(output) || taken.has(key)) {
      throw new Invalid(`the node “${source ? nodeTitle(source) : edge.source}” has a link from no output of its own`)
    }
    taken.add(key)
  }
  const found = new Set(orderedNodes(graph))
  const looping = nodes.find((node) => !found.has(node))
  if (looping) throw new Invalid(`the workflow loops, through “${nodeTitle(looping)}”`)
  const starts = nodes.filter((node) => !edges.some((edge) => edge.target === node.id))
  if (starts.length > 1) {
    const names = starts.map((node) => `“${nodeTitle(node)}”`).join(", ")
    throw new Invalid(`the workflow needs a single first node: ${names} are linked from nothing`)
  }
}

// -- writing -----------------------------------------------------------------

const noWorkflow = (id: string) => new NotFound(`no workflow with id ${id}`)

/** Create a workflow, "" for its id, or change one; its id. What is not said is kept. */
export function saveWorkflow(
  board: Database,
  id: string,
  given: { name?: string; project?: string; nodes?: unknown; edges?: unknown },
): string {
  const held = id ? getWorkflow(board, id) : null
  if (id && !held) throw noWorkflow(id)
  const { nodes = held?.graph.nodes ?? [], edges = held?.graph.edges ?? [] } = given
  const graph = JSON.stringify(readGraph(nodes, edges))
  const name = head(flat(given.name ?? held?.name ?? ""), LONGEST_NAME)
  if (!name) throw new Invalid("a workflow needs a name")
  const project = trim(given.project ?? held?.project ?? "").replaceAll("-", "") || PROJECTLESS_ID
  const [row, now] = [{ name, project, graph }, stamp()]
  if (held) {
    const changed = board.write((orm) =>
      orm.update(workflows).set({ ...row, edited_at: now }).where(eq(workflows.id, id)).run(),
    )
    if (!changed.changes) throw noWorkflow(id)
    return id
  }
  const made = newId()
  board.write((orm) => orm.insert(workflows).values({ id: made, ...row, created_at: now, edited_at: now }).run())
  return made
}

/** Remove a workflow and its executions; their tickets stay. */
export function deleteWorkflow(board: Database, id: string): Workflow {
  const found = getWorkflow(board, id)
  if (!found) throw noWorkflow(id)
  board.write((orm) => {
    const its = eq(workflowRuns.workflow, id)
    if (orm.select().from(workflowRuns).where(and(its, eq(workflowRuns.status, "running"))).get()) {
      throw new Invalid("an execution of this workflow is running: stop it first")
    }
    const runs = orm.select({ id: workflowRuns.id }).from(workflowRuns).where(its)
    orm.delete(workflowSteps).where(inArray(workflowSteps.run, runs)).run()
    orm.delete(workflowRuns).where(its).run()
    orm.delete(workflows).where(eq(workflows.id, id)).run()
  })
  return found
}

/**
 * An execution of the workflow as it is now, for the daemon to advance. `schedule` or `ticket`
 * is what launched it, and `given` what the nodes no prompt comes before are handed, by name.
 */
export function launchWorkflow(
  board: Database,
  id: string,
  {
    schedule = "",
    ticket = "",
    given = [],
  }: { schedule?: string; ticket?: string; given?: readonly (readonly [string, string])[] } = {},
): { id: string; name: string } {
  const found = getWorkflow(board, id)
  if (!found) throw noWorkflow(id)
  checkGraph(found.graph)
  const { name, project, graph } = found
  const run = newId()
  board.write((orm) => {
    orm
      .insert(workflowRuns)
      .values({
        id: run,
        workflow: id,
        name,
        project,
        graph: JSON.stringify(graph),
        status: "running",
        created_at: stamp(),
        schedule: schedule.replaceAll("-", ""),
        ticket: ticket.replaceAll("-", ""),
        given: JSON.stringify(given),
      })
      .run()
    for (const node of graph.nodes) orm.insert(workflowSteps).values({ run, node: node.id }).run()
  })
  return { id: run, name }
}

/** End an execution that is still going — false when it already was over. */
export function endWorkflowRun(board: Database, id: string, status: "done" | "failed" | "stopped"): boolean {
  const going = and(eq(workflowRuns.id, id), eq(workflowRuns.status, "running"))
  const ended = { status, note: "", detail: "", ended_at: stamp() }
  return board.write((orm) => Number(orm.update(workflowRuns).set(ended).where(going).run().changes) > 0)
}
