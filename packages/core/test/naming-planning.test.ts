/** The rules of `test_naming.py` and `test_planning.py`. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "vitest"

import {
  approvedPlan,
  clippedPlan,
  firstWords,
  hasReported,
  isApproved,
  namedTitle,
  namingPrompt,
  pendingPlan,
  proposedPlan,
  proposePlan,
  type Spoken,
  TITLE_LIMIT,
  unprefixed,
  Voice,
  writtenPlan,
} from "../src/index.ts"

const ME = "runner"
const said = (text: string, author = "person"): Spoken => ({ id: "", text, author, discussion: "" })

function report(plan = "1. Écrire FAKE.md\n\n2. Le tester", language = "fr"): string {
  const voice = new Voice(language)
  return `${voice.verdict("blocked", voice.say("plan-done"))}\n${voice.say("plan-ask")} → x\n\n${voice.say("plan-heading")}\n\n${plan}`
}

const pending = (...answers: string[]) => pendingPlan([said(report(), ME), ...answers.map((text) => said(text))], ME)

test("a title loses the name of its project when a separator follows, as the card shows it", () => {
  const cases = JSON.parse(readFileSync(join(import.meta.dirname, "../../../tests/titles.json"), "utf8")) as {
    project: string
    title: string
    shown: string
  }[]
  expect(cases.length).toBeGreaterThan(5)
  for (const { project, title, shown } of cases) expect(unprefixed(title, project)).toBe(shown)
})

test("the title is the last line the naming session said, bared of its marks", () => {
  expect(namedTitle("Voici un titre :\n\n**« Réparer le bandeau blanc. »**\n")).toBe("Réparer le bandeau blanc")
  expect(namedTitle("- 1. Retirer le shader ;")).toBe("Retirer le shader")
  expect([namedTitle(""), namedTitle(" \n ")]).toEqual(["", ""])
  expect(namingPrompt(" Le bandeau reste blanc. ")).toMatch(/name of the project.*Le bandeau reste blanc\.\n$/s)
})

test("without a session, the title is the first line that says something, cut on a word", () => {
  const body = "## Ce qu'il faut faire\n---\nRetirer le shader du bandeau de la console, il coûte 12 % de CPU pour rien."
  expect(firstWords(body)).toBe("Retirer le shader du bandeau de la console, il coûte 12 %…")
  expect(firstWords("## Ce qu'il faut faire\n## Comment on saura\n")).toBe("")
  expect(firstWords("x".repeat(80))).toBe(`${"x".repeat(TITLE_LIMIT)}…`)
})

test("a plan is read between its tags, and back from under its heading in either language", () => {
  expect(writtenPlan("Je lis.\n<plan>\n1. Écrire\n\n2. Tester\n</plan>\nRESULT: blocked — écrire")).toBe("1. Écrire\n\n2. Tester")
  expect(writtenPlan("RESULT: blocked — pas clair")).toBe("")
  expect(proposedPlan(report())).toBe("1. Écrire FAKE.md\n\n2. Le tester")
  expect(proposedPlan(report("Étape", "en"))).toBe("Étape")
  expect(proposedPlan("🙋 Bloqué — rien\nUne question ?")).toBe("")
})

test("a yes under the plan approves it, whatever road it came by", () => {
  const clicked = "Répondu depuis la console.\nDécision : oui, vas-y.\nOui — vas-y avec ce que tu as proposé."
  const relayed = "Répondu depuis Telegram par Ada.\nOui — vas-y avec ce que tu as proposé."
  for (const yes of ["oui", "OK, mais sans la migration", "yes", relayed, clicked]) {
    expect(isApproved(pending(yes) ?? { plan: "", answer: "" }), yes).toBe(true)
  }
  for (const other of [["non"], ["Ajoute une étape de migration"], []]) {
    const found = pending(...other)
    expect(found?.plan).toMatch(/^1\. Écrire FAKE\.md/)
    expect(isApproved(found ?? { plan: "", answer: "oui" })).toBe(false)
  }
})

test("only the last report can wait on a plan", () => {
  const later = said("🙋 Bloqué — autre chose\nUne autre question ?", ME)
  expect(pendingPlan([said(report(), ME), said("oui"), later], ME)).toBeNull()
  expect(pendingPlan([], ME)).toBeNull()
  expect([hasReported([said("une remarque")]), hasReported([said(report(), ME)])]).toEqual([false, true])
})

test("a long plan is cut at a line", () => {
  const plan = clippedPlan(Array.from({ length: 5000 }, (_, index) => `- étape ${index}`).join("\n"))
  expect(plan.length).toBeLessThanOrEqual(12_002)
  expect(plan).toMatch(/- étape \d+\n…$/)
  expect(clippedPlan(" court ")).toBe("court")
})

test("a planning session amends the plan it was answered on, and the next carries it", () => {
  expect(proposePlan()).toContain("between `<plan>` and `</plan>`")
  expect(proposePlan()).not.toContain("Propose the plan again")
  expect(proposePlan("1. Écrire FAKE.md")).toMatch(/Propose the plan again.*1\. Écrire FAKE\.md/s)
  const carried = approvedPlan({ plan: "1. Écrire FAKE.md", answer: "oui,\n  sans la migration" })
  expect(carried).toContain("“oui, sans la migration”")
  expect(carried).toContain("1. Écrire FAKE.md")
})
