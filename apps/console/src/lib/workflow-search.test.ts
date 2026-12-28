/* What a search over the workflows keeps, held to what it says. */

import assert from "node:assert/strict"
import { test } from "node:test"

import { filtering, keeps } from "./workflow-search.ts"

const LETTER = {
  name: "Lettre d’été",
  description: "Du brouillon à l’envoi",
  project: "f00d",
  project_name: "Rédaction",
  nodes: [{ title: "Relire à voix haute" }, {}],
}
/** One from before the descriptions. */
const OLD = { name: "Release notes", project: "beef", project_name: "Ponos", nodes: [] }

test("a workflow is found by its name, its description, its project or a step, whatever the accents and the order", () => {
  for (const q of ["ete lettre", "BROUILLON", "redaction", "voix haute", "  "]) assert.ok(keeps(LETTER, { q }), q)
  assert.ok(!keeps(LETTER, { q: "lettre hiver" }), "every word has to be there")
  assert.ok(keeps(OLD, { q: "notes" }))
  assert.ok(!keeps(OLD, { q: "undefined" }))
})

test("a project keeps its own workflows, with the words when there are some", () => {
  assert.deepEqual([LETTER, OLD].filter((one) => keeps(one, { project: "beef" })), [OLD])
  assert.ok(!keeps(OLD, { project: "beef", q: "lettre" }))
  assert.ok(keeps(OLD, {}) && keeps(OLD))
})

test("a search is on once it asks for something", () => {
  assert.ok(!filtering() && !filtering({ q: " ", project: "" }))
  assert.ok(filtering({ q: "a" }) && filtering({ project: "beef" }))
})
