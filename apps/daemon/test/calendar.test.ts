/** What recurs falls at the same moment on both sides, the days the clocks change included. */

import { cadenceProblem, cronProblem, nextCron, nextOccurrence } from "@ponos/core"
import { expect, test, vi } from "vitest"

import { python } from "./python.ts"

/** Around a change of the clocks, the end of a short month, and an ordinary day. */
const DAYS = {
  "Europe/Paris": ["2026-03-28", "2026-03-29", "2026-10-24", "2026-10-25", "2026-02-27", "2026-12-31"],
  "Australia/Sydney": ["2026-04-04", "2026-04-05", "2026-10-03", "2026-10-04", "2027-01-30", "2026-08-11"],
}
const HOURS = ["00:00", "01:59", "02:30", "09:00", "15:35", "23:30"]
const CADENCES = [
  ...["Hourly", "Daily", "Weekly", "Monthly"].flatMap((cadence) => ["00:30", "02:30", "9h05", "9"].map((at) => ({ cadence, at, day: "" }))),
  ...["Monday", "sun", "someday"].map((day) => ({ cadence: "Weekly", at: "02:30", day })),
  ...["1", "29", "31", "32"].map((day) => ({ cadence: "Monthly", at: "09:00", day })),
  { cadence: "Yearly", at: "09:00", day: "" },
  { cadence: "Daily", at: "25:00", day: "" },
]
const LINES = ["0 * * * *", "30 2 * * *", "*/20 1-4 * * *", "0 9 * * 1-5", "0 9 13 * 5", "15 8 31 * *", "0 0 29 2 *", "0 12 * * 7", "0 0 31 2 *", "5/20 * * * *", "61 * * * *", "* * *"]

test.each(Object.entries(DAYS))("every cadence and every cron line, in %s", (zone, days) => {
  vi.stubEnv("TZ", zone)
  try {
    const moments = days.flatMap((day) => HOURS.map((hour) => new Date(`${day}T${hour}:00Z`)))
    const cases = moments.flatMap((after) => [...CADENCES.map((one) => ({ ...one, after })), ...LINES.map((cron) => ({ cron, after }))])
    const ours = cases.map((one) => ("cron" in one ? nextCron(one.cron, one.after) : nextOccurrence(one, one.after)))
    const asked = cases.map((one) => ({ ...one, after: one.after.toISOString().replace("Z", "+00:00") }))
    const theirs = python("calendar", asked) as (number | null)[]
    const apart = asked.flatMap((one, index) => {
      const mine = ours[index]?.toISOString() ?? null
      const other = theirs[index] ? new Date(theirs[index] * 1000).toISOString() : null
      return mine === other ? [] : [{ ...one, mine, other }]
    })
    expect(apart).toEqual([])
  } finally {
    vi.unstubAllEnvs()
  }
})

test("what nobody can read is said rather than guessed at", () => {
  expect(cadenceProblem({ cadence: "Weekly", at: "09:00", day: "someday" })).toContain("not a day of the week")
  expect(cadenceProblem({ cadence: "Daily", at: "25:00", day: "" })).toContain("not an hour")
  expect(cadenceProblem({ cadence: "monthly", at: "", day: "31" })).toBe("")
  expect([cronProblem("0 9 * * 1-5"), cronProblem("* * *")]).toEqual(["", expect.stringContaining("five fields")])
})
