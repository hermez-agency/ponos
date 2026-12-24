/** `test_worktime.py`: the time a ticket really worked. */

import { expect, test } from "vitest"

import { type WorkedSpan, workTime } from "../src/index.ts"

const at = (clock: string) => `2026-10-14T${clock}+00:00`
const now = (clock: string) => new Date(at(clock))

function span(start: string, end: string | null, status: string | null = "done", { code = "", last = end ?? start } = {}): WorkedSpan {
  return { start: at(start), end: end && at(end), status, code, last: at(last) }
}

test("a ticket that works, waits for an answer and works again counts only the work", () => {
  const spans = [span("10:00:00", "10:10:00", "blocked", { code: "session.question" }), span("10:40:00", "10:45:00")]
  expect(workTime(spans, "review", now("12:00:00"))).toEqual({ work: 900, paused: 1800, sessions: 2, running: false, pause: "" })
})

test("the clock runs on a live run, and stops on a blocked one", () => {
  const live = [span("10:00:00", null, null, { last: "10:04:30" })]
  expect(workTime(live, "progress", now("10:05:00"))).toMatchObject({ running: true, work: 300, pause: "" })
  const stopped = [span("10:00:00", "10:05:00", "blocked", { code: "session.question" })]
  const waiting = { running: false, work: 300, pause: "question", paused: 1800 }
  expect(workTime(stopped, "blocked", now("10:35:00"))).toMatchObject(waiting)
  expect(workTime(stopped, "blocked", now("10:36:00"))).toMatchObject({ work: 300 })
})

test("review and the wait in ready are nobody's pause, and credit is one", () => {
  const once = span("10:00:00", "10:20:00")
  expect(workTime([once], "review", now("18:00:00"))).toMatchObject({ work: 1200, paused: 0, pause: "" })
  const again = [once, span("15:00:00", "15:10:00")]
  expect(workTime(again, "review", now("18:00:00"))).toMatchObject({ work: 1800, paused: 0 })
  const credit = [span("10:00:00", "10:20:00", "waiting")]
  expect(workTime(credit, "ready", now("11:20:00"))).toMatchObject({ pause: "credit", paused: 3600 })
  const crashed = [span("10:00:00", "10:20:00", "failed", { code: "runner.crashed" })]
  expect(workTime(crashed, "failed", now("10:30:00"))?.pause).toBe("blocked")
})

test("a run nobody closed stops at its last step, and an overlap counts once", () => {
  const killed = [span("10:00:00", null, null, { last: "10:07:00" })]
  for (const column of ["ready", "progress"]) {
    expect(workTime(killed, column, now("20:00:00")), column).toMatchObject({ work: 420, running: false })
  }
  const overlap = [span("10:00:00", "10:10:00"), span("10:05:00", "10:20:00")]
  expect(workTime(overlap, "review", now("11:00:00"))?.work).toBe(1200)
  expect(workTime([], "review")).toBeNull()
})
