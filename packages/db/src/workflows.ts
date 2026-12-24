/**
 * The workflows, a graph of prompts, and the executions launched from it — the reading half
 * of `workflows.py`.
 *
 * **There is no second engine**: a prompt node is an ordinary ticket, created when its turn
 * comes. What is kept here is what the board cannot say: which node is which ticket, which
 * way a condition went and why, and the graph as it was at the launch — a workflow edited
 * afterwards changes nothing of what is running.
 */

import { head, lines, said, trim } from "@ponos/core"
import { asc, desc, eq, sql } from "drizzle-orm"

import type { Database } from "./database.ts"
import { record } from "./json.ts"
import { workflowRuns, workflows, workflowSteps } from "./schema.ts"

const LONGEST_NAME = 120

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

/** Where each node of an execution stands, by node. */
export function workflowStepsOf(board: Database, run: string): Map<string, WorkflowStep> {
  const rows = board.read((orm) => orm.select().from(workflowSteps).where(eq(workflowSteps.run, run)).all())
  return new Map(rows.map(({ run: _run, ...step }) => [step.node, step]))
}
