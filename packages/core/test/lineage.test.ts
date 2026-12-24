import { expect, test } from "vitest"

import { madeBySchedule } from "../src/index.ts"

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
