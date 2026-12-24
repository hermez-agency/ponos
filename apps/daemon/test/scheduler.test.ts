/**
 * The loop, over a board that moves under it: places, priorities, dates, chains, recurrences,
 * credit, the pause and what is asked by hand. What every case ends on is the same: nothing is
 * lost, and nothing is run twice.
 */

import { PROPERTIES } from "@ponos/core"
import { listTickets } from "@ponos/db"
import { expect, test } from "vitest"

import { serving, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"
import { becomes, held, inHours, opened, ran, statusOf, writing } from "./scheduler-support.ts"

test("a ticket made ready beside a long session starts at once, and never more than there are places", async () => {
  const at = opened({ play: held("Long", "Second", "Third") })
  const long = writing(at, "Long")
  const { scheduler } = serving(at)
  await becomes(at, long, "progress")
  const [second, third] = [writing(at, "Second", { priority: 90 }), writing(at, "Third", { priority: 10 })]
  await becomes(at, second, "progress")
  await until(() => scheduler.snapshot().queue.length === 1)
  expect(scheduler.snapshot()).toMatchObject({ width: 2, free: 0, queue: [{ ticket: third.id, why: "places" }] })
  expect(statusOf(at, third)).toBe("ready")
  at.go("Second")
  await becomes(at, third, "progress")
  expect([statusOf(at, long), statusOf(at, second)]).toEqual(["progress", "done"])
  at.go("Long")
  at.go("Third")
  await becomes(at, long, "done")
  await becomes(at, third, "done")
  expect(ran(at, long, second, third)).toEqual([1, 1, 1])
})

test("a project holds no more places than it may, and another's ticket goes past its own", async () => {
  const at = opened({ play: held("One", "Two", "Other"), runner: { max_concurrent: 3, max_concurrent_per_project: 1 } })
  // Only a repository is held: a text can be written beside any other.
  const [one, two] = [at.ticket("One", { priority: 90 }), at.ticket("Two", { priority: 80 })]
  const other = writing(at, "Other", { priority: 10 })
  const { scheduler } = serving(at)
  await becomes(at, one, "progress")
  await becomes(at, other, "progress")
  await until(() => scheduler.snapshot().queue.length === 1)
  expect(scheduler.snapshot()).toMatchObject({ projects: { Site: { busy: 1, limit: 1 } }, queue: [{ ticket: two.id, why: "project" }] })
  for (const name of ["One", "Two", "Other"]) at.go(name)
  await until(() => ran(at, two)[0] === 1)
})

test("a ticket with a date waits for it, and starts when it comes", async () => {
  const at = opened({ play: held("Dated") })
  const dated = writing(at, "Dated", { scheduled: inHours(2) })
  const { scheduler } = serving(at)
  await until(() => scheduler.snapshot().queue.length === 1)
  expect(scheduler.snapshot().queue).toMatchObject([{ ticket: dated.id, why: "date" }])
  expect(sessions(at)).toBe(0)
  at.go("Dated")
  at.set(dated, { scheduled: inHours(-1) })
  await becomes(at, dated, "done")
  expect(ran(at, dated)).toEqual([1])
})

test("a ticket after another starts once that one is done, and a third after a cancelled one asks", async () => {
  const at = opened({ play: held("First", "Then") })
  const first = writing(at, "First")
  const then = writing(at, "Then", { status: "waiting", after: [first.id], priority: 90 })
  const gone = writing(at, "Gone", { status: "cancelled" })
  const never = writing(at, "Never", { status: "waiting", after: [gone.id] })
  serving(at)
  await becomes(at, first, "progress")
  await becomes(at, never, "blocked")
  expect(at.now(never).block).toBe("ticket.after-cancelled")
  expect(statusOf(at, then)).toBe("waiting")
  at.go("Then")
  at.go("First")
  await becomes(at, then, "done")
  expect(ran(at, first, then, never)).toEqual([1, 1, 0])
})

test("a schedule that is due makes one ticket, run once, and says when the next is", async () => {
  const at = opened({ play: { writes: { "ANSWER.md": "The news.\n" }, answer: "RESULT: ok — read" } })
  const due = new Date(Date.now() - 60_000).toISOString()
  const daily = at.run.ledger.create("schedules", "Read the news", {
    [PROPERTIES.cadence]: "Daily",
    [PROPERTIES.at]: "08:00",
    [PROPERTIES.active]: true,
    [PROPERTIES.next_run]: due,
    [PROPERTIES.type]: "writing",
  })
  at.run.ledger.append(daily, "Read the news of the day.")
  serving(at)
  const born = () => listTickets(at.board).filter(({ title }) => title.startsWith("Read the news"))
  await until(() => born()[0]?.status === "done")
  await new Promise((next) => setTimeout(next, 2500))
  expect(born()).toHaveLength(1)
  expect(sessions(at)).toBe(1)
  expect(Date.parse(String(at.run.ledger.page(daily).properties[PROPERTIES.next_run]))).toBeGreaterThan(Date.now())
})
