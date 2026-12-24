/* A ticket's score, held to what it says.
 *
 *     pnpm test         (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { readScore, scoreColor } from "./priority.ts"

test("a score is drawn in info at 0, success at 25, gold at 50, warning at 75, destructive at 100", () => {
  assert.equal(scoreColor(0), "var(--info)")
  assert.equal(scoreColor(25), "var(--success)")
  assert.equal(scoreColor(50), "var(--chart-3)")
  assert.equal(scoreColor(75), "var(--warning)")
  assert.equal(scoreColor(100), "var(--destructive)")
})

test("a score between two stops is a mix of them, and one outside is the end it passed", () => {
  assert.equal(scoreColor(60), "color-mix(in oklch, var(--warning) 40%, var(--chart-3))")
  assert.equal(scoreColor(150), scoreColor(100))
  assert.equal(scoreColor(-5), scoreColor(0))
})

test("a typed score is a whole number from 0 to 100, nothing typed is none, anything else is refused", () => {
  assert.equal(readScore("75"), 75)
  assert.equal(readScore(" 0 "), 0)
  assert.equal(readScore(100), 100)
  assert.equal(readScore("62,6"), 63)
  assert.equal(readScore(""), null)
  assert.equal(readScore(undefined), null)
  assert.equal(readScore("101"), undefined)
  assert.equal(readScore("-1"), undefined)
  assert.equal(readScore("vite"), undefined)
})
