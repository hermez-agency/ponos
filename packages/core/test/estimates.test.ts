/** `test_estimates.py`: what a ticket is likely to cost and take, from the tickets that ran. */

import { expect, test } from "vitest"

import { type EndedRun, estimateTicket, paidTickets } from "../src/index.ts"

const START = Date.parse("2026-10-23T09:00:00Z")

function ran(ticket: string, { minutes = 5, ...said }: Partial<EndedRun> & { minutes?: number } = {}): EndedRun {
  const [started_at, ended_at] = [START, START + minutes * 60_000].map((at) => new Date(at).toISOString())
  const usual = { project: "Ponos", kind: "code", subtype: "bug", model: "opus", cost_usd: 1 }
  return { ticket, ...usual, started_at: started_at ?? "", ended_at: ended_at ?? "", ...said }
}

const COSTS = [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 10]
const bugs = COSTS.map((cost_usd, index) => ran(`t${index}`, { cost_usd, minutes: index + 1 }))
const bug = { project: "Ponos", kind: "code", subtype: "bug" }

test("a new bug is estimated from the ten bugs of its project", () => {
  expect(estimateTicket({ ...bug, model: "claude-opus-5-5" }, paidTickets(bugs))).toEqual({
    cost: 1.1,
    cost_high: 1.64,
    seconds: 330,
    seconds_high: 492,
    tickets: 10,
    basis: "subtype",
  })
})

test("fewer than five tickets alike make no estimate, nor does a ticket of no type", () => {
  expect(estimateTicket(bug, paidTickets(bugs.slice(0, 4)))).toBeNull()
  expect(estimateTicket({ ...bug, kind: "" }, paidTickets(bugs))).toBeNull()
})

test("an estimate falls back on the project and type, then on the type", () => {
  const runs = [0, 1, 2].flatMap((n) => [ran(`a${n}`), ran(`b${n}`, { subtype: "feature" })])
  expect(estimateTicket(bug, paidTickets(runs))?.basis).toBe("project")
  const more = [...runs, ...[0, 1, 2, 3].map((n) => ran(`c${n}`, { project: "Leadz" }))]
  expect(estimateTicket({ ...bug, project: "Leadz" }, paidTickets(more))).toMatchObject({ basis: "type", tickets: 10 })
  expect(estimateTicket({ project: "Leadz", kind: "writing" }, paidTickets(more))).toBeNull()
})

test("a ticket is its runs added up, and never its own precedent", () => {
  // The last of them taken twice; another, paid for by nobody, would count as free.
  const paid = paidTickets([...bugs, ran("t9", { cost_usd: 2, minutes: 20 }), ran("free", { cost_usd: null })])
  expect(paid.find(({ ticket }) => ticket === "t9")).toMatchObject({ cost: 12, seconds: 1800 })
  expect(paid.some(({ ticket }) => ticket === "free")).toBe(false)
  expect(estimateTicket({ ...bug, ticket: "t0" }, paid)?.tickets).toBe(9)
})

test("the model is compared only when the ticket names one", () => {
  expect(estimateTicket({ ...bug, model: "haiku" }, paidTickets(bugs))?.basis).toBe("project")
  expect(estimateTicket(bug, paidTickets(bugs))?.basis).toBe("subtype")
})
