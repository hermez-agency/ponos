/* The context of the first connection: assembled from four answers, never over another one unseen. */
import assert from "node:assert/strict"
import { test } from "node:test"

import { answered, assemble, clash, NO_ANSWERS, NO_DRAFT, unsaved } from "./standing-context.ts"

const headings = { who: "Who I am", tools: "My tools", manner: "How to work", never: "Never" }

test("the answers become Markdown under their headings, and an empty one is left out", () => {
  const answers = { ...NO_ANSWERS, who: "  A baker. ", never: "- Pay anything\n- Write to a customer\n" }
  assert.equal(assemble(answers, headings), "## Who I am\n\nA baker.\n\n## Never\n\n- Pay anything\n- Write to a customer")
  assert.equal(assemble(NO_ANSWERS, headings), "")
  assert.ok(answered(answers))
  assert.ok(!answered({ ...NO_ANSWERS, tools: " \n" }), "blanks are no answer")
})

test("a text started from another one than what is saved now is a clash", () => {
  assert.equal(clash(NO_DRAFT, "already there"), false, "nothing was written: the saved text is shown")
  const written = { ...NO_DRAFT, text: "mine" }
  assert.equal(clash(written, ""), false, "written over nothing")
  assert.equal(clash(written, "theirs"), true)
  assert.equal(clash({ ...written, base: "theirs" }, "theirs\n"), false, "started from it")
  assert.equal(clash(written, "mine"), false, "the same text replaces nothing")
})

test("only a text that differs from the saved one is unsaved", () => {
  assert.equal(unsaved(NO_DRAFT, "saved"), false)
  assert.equal(unsaved({ ...NO_DRAFT, text: "saved\n" }, "saved"), false)
  assert.equal(unsaved({ ...NO_DRAFT, text: "more" }, "saved"), true)
})
