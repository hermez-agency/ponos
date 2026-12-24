/** `test_journal.py`: a run and its steps, written as the session goes. */

import type { Step } from "@ponos/core"
import { expect, test } from "vitest"

import {
  endedRuns,
  endedRunsOf,
  getRun,
  guardBlocks,
  interrupted,
  listRuns,
  Run,
  runSteps,
  sessionModels,
  spans,
  stepAnchor,
} from "../src/index.ts"
import { board } from "./support.ts"

const TICKET = "ab".repeat(16)

/** Enough of `progress.describe` for the journal: it is ported with the sessions. */
function describe(payload: Record<string, unknown>): Step[] {
  const steps = payload["steps"]
  return Array.isArray(steps) ? steps : []
}

const said = (label: string): Step => ({ label, detail: "", said: true })
const tool = (label: string, detail: string): Step => ({ label, detail, said: false })

test("a run is written step by step and closed on what the ticket came to", () => {
  const on = board()
  const run = Run.start(on, { ticket: TICKET, title: "Un", session: "s1", log: "/logs/one.jsonl", model: "opus" }, { describe })
  run.event({ type: "system", subtype: "init", model: " claude-x " })
  run.event({ uuid: "u1", steps: [said("Je lis.")] })
  run.event({
    uuid: "u2",
    steps: [tool("Read", "/f")],
    message: { content: [{ type: "tool_use", id: "t1" }] },
  })
  expect(stepAnchor(on, run.id ?? 0, 2)).toBe("u2")
  run.event({ uuid: "u3", message: { content: [{ type: "tool_result", tool_use_id: "t1" }] } })
  run.event({ uuid: "u4", parent_tool_use_id: "t9", steps: [tool("Error", "raté")] })
  run.event({ type: "result", total_cost_usd: 1 })
  run.event({ type: "result", total_cost_usd: 0.5 })
  run.note(tool("Guard", "rm -rf"))
  run.end("done", { reason: "PR", report: "Fait." })
  run.end("failed")

  const [row] = listRuns(on, TICKET)
  expect(row).toMatchObject({ status: "done", reported: "claude-x", cost_usd: 1.5, log: "one.jsonl", steps: 4 })
  expect(getRun(on, run.id ?? 0)).toEqual(row)
  const page = runSteps(on, run.id ?? 0)
  expect(page.steps.map((step) => [step.label, step.detail, step.said, step.forkable])).toEqual([
    ["Je lis.", "", true, true],
    ["Read", "/f", false, true],
    ["Error", "raté", false, false],
    ["Guard", "rm -rf", false, false],
  ])
  // Anchored on the result of the call, not on the call.
  expect(stepAnchor(on, run.id ?? 0, 2)).toBe("u3")
  expect(endedRunsOf(on, TICKET)).toMatchObject([{ status: "done", report: "Fait." }])
  expect(sessionModels(on)).toEqual(new Map([["s1", "claude-x"]]))
  expect(endedRuns(on)).toMatchObject([{ ticket: TICKET, model: "claude-x" }])
  expect(guardBlocks(on, "")).toMatchObject([{ ticket: TICKET, text: "rm -rf" }])
})

test("a run is read a page at a time from its end", () => {
  const on = board()
  const run = Run.start(on, { ticket: TICKET }, { describe })
  for (let index = 1; index <= 450; index += 1) run.event({ steps: [tool("Read", `/f${index}`)] })
  const which = run.id ?? 0
  const positions = (options = {}) => {
    const { steps, more } = runSteps(on, which, options)
    return [steps[0]?.position, steps.at(-1)?.position, steps.length, more]
  }
  expect(positions()).toEqual([251, 450, 200, true])
  expect(positions({ before: 251 })).toEqual([51, 250, 200, true])
  expect(positions({ before: 51 })).toEqual([1, 50, 50, false])
  expect(positions({ after: 440 })).toEqual([441, 450, 10, true])
  expect(runSteps(on, which, { after: 450 })).toMatchObject({ steps: [], count: 450, more: false })
})

test("a run is carried on where it was left, and one closed is not reopened", () => {
  const on = board()
  const first = Run.start(on, { ticket: TICKET }, { describe })
  first.event({ steps: [said("un")] })
  first.event({ type: "result", total_cost_usd: 1 })
  const again = Run.resume(on, first.id ?? 0, { describe })
  again.event({ steps: [said("deux")] })
  again.event({ type: "result", total_cost_usd: 1 })
  expect([again.position, again.cost]).toEqual([2, 2])
  again.end("done")
  expect(Run.resume(on, first.id ?? 0, { describe }).open).toBe(false)
})

test("a journal that cannot be written says so once and never stops a ticket", () => {
  const on = board()
  const heard: string[] = []
  const run = Run.start(on, { ticket: TICKET }, { describe, say: (message) => heard.push(message) })
  on.client.exec("PRAGMA foreign_keys = OFF; DROP TABLE steps; DROP TABLE runs")
  run.event({ steps: [said("un")] })
  run.event({ steps: [said("deux")] })
  run.end("done")
  expect([run.open, heard.length]).toEqual([false, 1])
  expect(Run.start(on, { ticket: TICKET }, { describe }).open).toBe(false)
  expect([spans(on), interrupted(on, new Set())]).toEqual([new Map(), 0])
})

test("the runs a dead runner left open are closed on their last step, the live ones kept", () => {
  const on = board()
  const other = "cd".repeat(16)
  const dead = Run.start(on, { ticket: TICKET }, { describe })
  dead.event({ steps: [said("un")] })
  Run.start(on, { ticket: other }, { describe })
  expect(interrupted(on, new Set([other]))).toBe(1)
  expect(spans(on, TICKET).get(TICKET)).toMatchObject([{ status: "failed", code: "worktree.interrupted" }])
  expect(spans(on).get(other)).toMatchObject([{ end: null }])
})

test("a ticket's runs are found by every form of its id", () => {
  const on = board()
  Run.start(on, { ticket: TICKET }, { describe })
  const dashed = TICKET.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")
  for (const form of [TICKET, dashed, TICKET.slice(-8), `https://c.invalid/tickets/${TICKET}/`]) {
    expect(listRuns(on, form), form).toHaveLength(1)
  }
  expect(listRuns(on, "ffffffff")).toEqual([])
})
