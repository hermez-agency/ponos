/** What comes back on its own: one ticket for a moment, or why there was none — `tests/test_recurrence.py`. */

import { type Property, PROPERTIES } from "@ponos/core"
import { createTicket, deleteWorkflow, endWorkflowRun, getTicket, goingRunsOf, listTickets, occurrencesOf, readSchedule, saveWorkflow, SHELVED, upcomingOf } from "@ponos/db"
import { expect, test } from "vitest"

import { secondAttempt } from "../src/attempts.ts"
import { goalOf } from "../src/goals.ts"
import { bornOfSchedules, launchSchedule } from "../src/recurrence.ts"
import { bench, type BenchOptions } from "./bench.ts"

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()

function scene(values: Partial<Record<Property, string | string[] | boolean | number>> = {}, options: BenchOptions = {}) {
  const at = bench(options)
  const said = { cadence: "Daily", at: "09:00", active: true, next_run: ago(72), type: "code", ...values }
  const named = Object.fromEntries(Object.entries(said).map(([key, value]) => [PROPERTIES[key as Property], value]))
  const { ledger } = at.run
  const id = ledger.create("schedules", "Upkeep", named)
  ledger.append(id, "Update the dependencies.")
  const schedule = () => readSchedule(ledger.page(id))
  return { ...at, id, schedule, born: () => listTickets(at.board), due: (hours = 1) => at.run.ledger.pages.update(id, { [PROPERTIES.next_run]: ago(hours) }) }
}

test("three days off make one ticket, and the next moment is ahead", () => {
  const at = scene({ effort: "high", priority: 80, subtype: "bug" })
  expect(bornOfSchedules(at.run)).toHaveLength(1)
  expect(bornOfSchedules(at.run)).toEqual([])
  const [ticket] = at.born()
  expect(ticket).toMatchObject({ status: "ready", kind: "code", effort: "high", priority: 80 })
  expect(ticket?.title).toMatch(/^Upkeep — \d{4}-\d\d-\d\d$/)
  expect(getTicket(at.board, ticket?.id ?? "")?.mission).toContain("Update the dependencies.")
  expect(at.schedule().next?.getTime()).toBeGreaterThan(Date.now())
  expect(at.schedule().lastTicket).toBe(ticket?.id)
})

test("two runners on the same late moment make one ticket", () => {
  const at = scene()
  const other = at.make()
  bornOfSchedules(at.run)
  // As the second had read it, before the first wrote.
  at.due()
  bornOfSchedules(other)
  expect(at.born()).toHaveLength(1)
})

test("an occurrence still open holds the next, and one blocked or deleted does not", () => {
  const at = scene()
  bornOfSchedules(at.run)
  const [first] = at.born()
  at.due()
  expect(bornOfSchedules(at.run)).toEqual([])
  expect(at.said.join("\n")).toContain("still open")
  if (first) at.set(first, { status: "blocked" })
  at.due(2)
  expect(bornOfSchedules(at.run)).toHaveLength(1)
})

test("one written this minute waits for its first moment; one that is off or unreadable makes nothing", () => {
  const fresh = scene({ next_run: "" })
  expect(bornOfSchedules(fresh.run)).toEqual([])
  expect(fresh.schedule().next?.getTime()).toBeGreaterThan(Date.now())
  for (const values of [{ active: false }, { cadence: "Yearly" }]) expect(bornOfSchedules(scene(values).run)).toEqual([])
})

test("a dry run says what would be born, and writes nowhere", () => {
  const at = scene({}, { dryRun: true })
  const before = at.schedule().next
  expect(bornOfSchedules(at.run)).toEqual([])
  expect(at.said.join("\n")).toContain("would create a ticket")
  expect([at.born(), at.schedule().next]).toEqual([[], before])
})

test("neither Fable nor the highest effort is a schedule's to give", () => {
  const at = scene({ model: "fable", effort: "max" })
  bornOfSchedules(at.run)
  const [ticket] = at.born()
  expect(ticket?.model).not.toContain("fable")
  expect(ticket?.effort).not.toBe("max")
})

test("launched by hand it makes one now, paused or not, and leaves its next moment alone", () => {
  const at = scene({ active: false, next_run: new Date(Date.now() + 3_600_000).toISOString() })
  const { next } = at.schedule()
  launchSchedule(at.run, at.id)
  expect(at.born()).toHaveLength(1)
  expect(at.schedule().next).toEqual(next)
  expect(at.schedule().last).not.toBeNull()
  expect(() => launchSchedule(at.run, "nothing")).toThrow("no schedule")
})

test("what the schedule carries, its tickets carry: a prompt, a validation, a goal that still stands", () => {
  const at = scene({ on: "Tell the team.", validation: "forced" })
  const { ledger } = at.run
  const [goal, over] = [ledger.create("goals", "Ship it", { Status: "Active" }), ledger.create("goals", "Shipped", { Status: "Atteint" })]
  for (const [hours, one] of [[2, goal], [1, over]] as const) {
    ledger.pages.update(at.id, { [PROPERTIES.goal]: [one], [PROPERTIES.next_run]: ago(hours) })
    bornOfSchedules(at.run)
    for (const made of at.born()) at.set(made, { status: "done" })
  }
  const carried = { on_change: "Tell the team.", validation: "forced" }
  expect(at.born()).toMatchObject([carried, carried])
  expect(at.born().map((one) => one.goal).toSorted()).toEqual(["", goal])
})

test("an archived project lets its schedules go by, and starts them again once it is back", () => {
  const at = scene()
  at.run.ledger.pages.update(at.id, { [PROPERTIES.project]: [at.site] })
  at.run.ledger.pages.update(at.site, { [SHELVED]: true })
  expect(bornOfSchedules(at.run)).toEqual([])
  expect(at.schedule().next?.getTime()).toBeGreaterThan(Date.now())
  at.run.ledger.pages.update(at.site, { [SHELVED]: false })
  at.due()
  expect(bornOfSchedules(at.run)).toHaveLength(1)
  expect(occurrencesOf(at.board, at.id).map(({ outcome }) => outcome).toSorted()).toEqual(["born", "skipped"])
})

test("a schedule of a workflow launches it, waits for its execution, and says when it was deleted", () => {
  const at = scene()
  const workflow = saveWorkflow(at.board, "", { name: "Watch", nodes: [{ id: "a", type: "prompt", text: "Look." }] })
  at.run.ledger.pages.update(at.id, { [PROPERTIES.workflow]: workflow })
  expect(bornOfSchedules(at.run)).toHaveLength(1)
  expect([at.born(), goingRunsOf(at.board, at.id).length]).toEqual([[], 1])
  at.due()
  expect(bornOfSchedules(at.run)).toEqual([])
  for (const { id } of goingRunsOf(at.board, at.id)) endWorkflowRun(at.board, id, "done")
  deleteWorkflow(at.board, workflow)
  at.due(2)
  expect(bornOfSchedules(at.run)).toEqual([])
  expect(at.said.join("\n")).toContain("its workflow was deleted")
})

test("a list shows the moment to come, never one that is past", () => {
  const now = new Date()
  const late = scene().schedule()
  expect(upcomingOf(late, now)).toEqual(now)
  expect(upcomingOf({ ...late, active: false }, now)).toBeNull()
  expect(upcomingOf({ ...late, problem: "no cadence" }, now)).toBeNull()
})

test("a goal still worked toward goes with its tickets, and one that is over does not", () => {
  const at = bench()
  const { ledger } = at.run
  const goal = ledger.create("goals", "Ship it", { Status: "Active" })
  const over = ledger.create("goals", "Shipped", { Status: "Atteint" })
  expect([goalOf(ledger, goal).name, goalOf(ledger, over).name, goalOf(ledger, "gone").name, goalOf(ledger, "").name]).toEqual(["Ship it", "", "", ""])
})

test("a ticket asking two attempts gets one sibling, which makes none", () => {
  const { board, run } = bench()
  const twice = createTicket(board, "Try it", { status: "ready", attempts: 2, mission: "x", effort: "high" })
  expect(secondAttempt(board, run.ledger, twice)).not.toBe("")
  const twins = listTickets(board).flatMap(({ id }) => (id === twice.id ? [] : (getTicket(board, id) ?? [])))
  expect(twins).toMatchObject([{ status: "ready", mission: "x", twin: twice.id, attempts: 1, effort: "high" }])
  expect([twice, ...twins].map((one) => secondAttempt(board, run.ledger, one))).toEqual(["", ""])
  expect(listTickets(board)).toHaveLength(2)
})

