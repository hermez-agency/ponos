/* The Pause menu's choices, as the server reads them.
 *
 *     npm test          (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { pausedTitle, sameDay, untilOf } from "./pause.ts"

test("each end is sent in the words `ponos schedule` reads", () => {
  assert.equal(untilOf("manual"), "")
  assert.equal(untilOf("hour"), "+1h")
  assert.equal(untilOf("tomorrow"), "tomorrow 9h")
})

test("a date picked in the browser leaves with its offset, and none picked is none", () => {
  const picked = "2026-12-01T09:00"
  assert.equal(untilOf("date", picked), new Date(picked).toISOString())
  assert.equal(untilOf("date", ""), "")
  assert.equal(untilOf("date", "not a date"), "")
})

test("the tab says the pause first, and only while it lasts", () => {
  assert.equal(pausedTitle("Tickets · Ponos", true), "⏸ Tickets · Ponos")
  assert.equal(pausedTitle("Tickets · Ponos", false), "Tickets · Ponos")
})

test("two moments of one day are the same day, midnight apart are not", () => {
  assert.ok(sameDay(new Date(2026, 10, 30, 1), new Date(2026, 10, 30, 23)))
  assert.ok(!sameDay(new Date(2026, 10, 30, 23, 59), new Date(2026, 11, 1, 0, 0)))
})
