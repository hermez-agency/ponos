/* Where a day of a conversation starts, and what its line says.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { dayName, dayStarts, hourOf } from "./days.ts"

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

test("a conversation that never left the day has no line of day", () => {
  assert.deepEqual(dayStarts([at(21, 9), at(21, 12), at(21, 23, 59)]), [false, false, false])
  assert.deepEqual(dayStarts([]), [])
})

test("over several days, a line opens the first message and each new day", () => {
  assert.deepEqual(dayStarts([at(19, 9), at(19, 10), at(21, 8), at(21, 9)]), [true, false, true, false])
})

test("a message without a time opens no day and stays in the one before it", () => {
  assert.deepEqual(dayStarts([0, at(20, 9), 0, at(21, 9)]), [false, true, false, true])
  assert.deepEqual(dayStarts([0, 0]), [false, false])
})

test("today, yesterday, then the date, with the year only when it is not this one", () => {
  const now = at(21, 15)
  assert.deepEqual(dayName(at(21, 0, 5), now, "en-GB"), { key: "Today" })
  assert.deepEqual(dayName(at(20, 23, 59), now, "en-GB"), { key: "Yesterday" })
  // The punctuation between the words is the platform's own.
  const date = (said: ReturnType<typeof dayName>) => ("date" in said ? said.date : "")
  assert.match(date(dayName(at(18, 10), now, "en-GB")), /^Friday,? 18 December$/)
  assert.match(date(dayName(at(18, 10), now, "fr-FR")), /^Vendredi,? 18 décembre$/)
  assert.match(date(dayName(new Date(2025, 0, 3).getTime(), now, "en-GB")), /^Friday,? 3 January,? 2025$/)
})

test("the hour, on twenty-four hours", () => {
  assert.equal(hourOf(at(21, 14, 5), "en-GB"), "14:05")
  assert.equal(hourOf(at(21, 9, 30), "fr-FR"), "09:30")
})
