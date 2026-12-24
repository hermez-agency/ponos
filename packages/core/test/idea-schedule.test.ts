/** When a pass of ideas falls due, and for whom: the half of `test_idea_schedule.py` that keeps nothing. */

import { expect, test } from "vitest"

import { type IdeaSettings, isCovered, nextPass, scheduleProblem, upcomingPasses } from "../src/index.ts"

const NOW = new Date("2026-10-21T10:30:00") // a Wednesday
const wanted = (given: Partial<IdeaSettings> = {}): IdeaSettings => ({
  ideas_schedule: "off",
  ideas_at: "09:00",
  ideas_day: "Monday",
  ideas_every_hours: 4,
  ideas_cron: "",
  ideas_scope: "all",
  ideas_projects: "",
  ...given,
})
const inHours = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)

test("every preset has its next moment, and off has none", () => {
  const next = (given: Partial<IdeaSettings>) => nextPass(wanted(given), NOW)
  expect(next({})).toBeNull()
  expect(next({ ideas_schedule: "every_4h" })).toEqual(inHours(4))
  expect(next({ ideas_schedule: "hours", ideas_every_hours: 7 })).toEqual(inHours(7))
  expect(next({ ideas_schedule: "daily" })).toEqual(new Date("2026-10-22T09:00:00"))
  expect(next({ ideas_schedule: "weekly", ideas_at: "08:15" })).toEqual(new Date("2026-10-26T08:15:00"))
  expect(next({ ideas_schedule: "cron", ideas_cron: "30 18 * * *" })).toEqual(new Date("2026-10-21T18:30:00"))
  expect(upcomingPasses(wanted({ ideas_schedule: "every_4h" }), NOW, inHours(13))).toEqual([0, 4, 8, 12].map(inHours))
})

test("a schedule that cannot fire is named", () => {
  expect(scheduleProblem(wanted())).toBe("")
  expect(scheduleProblem(wanted({ ideas_schedule: "daily", ideas_at: "9 o'clock" }))).toContain("not an hour")
  expect(scheduleProblem(wanted({ ideas_schedule: "cron", ideas_cron: "every day" }))).toContain("cron line")
  expect(scheduleProblem(wanted({ ideas_schedule: "weekly" }))).toBe("")
})

const covers = (settings: IdeaSettings, id: string, name: string, own: boolean | null = null, shelved = false) =>
  isCovered(settings, { id, name, own, shelved })

test("a project follows the file unless it says its own word, and an archived one is in no pass", () => {
  const [everyone, chosen] = [wanted(), wanted({ ideas_scope: "selected", ideas_projects: "aaa, Beta" })]
  expect(covers(everyone, "zzz", "Zeta")).toBe(true)
  expect(covers(everyone, "zzz", "Zeta", false)).toBe(false)
  expect(covers(chosen, "aaa", "Alpha")).toBe(true)
  expect(covers(chosen, "bbb", "beta")).toBe(true)
  expect(covers(chosen, "ccc", "Gamma")).toBe(false)
  expect(covers(chosen, "ccc", "Gamma", true)).toBe(true)
  expect(covers(everyone, "aaa", "Alpha", true, true)).toBe(false)
})
