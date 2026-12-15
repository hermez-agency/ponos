import assert from "node:assert/strict"
import { test } from "node:test"

import { ACTIVITY_TYPES, familyOf, isActivityType, isFirstPage, sinceOf } from "./activity.ts"

test("a period starts that many days before now, in the server's own form", () => {
  const now = new Date("2026-12-14T12:00:00Z")
  assert.equal(sinceOf("day", now), "2026-12-13T12:00:00.000Z")
  assert.equal(sinceOf("week", now), "2026-12-07T12:00:00.000Z")
  assert.equal(sinceOf("month", now), "2026-11-14T12:00:00.000Z")
  assert.equal(sinceOf("", now), "")
  assert.equal(sinceOf("forever", now), "")
})

test("a kind of event is known by its dotted name, and has a family", () => {
  assert.ok(isActivityType("session.blocked"))
  assert.ok(!isActivityType("session.sleeping"))
  assert.equal(familyOf("vault.revoked"), "vault")
  assert.equal(new Set(ACTIVITY_TYPES).size, ACTIVITY_TYPES.length)
})

test("only the first page takes a new event in", () => {
  assert.ok(isFirstPage(undefined))
  assert.ok(isFirstPage({ page: "1" }))
  assert.ok(!isFirstPage({ page: 2 }))
})
