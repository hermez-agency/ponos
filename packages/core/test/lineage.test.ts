import { expect, test } from "vitest"

import { madeBySchedule, scheduleActivity } from "../src/index.ts"

const ticket = (id: string, title: string, created: string) => ({ id, title, created })

test("a ticket is a schedule's by what was kept of it, else by its title and its day", () => {
  const tickets = [
    ticket("aa-1", "Renamed since", "2026-03-01T09:00:00"),
    ticket("b", "Review — 2026-03-02", "2026-03-02T09:00:00"),
    ticket("c", "Review — 2026-03-02 14:00", "2026-03-03T00:10:00"),
    ticket("d", "Review — 2026-03-02", "2026-03-04T09:00:00"),
    ticket("e", "Review — 2026-02-31", "2026-03-03T09:00:00"),
    ticket("f", "Review — by hand", "2026-03-02T09:00:00"),
    ticket("g", "Review — 2026-03-02", ""),
    ticket("h", "Reviews — 2026-03-02", "2026-03-02T09:00:00"),
  ]
  expect(madeBySchedule("Review", tickets, ["aa1"]).map(({ id }) => id)).toEqual(["aa-1", "b", "c"])
  expect(madeBySchedule("", tickets, [])).toEqual([])
})

const NAME = "Whisper Desk — rattraper Wispr Flow"

function made(id: string, title: string, created: string, column: string, cost: number | null = null, duration: number | null = null) {
  return { id, short: id, public_id: "", title, url: "", status: column, column, created, cost, duration, pull_request: "" }
}

test("a schedule's page has its tickets, its passes and the figures over them", () => {
  const tickets = [
    made("t1", "Renamed by hand", "2026-10-05T07:00:00Z", "done", 1.5, 30),
    made("t2", "Also renamed", "2026-10-06T07:00:00Z", "failed", 0.5, 10),
    made("t3", `${NAME} — 2026-10-07`, "2026-10-07T07:00:00Z", "cancelled"),
    made("t4", "The last one", "2026-10-14T07:00:00Z", "running", 2),
    // A title of its, but a week away from the day it says: somebody's copy.
    made("t5", `${NAME} — 2026-09-01`, "2026-10-08T07:00:00Z", "done", 9),
    made("t6", "Somebody else's", "2026-10-07T07:00:00Z", "done", 4),
  ]
  const occurrences = [
    { at: "2026-10-13T07:00:00+00:00", outcome: "skipped", ticket: "", title: "", reason: "open" },
    { at: "2026-10-05T07:00:00+00:00", outcome: "born", ticket: "t1", title: "x", reason: "" },
  ]
  const found = scheduleActivity({ name: NAME, tickets, recorded: ["t1", "t2", "t4"], occurrences })
  expect(found.tickets.map(({ id, linked }) => [id, linked])).toEqual([
    ["t4", "recorded"],
    ["t3", "title"],
    ["t2", "recorded"],
    ["t1", "recorded"],
  ])
  expect(found).toMatchObject({ matched: 1, since: "2026-10-05T07:00:00+00:00" })
  expect(found.totals).toEqual({ tickets: 4, cost: 4, average_cost: 1.33, average_duration: 20, success: 0.3333 })
  expect(found.statuses.map(({ key, count }) => `${key} ${count}`)).toEqual(["cancelled 1", "done 1", "failed 1", "running 1"])
  expect(found.runs.map(({ outcome, ticket: id, inferred }) => [outcome, id, inferred])).toEqual([
    ["born", "t4", true],
    ["skipped", "", false],
    ["born", "t3", true],
    ["born", "t2", true],
    ["born", "t1", false],
  ])
  expect(found.runs.at(-1)?.column).toBe("done")
})

test("the weeks run from the first ticket to the last, with none left out", () => {
  const tickets = [
    made("t1", "a", "2026-09-29T10:00:00Z", "done", 1),
    made("t2", "b", "2026-10-01T10:00:00Z", "review", 2),
    made("t3", "c", "2026-10-15T10:00:00Z", "failed"),
  ]
  // Launched by its workflow: its own, without a pass each.
  const { runs, weeks } = scheduleActivity({ name: "", tickets, recorded: [], occurrences: [], launched: ["t1", "t2", "t3"] })
  expect(runs).toEqual([])
  expect(weeks).toEqual([
    { week: "2026-09-28", tickets: 2, done: 1, open: 1, cost: 3 },
    { week: "2026-10-05", tickets: 0, done: 0, open: 0, cost: 0 },
    { week: "2026-10-12", tickets: 1, done: 0, open: 0, cost: 0 },
  ])
})

test("a schedule that made nothing says so rather than dividing by zero", () => {
  const nothing = { tickets: 0, cost: 0, average_cost: null, average_duration: null, success: null }
  expect(scheduleActivity({ name: "Rien", tickets: [], recorded: [], occurrences: [] })).toEqual({
    tickets: [],
    runs: [],
    statuses: [],
    totals: nothing,
    weeks: [],
    since: "",
    matched: 0,
  })
})
