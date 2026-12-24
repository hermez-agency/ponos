/** What a session is asked for ideas, and what its answer means: the half of `test_ideas.py` that keeps nothing. */

import { expect, test } from "vitest"

import {
  freshIdeas,
  GREEN,
  type Idea,
  ideaEstimate,
  ideaPrompt,
  ORANGE,
  parseIdeas,
  parseScores,
  type ProposedIdea,
  SCORE_BATCH,
  SCORE_CEILING_USD,
  scorePrompt,
  similarIdeas,
  toneOf,
} from "../src/index.ts"

const proposed = (title: string): ProposedIdea => ({ title, description: "", kind: "ticket", category: "", score: null, detail: {} })
const kept = (id: number, title: string, description = ""): Idea => ({
  ...proposed(title),
  id,
  description,
  batch: null,
  scope: "global",
  project: "",
  status: "proposed",
  ticket: "",
  created: "",
  cost_usd: null,
  created_at: "",
  decided_at: null,
  origin: "ponos",
  author: "",
  author_avatar: "",
  edited_by: "",
  edited_by_avatar: "",
  edited_at: null,
  changed_at: null,
})

test("an answer is read whatever wraps it", () => {
  const answer =
    'Sure!\n```json\n[{"title": "  Mode   sombre ", "kind": "project",' +
    ' "description": "un\\ndeux\\ntrois\\nquatre", "done": "ça marche"}, {"title": ""}, "rien"]\n```\nVoilà.'
  // A project's ideas are tickets, always; three lines at most.
  expect(parseIdeas(answer, "p")).toMatchObject([
    { title: "Mode sombre", kind: "ticket", description: "un\ndeux\ntrois", detail: { done: ["ça marche"] } },
  ])
  expect(parseIdeas(answer, "")[0]?.kind).toBe("project")
  expect(parseIdeas("no JSON here", "")).toEqual([])
})

test("two titles are one idea by their letters or by their words, and never for their opening", () => {
  expect(similarIdeas("Ajouter un mode sombre", "ajouter un mode sombre !")).toBe(true)
  expect(similarIdeas("Add a dark mode", "Add dark mode")).toBe(true)
  expect(similarIdeas("Mode sombre de la console", "La console en mode sombre")).toBe(true)
  expect(similarIdeas("Add a dark mode", "Add an export to CSV")).toBe(false)
  expect(similarIdeas("Export to CSV", "Export to PDF")).toBe(false)
  const { kept: left, dropped } = freshIdeas(["Exporter en CSV", "Exporter en CSV.", "Créer un mode sombre"].map(proposed), ["Créer un mode sombre"])
  expect(left.map(({ title }) => title)).toEqual(["Exporter en CSV"])
  expect(dropped).toHaveLength(2)
})

test("an idea is of one category, or of none rather than a guess", () => {
  const answer = [" UX ", "security", ["feature", "technical"], "marketing"].map((category) => ({ title: "x", category }))
  expect(parseIdeas(JSON.stringify(answer), "p").map(({ category }) => category)).toEqual(["ux", "security", "", ""])
})

test("a score is bounded by the grid, and nothing else is one", () => {
  const scores = [85, 150, -5, "72", 69.6, "high", true, [80], undefined]
  const answer = JSON.stringify(scores.map((score) => ({ title: "x", score, score_reason: "  Beaucoup   d'impact. " })))
  const found = parseIdeas(answer, "p")
  expect(found.map(({ score }) => score)).toEqual([85, 100, 0, 72, 70, null, null, null, null])
  expect(found[0]?.detail["score_reason"]).toBe("Beaucoup d'impact.")
})

test("only the scores asked for are read, and only numbers", () => {
  const answer =
    'Voilà : [{"id": 3, "score": 120, "score_reason": "Oui."}, {"id": "4", "score": "x"}, {"id": 9, "score": 50}, {"id": "5.", "score": 41}]'
  expect([...parseScores(answer, [3, 4, 5])]).toEqual([
    [3, { score: 100, reason: "Oui." }],
    [5, { score: 41, reason: "" }],
  ])
})

test("a score is green, orange or red by two thresholds", () => {
  expect([GREEN, ORANGE]).toEqual([70, 40])
  expect([0, 39, 40, 69, 70, 100, null].map(toneOf)).toEqual(["red", "red", "orange", "orange", "green", "green", ""])
})

test("a scoring prompt at its limits fits under the ceiling, and a huge one does not", () => {
  const candidates = Array.from({ length: SCORE_BATCH }, (_, index) => kept(index, `Idée ${index} ${"x".repeat(80)}`, "d".repeat(600)))
  const prompt = scorePrompt(candidates, {
    brief: "b".repeat(10_000),
    context: "c".repeat(10_000),
    tickets: Array.from({ length: 100 }, () => ["t".repeat(90), "ready"] as const),
    known: Array.from({ length: 400 }, () => "k".repeat(90)),
  })
  expect(ideaEstimate(prompt)).toBeLessThan(SCORE_CEILING_USD)
  expect(ideaEstimate("x".repeat(400_000))).toBeGreaterThan(SCORE_CEILING_USD)
})

test("the goals of the moment are read by both prompts, or left out", () => {
  const objectives = [
    { name: "Lancer la v1", criterion: "Dix clients payants", due: "2026-12-31" },
    { name: "Réduire la dette", criterion: "", due: "" },
  ]
  const one = [kept(1, "Un cache")]
  for (const asked of [ideaPrompt({ project: "Usine", objectives, count: 10 }), scorePrompt(one, { project: "Usine", objectives })]) {
    expect(asked).toContain("- Lancer la v1 (criterion: Dix clients payants; due: 2026-12-31)")
    expect(asked).toContain("- Réduire la dette\n")
  }
  expect(ideaPrompt({ project: "Usine", objectives: [], count: 10 })).toBe(ideaPrompt({ project: "Usine", count: 10 }))
  expect(scorePrompt(one, { objectives: [] })).not.toContain("Les caps du moment")

  const many = Array.from({ length: 100 }, (_, index) => ({ name: `Cap ${index} ${"x".repeat(80)}`, criterion: "", due: "" }))
  const [, section = ""] = ideaPrompt({ objectives: many, count: 10 }).split("# Les caps du moment\n\n")
  expect(section.split("\n\n")[0]?.trim().length).toBeLessThanOrEqual(2000)
  const scoring = scorePrompt(one, { objectives: many })
  expect([scoring.includes("- Cap 0 "), scoring.includes("- Cap 99 ")]).toEqual([true, false])
})
