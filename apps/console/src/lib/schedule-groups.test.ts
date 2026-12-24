/* The schedules by the moment they next fire, held to what the list says.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { beside, grouped, momentOf, walked } from "./schedule-groups.ts"

// A Wednesday, mid-morning, in the zone the test runs in.
const NOW = new Date(2026, 11, 16, 10, 0)
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour, 0).toISOString()

const row = (id: string, next: string, active = true) => ({ id, name: id, active, next })

test("today, this week, later and paused, by the next date", () => {
  assert.equal(momentOf(row("a", at(16, 18)), NOW), "today")
  // Due already: the next pass takes it.
  assert.equal(momentOf(row("b", at(15)), NOW), "today")
  assert.equal(momentOf(row("c", at(20, 23)), NOW), "week")
  // Monday is next week.
  assert.equal(momentOf(row("d", at(21)), NOW), "later")
  assert.equal(momentOf(row("e", ""), NOW), "later")
  assert.equal(momentOf(row("f", at(16), false), NOW), "paused")
})

test("each group has its next first, the empty ones are left out, and the walk follows them", () => {
  const groups = grouped(
    [row("late", ""), row("monthly", at(30)), row("evening", at(16, 20)), row("morning", at(16, 11)), row("off", "", false)],
    NOW
  )
  assert.deepEqual(
    groups.map((group) => [group.key, group.rows.map((one) => one.id)]),
    [
      ["today", ["morning", "evening"]],
      ["later", ["monthly", "late"]],
      ["paused", ["off"]],
    ]
  )
  const order = walked(groups)
  assert.deepEqual(order, ["morning", "evening", "monthly", "late", "off"])
  assert.equal(beside(order, "evening", 1), "monthly")
  assert.equal(beside(order, "morning", -1), "")
  assert.equal(beside(order, "off", 1), "")
  assert.equal(beside(order, "gone", 1), "")
})

test("on a Sunday the week ends tonight", () => {
  const sunday = new Date(2026, 11, 20, 10, 0)
  assert.equal(momentOf(row("a", at(20, 22)), sunday), "today")
  assert.equal(momentOf(row("b", at(21, 8)), sunday), "later")
})
