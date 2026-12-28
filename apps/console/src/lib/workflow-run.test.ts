import assert from "node:assert/strict"
import { test } from "node:test"

import type { WorkflowStep } from "./types"
import { haltOf, progressOf, replayOf, standsOf, underWay } from "./workflow-run.ts"

const step = (node: string, more: Partial<WorkflowStep> = {}): WorkflowStep => ({
  node,
  title: node,
  type: "prompt",
  kind: "",
  status: "done",
  ticket: "",
  public_id: "",
  ticket_status: "",
  waits: "",
  seconds: null,
  cost: 0,
  chosen: "",
  reason: "",
  kept: false,
  ...more,
})

test("a step that waits for somebody is told from one at work, and from one in line", () => {
  assert.equal(standsOf({ status: "running", waits: "" }), "working")
  for (const waits of ["answer", "unblock", "review", "paused"] as const) assert.equal(standsOf({ status: "running", waits }), "person", waits)
  assert.equal(standsOf({ status: "running", waits: "turn" }), "queued")
  assert.equal(standsOf({ status: "stopped", waits: "" }), "stopped")
  assert.equal(standsOf({ status: "done", waits: "" }), "")
})

test("the progress leaves out the branch that was not taken", () => {
  const steps = [step("a"), step("b", { status: "skipped" }), step("c", { status: "running" }), step("d", { status: "pending" })]
  assert.deepEqual(progressOf(steps), { done: 1, count: 3 })
  assert.equal(underWay(steps)?.node, "c")
  assert.equal(underWay([step("a")]), undefined)
})

test("taking an execution up again says what runs twice, what follows, and what acts outside", () => {
  const steps = [
    step("a", { kind: "external", replays: ["a", "b", "c", "d"] }),
    step("b", { type: "if", replays: ["b", "c", "d"] }),
    step("c", { status: "failed", kind: "publication", replays: ["c"] }),
    step("d", { status: "skipped" }),
  ]
  const nodes = (some: WorkflowStep[]) => some.map(({ node }) => node)
  const halt = haltOf(steps)
  assert.equal(halt?.node, "c")
  const last = replayOf(steps, halt ?? {})
  assert.deepEqual([nodes(last.again), nodes(last.next), nodes(last.outside)], [["c"], [], ["c"]])
  const first = replayOf(steps, steps[0] ?? {})
  assert.deepEqual([nodes(first.again), nodes(first.next), nodes(first.outside)], [["a", "b", "c"], ["d"], ["a", "c"]])
  assert.equal(haltOf([step("a")]), undefined)
})
