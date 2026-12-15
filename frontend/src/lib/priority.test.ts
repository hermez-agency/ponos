/* A ticket's score, held to what it says.
 *
 *     npm test          (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { readScore, scoreTone } from "./priority.ts"

test("a score is drawn grey at 0, green at 25, amber at 50, orange at 75, red at 100 — the tokens", () => {
  assert.equal(scoreTone(0), "var(--muted-foreground)")
  assert.equal(scoreTone(25), "var(--success)")
  assert.equal(scoreTone(50), "var(--warning)")
  assert.equal(scoreTone(75), "var(--chart-1)")
  assert.equal(scoreTone(100), "var(--destructive)")
})

test("a score between two stops is a mix of them, and one outside is the end it passed", () => {
  assert.equal(scoreTone(60), "color-mix(in oklab, var(--chart-1) 40%, var(--warning))")
  assert.deepEqual(scoreTone(150), scoreTone(100))
  assert.deepEqual(scoreTone(-5), scoreTone(0))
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
