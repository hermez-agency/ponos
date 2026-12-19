import assert from "node:assert/strict"
import { test } from "node:test"

import { startWith } from "./project-start.ts"

const shown = [
  { id: "a", edited: "2026-12-01T10:00:00Z" },
  { id: "b", edited: "2026-12-10T10:00:00Z" },
  { id: "c", created: "2026-12-05T10:00:00Z" },
]

test("the project looked at last comes back while it is in the list", () => {
  assert.equal(startWith(shown, "c"), "c")
})

test("a first visit, or a project gone, opens on the most recently active one", () => {
  assert.equal(startWith(shown, ""), "b")
  assert.equal(startWith(shown, "archived-since"), "b")
})

test("projects without a ticket keep the list's order, and no project is none", () => {
  assert.equal(startWith([{ id: "x" }, { id: "y" }], ""), "x")
  assert.equal(startWith([], "a"), "")
})
