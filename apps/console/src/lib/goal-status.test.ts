/* A goal's status is said in the reader's language, and a board's own word is left alone. */
import assert from "node:assert/strict"
import { test } from "node:test"

import { goalStatus } from "./goal-status.ts"

test("the runner's own words are said in English on an English console", () => {
  assert.equal(goalStatus("actif", "en"), "active")
  assert.equal(goalStatus("Abandonné", "en"), "given up")
})

test("and in French on a French one, whichever the board wrote", () => {
  assert.equal(goalStatus("actif", "fr"), "actif")
  assert.equal(goalStatus("active", "fr"), "actif")
})

test("a word the board made up stays as it is", () => {
  assert.equal(goalStatus("Quarterly", "en"), "Quarterly")
  assert.equal(goalStatus("", "en"), "")
})
