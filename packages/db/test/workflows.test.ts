/** `test_workflows.py`: the graph, its limits, and what stops an execution. What a model answers comes with the sessions. */

import { expect, test } from "vitest"

import {
  checkGraph,
  deleteWorkflow,
  endWorkflowRun,
  getWorkflowRun,
  launchWorkflow,
  readGraph,
  saveWorkflow,
  workflowStepsOf,
} from "../src/index.ts"
import { board } from "./support.ts"

const node = (id: string, more: object = {}) => ({ id, type: "prompt", text: "Do it.", ...more })
const link = (source: string, target: string) => ({ source, target, output: "next" })
const checking = (nodes: object[], edges: object[] = []) => () => checkGraph(readGraph(nodes, edges))

test("a workflow that loops, is too big or has two starts is not launched", () => {
  expect(checking([node("a"), node("b"), node("c")], [link("a", "b"), link("b", "c"), link("c", "b")])).toThrow("loops")
  expect(checking(Array.from({ length: 21 }, (_, index) => node(String(index))))).toThrow("at most")
  expect(checking([node("a"), node("b")])).toThrow("single first node")
  expect(checking([])).toThrow("no node")
  expect(checking([node("a", { text: " " })])).toThrow("no text")
  expect(checking([node("s", { type: "switch", outputs: [{ id: "x", label: "" }] })])).toThrow("need names")
  expect(checking([node("a"), node("b")], [link("a", "b")])).not.toThrow()
})

test("a saved graph keeps no status, no link to nowhere and no other type of node", () => {
  expect(readGraph([node("a", { status: "done" })], [link("a", "gone")])).toEqual({
    nodes: [{ id: "a", type: "prompt", text: "Do it.", title: "" }],
    edges: [],
  })
  expect(() => readGraph([node("a", { type: "http" })], [])).toThrow()
})

test("an execution ends once, and keeps the graph it was launched with", () => {
  const on = board()
  const saved = saveWorkflow(on, "", { name: "Once", nodes: [node("a")], edges: [] })
  const run = launchWorkflow(on, saved)
  expect(() => deleteWorkflow(on, saved), "a workflow running is not deleted").toThrow("stop it first")
  expect(endWorkflowRun(on, run.id, "stopped")).toBe(true)
  expect(endWorkflowRun(on, run.id, "done")).toBe(false)
  expect(workflowStepsOf(on, run.id).get("a")?.status).toBe("pending")

  saveWorkflow(on, saved, { name: "Once", nodes: [node("a", { text: "Else." })], edges: [] })
  expect(getWorkflowRun(on, run.id)).toMatchObject({ status: "stopped", graph: { nodes: [{ text: "Do it." }] } })
  deleteWorkflow(on, saved)
  expect(getWorkflowRun(on, run.id)).toBeNull()
})
