/** What is written of a status that moved: the half of `test_transitions.py` that runs nothing. */

import { expect, test } from "vitest"

import {
  abandonTransitions,
  adoptStatus,
  type Database,
  endTransition,
  observeStatus,
  pendingTransitions,
  requeueTransition,
  startTransition,
  transitionsOf,
  watchOnly,
} from "../src/index.ts"
import { board } from "./support.ts"

const seen = (on: Database, status: string, ticket = "t1", deepest = 3) => observeStatus(on, ticket, status, { title: "A", deepest })

test("a status is a change only from the second time it is seen, and only once", () => {
  const on = board()
  expect([seen(on, "ready"), seen(on, "ready")]).toEqual([null, null])
  expect(seen(on, "done")).toMatchObject({ ticket: "t1", old: "ready", new: "done", state: "pending", depth: 0 })
  expect(seen(on, "done"), "already the starting point").toBeNull()
  expect(pendingTransitions(on, 10).map((row) => [row.old, row.new])).toEqual([["ready", "done"]])
  // One that loses its prompt is forgotten: the day it gets one again is a first sight.
  watchOnly(on, new Set())
  expect(seen(on, "blocked")).toBeNull()
})

test("what an execution moved is a starting point, and what it created is one generation down, for good", () => {
  const on = board()
  seen(on, "ready")
  adoptStatus(on, "t1", "done")
  adoptStatus(on, "born", "ready", 1)
  expect(seen(on, "done")).toBeNull()
  // Its generation is kept while it carries no prompt.
  watchOnly(on, new Set(["t1"]))
  expect(seen(on, "progress", "born")).toMatchObject({ depth: 1, old: "ready" })
  expect(seen(on, "done", "born", 0)).toBeNull()
  expect(transitionsOf(on, "born")[0]).toMatchObject({ state: "skipped", result: expect.stringContaining("deeper") })
})

test("a change is taken once, and one a dead run left open is closed and never run again", () => {
  const on = board()
  seen(on, "ready")
  const id = seen(on, "done")?.id ?? 0
  expect([startTransition(on, id), startTransition(on, id)]).toEqual([true, false])
  abandonTransitions(on, 60)
  expect(transitionsOf(on, "t1")[0]?.state, "it may still be going").toBe("running")
  abandonTransitions(on, -5)
  expect(transitionsOf(on, "t1")).toMatchObject([{ state: "failed", result: expect.stringContaining("interrupted") }])
  expect(pendingTransitions(on, 10)).toEqual([])
})

test("one that never started for want of credit is still to be run, and one that ended says what it cost", () => {
  const on = board()
  seen(on, "ready")
  const id = seen(on, "done")?.id ?? 0
  startTransition(on, id)
  requeueTransition(on, id)
  expect(startTransition(on, id)).toBe(true)
  endTransition(on, id, "ok", { result: "x".repeat(900), cost_usd: 0.12, seconds: 3, session: "s" })
  const [row] = transitionsOf(on, "t1")
  expect(row).toMatchObject({ state: "ok", cost_usd: 0.12, session: "s" })
  expect(row?.result).toHaveLength(600)
})
