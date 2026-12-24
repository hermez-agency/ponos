import { expect, test } from "vitest"

import { Invalid, localStamp, minuteStamp, parseLater, writtenLater } from "../src/index.ts"

// tests/test_later.py, whose moment this is: a Friday, at 16:10 here.
const NOW = new Date(2026, 10, 20, 16, 10)
const at = (text: string) => parseLater(text, NOW)
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

test("an iso moment is read as written, and a bare one as an hour of this machine", () => {
  expect(at("2026-11-21T09:00+01:00")).toEqual(new Date("2026-11-21T08:00:00Z"))
  expect(at("2026-11-21 09:00")).toEqual(new Date(2026, 10, 21, 9))
})

test("an offset counts from now", () => {
  expect(at("+2h")).toEqual(later(120))
  expect(at("+30m")).toEqual(later(30))
  expect(at("+2d")).toEqual(later(2 * 1440))
  expect(at("+3j"), "in French too").toEqual(later(3 * 1440))
  expect(at("+1w")).toEqual(later(7 * 1440))
})

test("a day said in words is that day in the morning, or at the hour given", () => {
  expect(at("demain")).toEqual(new Date(2026, 10, 21, 9))
  expect(at("demain 14h30")).toEqual(new Date(2026, 10, 21, 14, 30))
  expect(at("Tomorrow at 7:05")).toEqual(new Date(2026, 10, 21, 7, 5))
  expect(at("après-demain 18h")).toEqual(new Date(2026, 10, 22, 18))
  // The next one, never today: a Friday's « vendredi » is a week away.
  expect(at("lundi 9h")).toEqual(new Date(2026, 10, 23, 9))
  expect(at("next monday")).toEqual(new Date(2026, 10, 23, 9))
  expect(at("vendredi")).toEqual(new Date(2026, 10, 27, 9))
})

test("an hour alone is today, until it has passed", () => {
  expect(at("18h")).toEqual(new Date(2026, 10, 20, 18))
  expect(at("9h"), "9 this morning has passed").toEqual(new Date(2026, 10, 21, 9))
})

test("what names no moment is none", () => {
  for (const said of ["", "bientôt", "demain soir tard", "25h", "+2y", "lundi 9h99", `+${"9".repeat(30)}w`]) {
    expect(at(said), said).toBeNull()
  }
})

test("a ticket carries a moment to come and nothing else", () => {
  expect(writtenLater("", NOW), "empty removes the date").toBe("")
  expect(writtenLater("+2h", NOW)).toBe(localStamp(later(120), "minutes"))
  expect(() => writtenLater("bientôt", NOW)).toThrow(/unreadable/)
  expect(() => writtenLater("bientôt", NOW)).toThrow(Invalid)
  expect(() => writtenLater("2026-11-20 09:00", NOW)).toThrow(/already passed/)
})

test("a moment keeps the offset it was written with", () => {
  expect(writtenLater("2030-01-02T09:00:30+05:30", NOW)).toBe("2030-01-02T09:00+05:30")
  expect(writtenLater("2030-01-02T09:00Z", NOW)).toBe("2030-01-02T09:00+00:00")
  expect(writtenLater("2030-01-02 09:00-0330", NOW)).toBe("2030-01-02T09:00-03:30")
  expect(writtenLater("2030-01-02", NOW)).toBe(localStamp(new Date(2030, 0, 2), "minutes"))
})

test("a date the board holds is said to the minute, under its own offset", () => {
  expect(minuteStamp("2040-01-02T09:00:59+05:30")).toBe("2040-01-02T09:00+05:30")
  expect(minuteStamp("2040-01-02T09:00:00Z")).toBe("2040-01-02T09:00+00:00")
  for (const none of ["", null, "bientôt"]) expect(minuteStamp(none)).toBe("")
})
