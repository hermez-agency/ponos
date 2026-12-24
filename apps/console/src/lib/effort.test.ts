import assert from "node:assert/strict"
import { test } from "node:test"

import { EFFORTS, effortChoice, effortNote, effortSaid } from "./effort.ts"
import { EFFORT_FRENCH } from "./effort-french.ts"

test("every level has its words, in both languages", () => {
  for (const level of ["", ...EFFORTS]) assert.ok(EFFORT_FRENCH[effortChoice(level)], level)
  for (const level of EFFORTS) assert.ok(EFFORT_FRENCH[effortSaid(level)], level)
  assert.equal(effortSaid("later"), "later")
})

test("a level the model takes otherwise is said, and only then", () => {
  const cases: [string, string, RegExp | ""][] = [
    ["claude-haiku-4-5-20251001", "high", /no effort levels/],
    ["claude-sonnet-4-5", "max", /no effort levels/],
    ["claude-opus-4-6", "xhigh", /stops at high/],
    ["claude-opus-4-6", "high", ""],
    ["openai/gpt-5", "low", /may not take/],
    ["claude/opus", "high", ""],
    ["opus", "max", /most expensive/],
    ["opus", "xhigh", ""],
    ["", "low", ""],
    ["openai/gpt-5", "", ""],
  ]
  for (const [model, level, expected] of cases) {
    const note = effortNote(model, level)
    if (expected) assert.match(note, expected, `${model} ${level}`)
    else assert.equal(note, "", `${model} ${level}`)
    if (note) assert.ok(EFFORT_FRENCH[note], note)
  }
})
