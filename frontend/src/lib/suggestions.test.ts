/* The suggestions of an empty conversation, held to what they say.
 *
 *     npm test          (node --test, nothing to install)
 */
import assert from "node:assert/strict"
import { test } from "node:test"

import { BLANK, SUGGESTIONS, blankIn, runs } from "./suggestions.ts"

test("the six suggestions: three sentences to finish, three commands to run", () => {
  assert.equal(SUGGESTIONS.length, 6)
  assert.deepEqual(
    SUGGESTIONS.filter((one) => runs(one.line)).map((one) => one.line),
    [">status", ">list", ">doctor"]
  )
  for (const one of SUGGESTIONS.filter((one) => !runs(one.line))) assert.ok(one.line.includes(BLANK), one.label)
})

test("the caret lands on the first blank, selecting it", () => {
  assert.deepEqual(blankIn("Create a task in the project …: …"), [29, 30])
  assert.deepEqual(blankIn("Crée-moi une tâche dans le projet … : …"), [34, 35])
})

test("a sentence without a blank puts the caret at its end", () => {
  assert.deepEqual(blankIn("Hello"), [5, 5])
})
