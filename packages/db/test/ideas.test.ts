/** The ideas kept and what was decided about them: the half of `test_ideas.py` that is the board's. */

import type { ProposedIdea } from "@ponos/core"
import { expect, test } from "vitest"

import {
  decideIdea,
  editIdea,
  everyIdea,
  forgetIdeas,
  getIdea,
  ideasSpent,
  knownIdeas,
  lastDecided,
  lastPass,
  listIdeas,
  plannedPass,
  planPass,
  recordIdeas,
  recordPass,
  scoredIdea,
  scoringIdea,
  unscoredIdeas,
  writeIdea,
} from "../src/index.ts"
import { board } from "./support.ts"

const idea = (title: string, more: Partial<ProposedIdea> = {}): ProposedIdea => {
  return { title, description: "", kind: "ticket", category: "", score: null, detail: {}, ...more }
}

test("a batch is written with its share of the cost, even when it found nothing", () => {
  const on = board()
  const { batch, ideas } = recordIdeas(on, { project: "aa-bb", model: "haiku", cost: 0.02, ideas: [idea("One", { detail: { where: "src" } }), idea("Two")] })
  expect(ideas).toMatchObject([
    { title: "One", batch, project: "aabb", scope: "project", cost_usd: 0.01, detail: { where: "src" }, origin: "ponos" },
    { title: "Two" },
  ])
  recordIdeas(on, { project: "aabb", model: "haiku", cost: 0.03, ideas: [], error: "nothing new" })
  expect(ideasSpent(on, "aabb")).toEqual({ batches: 2, cost: 0.05 })
  expect(ideasSpent(on, "")).toEqual({ batches: 0, cost: 0 })
})

test("an idea is kept, thrown and reopened, and none is ever deleted for it", () => {
  const on = board()
  const { ideas } = recordIdeas(on, { project: "p", model: "", cost: null, ideas: [idea("One"), idea("Two"), idea("Three")] })
  const [one, two] = ideas.map(({ id }) => id)
  if (!one || !two) throw new Error("nothing kept")
  decideIdea(on, one, "discarded")
  decideIdea(on, two, "ticket", { ticket: "t" })
  expect(listIdeas(on, "p").map(({ title }) => title)).toEqual(["Three"])
  expect(knownIdeas(on, "p")).toEqual(["One", "Two", "Three"])
  expect(lastDecided(on)?.title).toBe("Two")
  // Taken back, the draft it became stays named.
  expect(decideIdea(on, two, "proposed")).toMatchObject({ status: "proposed", ticket: "t", decided_at: null })
  expect(() => decideIdea(on, 99, "kept")).toThrow("no idea 99")
  expect(everyIdea(on, "p")).toHaveLength(3)
  expect(forgetIdeas(on, "p")).toBe(3)
  expect(everyIdea(on)).toEqual([])
})

test("one written by hand is signed, and rewording it keeps its category and its author", () => {
  const on = board()
  const written = writeIdea(on, { project: "p", title: " Un   cache ", category: "technical" }, { name: "Ana", avatar: "a.png" })
  expect(written).toMatchObject({ title: "Un cache", category: "technical", origin: "manual", author: "Ana", score: null, cost_usd: null })
  expect(writeIdea(on, { project: "", title: "Autre", category: "tout", kind: "project" })).toMatchObject({ category: "", kind: "project", scope: "global" })
  const reworded = editIdea(on, written.id, { title: "Un cache, enfin", description: "" }, { name: "Bo", avatar: "" })
  expect(reworded).toMatchObject({ category: "technical", author: "Ana", edited_by: "Bo" })
  expect(editIdea(on, written.id, { title: "Un cache", description: "", category: "" }).category).toBe("")
  expect(() => writeIdea(on, { project: "p", title: "  " })).toThrow("needs a title")
})

test("an idea without a score is waited for only while it is worth one, and a score clears the error", () => {
  const on = board()
  const { ideas } = recordIdeas(on, { project: "p", model: "", cost: null, ideas: [idea("A", { score: 85 }), idea("B"), idea("C")] })
  const [, b, c] = ideas.map(({ id }) => id)
  if (!b || !c) throw new Error("nothing kept")
  expect(unscoredIdeas(on, "p").map(({ title }) => title)).toEqual(["B", "C"])
  decideIdea(on, c, "discarded")
  expect(unscoredIdeas(on).map(({ title }) => title)).toEqual(["B"])
  scoringIdea(on, b)
  expect(getIdea(on, b).detail["scoring"]).toBeTruthy()
  expect(scoredIdea(on, b, null, { error: "no claude" })).toMatchObject({ score: null, detail: { score_error: "no claude" } })
  expect(scoredIdea(on, b, 60, { reason: "Good." })).toMatchObject({ score: 60, detail: { score_reason: "Good." } })
  expect(getIdea(on, b).detail).toEqual({ score_reason: "Good." })
})

test("the next pass is kept with the keys it was drawn from, and the last one with what it stepped over", () => {
  const on = board()
  expect([plannedPass(on), lastPass(on)]).toEqual([null, null])
  const at = new Date("2026-10-21T14:30:00")
  planPass(on, "keys", at)
  expect(plannedPass(on)).toEqual({ signature: "keys", at })
  planPass(on, "keys", null)
  expect(plannedPass(on)).toBeNull()
  const pass = { at: "2026-10-21T14:30", found: 3, cost_usd: 0.02, projects: 1, skipped: { Beta: "3 new ideas" }, error: "" }
  recordPass(on, { ...pass, found: 0 })
  recordPass(on, pass)
  expect(lastPass(on)).toEqual(pass)
})
