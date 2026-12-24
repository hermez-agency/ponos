/** Ideas found on a schedule, for whom, and at what cost: `test_idea_schedule.py` and its case of `tests/functional.py`. */

import { type Idea, ideaPrompt, type IdeaSources, PROJECTLESS_ID, scorePrompt, shownIdea } from "@ponos/core"
import { getIdea, lastPass, listIdeas, type Page, plannedPass, recordIdeas, scoringIdea, SHELVED, StoreError, writeIdea } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { activeGoals } from "../src/goals.ts"
import { findIdeas, lookForIdeas, scoreIdeas } from "../src/ideas.ts"
import { bench, type Bench, type BenchOptions, serving, sessions } from "./bench.ts"
import { until } from "./fake-claude.ts"
import { python } from "./python.ts"

vi.setConfig({ testTimeout: 40_000 })

const NOW = new Date("2026-10-21T10:30:00") // a Wednesday
const after = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)

/** Three titles that look like no other: two alike are one idea, and dropped. */
const THREES = [
  ["Dark mode", "Export to spreadsheets", "Global search"],
  ["Keyboard shortcuts", "Push notifications", "Audit log"],
  ["Printable theme", "Offline sync", "Sharing links"],
  ["Version history", "Guided tour", "Encrypted backups"],
]
const answered = (titles: string[]) => `\`\`\`json\n${JSON.stringify(titles.map((title) => ({ title, description: "Because.", kind: "ticket", score: 60 })))}\n\`\`\``
const propose = (at: Bench, round: number) => at.claude.play({ answer: answered(THREES[round] ?? []) })

/** Three projects beside the bench's own, which is out of every pass here. */
function opened({ runner, ...options }: BenchOptions = {}) {
  const at = bench({ runner: { ideas_schedule: "every_4h", ideas_scope: "all", ideas_workspace: false, ideas_per_batch: 3, ...runner }, ...options })
  at.run.settings.setIdeas(at.site, "Site", false)
  // « Sans projet » is a project like another here, as in the Python.
  at.run.settings.setIdeas(PROJECTLESS_ID, "Unknown", false)
  propose(at, 0)
  const [alpha, beta, gamma] = ["Alpha", "Beta", "Gamma"].map((name) => at.run.ledger.create("projects", name).replaceAll("-", ""))
  if (!alpha || !beta || !gamma) throw new Error("no project")
  const count = () => [alpha, beta, gamma].map((project) => listIdeas(at.board, project).length)
  return { at, alpha, beta, gamma, count }
}

test("every four hours, the projects ticked get ideas at each pass, and those only", async () => {
  const { at, alpha, beta, gamma, count } = opened({ runner: { ideas_scope: "selected" } })
  at.run.config.runner.ideas_projects = `${alpha}, ${gamma}`
  expect(await lookForIdeas(at.run, NOW), "a schedule just written waits for its first moment").toBeNull()
  expect(plannedPass(at.board)?.at).toEqual(after(4))
  expect(await lookForIdeas(at.run, after(3))).toBeNull()

  expect(await lookForIdeas(at.run, after(4.1))).toMatchObject({ found: 6, projects: 2, error: "" })
  expect([count(), sessions(at)]).toEqual([[3, 0, 3], 2])
  expect(at.claude.seen()[0]?.prompt).toContain("You are proposing ideas")
  // Taken once, whoever looks: the next moment was written first.
  expect(await lookForIdeas(at.run, after(4.2))).toBeNull()
  propose(at, 1)
  await lookForIdeas(at.run, after(8.2))
  expect(count()).toEqual([6, 0, 6])
  expect(lastPass(at.board)).toMatchObject({ found: 6, cost_usd: 0.5 })
  expect(at.run.spending.today()).toBe(1)

  // A project's own word, from its page.
  at.run.settings.setIdeas(alpha, "Alpha", false)
  at.run.settings.setIdeas(beta, "Beta", true)
  propose(at, 2)
  await lookForIdeas(at.run, after(12.3))
  expect(count()).toEqual([6, 3, 9])
})

test("off runs no pass and forgets its moment, and days away are one pass", async () => {
  const { at, count } = opened({ runner: { ideas_schedule: "daily", ideas_at: "09:00" } })
  await lookForIdeas(at.run, NOW)
  const back = after(5 * 24)
  await lookForIdeas(at.run, back)
  expect([count(), sessions(at)]).toEqual([[3, 3, 3], 3])
  expect(plannedPass(at.board)?.at.getTime()).toBeGreaterThan(back.getTime())
  // Another frequency: the old moment is nobody's.
  at.run.config.runner.ideas_schedule = "weekly"
  expect(await lookForIdeas(at.run, after(30 * 24))).toBeNull()
  at.run.config.runner.ideas_schedule = "off"
  expect(await lookForIdeas(at.run, after(90 * 24))).toBeNull()
  expect([plannedPass(at.board), sessions(at)]).toEqual([null, 3])
})

test("all the projects are those there now, an archived one aside, its ideas kept", async () => {
  const { at, beta, count } = opened()
  await lookForIdeas(at.run, NOW)
  recordIdeas(at.board, { project: beta, model: "", cost: null, ideas: [{ title: "Before", description: "", kind: "ticket", category: "", score: null, detail: {} }] })
  at.run.ledger.update(beta, { [SHELVED]: true })
  const late = at.run.ledger.create("projects", "Delta")
  expect(await lookForIdeas(at.run, after(5))).toMatchObject({ projects: 3 })
  expect(count()).toEqual([3, 1, 3])
  expect(listIdeas(at.board, late)).toHaveLength(3)
})

test("a project is skipped, never failed: too many unsorted, the budget spent, a session that failed", async () => {
  const { at, alpha, beta, count } = opened({ runner: { ideas_skip_above: 3 } })
  at.claude.play({ answer: answered(THREES[0] ?? []), cases: [{ when: "one project, Gamma", stderr: "no claude", code: 1 }] })
  for (const title of ["A", "B", "C"]) writeIdea(at.board, { project: beta, title })
  await lookForIdeas(at.run, NOW)
  const pass = await lookForIdeas(at.run, after(5))
  expect(pass?.skipped["Beta"]).toContain("3 new ideas")
  expect(at.said.join("\n")).toContain("Beta skipped")
  expect(count()).toEqual([3, 3, 0])
  expect(listIdeas(at.board, alpha).map(({ title }) => title)).toEqual(THREES[0])

  const { at: poor } = opened({ runner: { ideas_workspace: true, ideas_budget_usd: 0.3 } })
  await lookForIdeas(poor.run, NOW)
  // The workspace, one project: past the budget then, which is read between two.
  const cut = await lookForIdeas(poor.run, after(5))
  expect([sessions(poor), listIdeas(poor.board, "").length]).toEqual([2, 3])
  expect(Object.values(cut?.skipped ?? {})).toHaveLength(2)
  expect(Object.values(cut?.skipped ?? {}).every((why) => why.includes("budget"))).toBe(true)
})

test("a pause skips the pass, and a quota spent ends it and holds the runner", async () => {
  const limit = `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 3600}`
  const { at } = opened({ play: {}, runner: { wait_for_credits: true } })
  at.claude.play({ answer: limit, code: 1 })
  await lookForIdeas(at.run, NOW)
  const paused = vi.spyOn(at.run, "isPaused").mockReturnValue(true)
  expect([await lookForIdeas(at.run, after(5)), sessions(at)]).toEqual([null, 0])
  paused.mockRestore()
  expect(await lookForIdeas(at.run, after(10))).toMatchObject({ found: 0, error: "out of credit" })
  expect(sessions(at)).toBe(1)
  expect(at.run.waits.held("spent")).toBeGreaterThan(0)
})

test("a pass is told only when asked to, and only when it found something", async () => {
  for (const [ideas_notify, told] of [[false, 0], [true, 1]] as const) {
    const { at } = opened({ runner: { ideas_notify } })
    await lookForIdeas(at.run, NOW)
    await lookForIdeas(at.run, after(5))
    expect(at.shown).toHaveLength(told)
    if (told) expect(JSON.stringify(at.shown[0])).toMatch(/9 new ideas.*Alpha: 3/)
  }
})

test("a project's prompt reads its brief, its README, its goals and its tickets, and proposes nothing twice", async () => {
  const at = bench({ files: { "README.md": "A factory game.\n" }, runner: { ideas_schedule: "every_4h", ideas_scope: "all", ideas_workspace: false } })
  propose(at, 0)
  at.run.ledger.replace(at.site, "Played in a browser.")
  const goal = at.run.ledger.create("goals", "Ship v1")
  at.run.ledger.update(goal, { Projets: [at.site] })
  at.run.ledger.create("goals", "Of another project")
  at.ticket("Draw the map", { status: "progress" })
  writeIdea(at.board, { project: at.site, title: "Dark mode" })
  await lookForIdeas(at.run, NOW)
  await lookForIdeas(at.run, after(5))
  const prompt = at.claude.seen()[0]?.prompt ?? ""
  for (const said of ["A factory game.", "Played in a browser.", "- Ship v1", "- Draw the map (running)", "- Dark mode"]) expect(prompt).toContain(said)
  expect(prompt).not.toContain("Of another project")
  expect(listIdeas(at.board, at.site).map(({ title }) => title)).toEqual(["Dark mode", "Export to spreadsheets", "Global search"])
})

test("the loop runs the pass that is due, once", async () => {
  const { at, count } = opened()
  // Its moment went by while no daemon ran.
  await lookForIdeas(at.run, new Date(Date.now() - 5 * 3_600_000))
  serving(at)
  await until(() => lastPass(at.board) !== null)
  expect([count(), sessions(at)]).toEqual([[3, 3, 3], 3])
  expect(plannedPass(at.board)?.at.getTime()).toBeGreaterThan(Date.now())
})

test("asked for by hand, a batch says what it kept and dropped, one at a time for a scope", async () => {
  const { at, alpha, beta } = opened()
  writeIdea(at.board, { project: alpha, title: "Dark mode!" })
  const first = findIdeas(at.run, alpha)
  await expect(findIdeas(at.run, alpha)).rejects.toThrow("already being found")
  expect(await first).toMatchObject({ dropped: ["Dark mode"], cost_usd: 0.25, model: "haiku", error: "", ideas: [{ title: "Export to spreadsheets" }, { title: "Global search" }] })
  expect(sessions(at)).toBe(1)
  at.run.ledger.update(beta, { [SHELVED]: true })
  await expect(findIdeas(at.run, beta)).rejects.toThrow("archived")
  await expect(findIdeas(at.run, "f".repeat(32))).rejects.toThrow("no project")
  expect(sessions(at)).toBe(1)
})

test("an idea is scored on the light model, against its project and the others", async () => {
  const { at, alpha } = opened()
  at.run.ledger.pages.replace(alpha, "A factory game.")
  writeIdea(at.board, { project: alpha, title: "Dark mode" })
  const { id } = writeIdea(at.board, { project: alpha, title: "A map", description: "To see." })
  scoringIdea(at.board, id)
  at.claude.play({ answer: JSON.stringify([{ id, score: 82, score_reason: "Small and useful." }]) })
  expect(await scoreIdeas(at.run, [id, 999])).toBe("")
  expect(shownIdea(getIdea(at.board, id))).toMatchObject({ score: 82, tone: "green", scoring: false, score_reason: "Small and useful." })
  const [seen] = at.claude.seen()
  expect(seen?.prompt).toContain(`${id}. A map\nTo see.`)
  expect(seen?.prompt).toContain("A factory game.")
  expect(seen?.prompt).toContain("- Dark mode")
  expect(seen?.args.join(" ")).toMatch(/--model haiku.*--max-budget-usd 0\.50|--max-budget-usd 0\.50.*--model haiku/)
})

test("a score that fails says why on the idea", async () => {
  const { at } = opened()
  const { id } = writeIdea(at.board, { project: "", title: "A map" })
  const why = async () => {
    scoringIdea(at.board, id)
    const said = await scoreIdeas(at.run, [id])
    const shown = shownIdea(getIdea(at.board, id))
    expect([shown.score, shown.scoring, shown.score_error]).toEqual([null, false, said])
    return said
  }
  at.claude.play({ answer: "I do not know." })
  expect(await why()).toContain("could not be read")
  writeIdea(at.board, { project: "", title: "Long", description: "x" })
  at.run.config.runner.classify_model = "haiku"
  at.run.ledger.pages.setContext("x")
  const big = Array.from({ length: 400 }, () => writeIdea(at.board, { project: "", title: "Long", description: "x".repeat(3900) }).id)
  expect(await scoreIdeas(at.run, big)).toContain("a call may spend")
  expect(sessions(at), "and was not started").toBe(1)
})

/** One prompt, as the Python is asked for it. */
const asked = (given: IdeaSources, candidates: Idea[] = []) => ({ given, candidates: candidates.map(({ id, title, description }) => ({ id, title, description })) })

test("the prompts are the Python's, to the character", () => {
  const { at } = opened()
  const idea = getIdea(at.board, writeIdea(at.board, { project: "", title: "Un cache", description: "Plus vite.\n" }).id)
  const objectives = [{ name: "Lancer la v1", criterion: "Dix clients", due: "2026-12-31" }, { name: "Dette", criterion: "", due: "" }]
  const sources = {
    project: "Usine {n}",
    brief: " Un jeu. ",
    tickets: [["La carte", "running"], ["Le menu", ""]] as [string, string][],
    context: "Je suis Ana.",
    known: ["Un cache", "Un mode sombre"],
    language: "French",
  }
  const [readme, projects] = ["# Usine\n", ["Alpha", "Beta"]]
  expect(python("ideas", [asked({ ...sources, readme, objectives }), asked({ projects }), asked({ ...sources, objectives }, [idea]), asked({}, [idea])])).toEqual([
    ideaPrompt({ ...sources, readme, objectives, count: 10 }),
    ideaPrompt({ projects, count: 10 }),
    scorePrompt([idea], { ...sources, objectives }),
    scorePrompt([idea], {}),
  ])
})

// -- the goals they read: `test_goals.py`, « active » ------------------------------

const down = () => {
  throw new StoreError("the board is down")
}

test("only the goals worked toward are active, for the project they name or for all", () => {
  const { run, site } = bench()
  const { ledger } = run
  const goal = (title: string, values: Parameters<typeof ledger.update>[1] = {}) => ledger.update(ledger.create("goals", title), values)
  goal("Lancer la v1", { Statut: "En cours", "Critère": "Dix clients payants", "Échéance": "2026-12-31", Projets: [site] })
  goal("Sans statut")
  goal("Plus tard", { Statut: "En pause" })
  goal("Atteint", { Statut: "Atteint" })
  expect(activeGoals(ledger).map(({ name }) => name).toSorted()).toEqual(["Lancer la v1", "Sans statut"])
  expect(activeGoals(ledger, site)).toEqual([{ name: "Lancer la v1", criterion: "Dix clients payants", due: "2026-12-31" }])

  // A board written in English reads the same.
  const page = (title: string, properties: Page["properties"]): Page => ({ ...ledger.page(site), title, properties })
  const english = [
    page("Ship it", { Status: "Active", Criterion: "Ten customers", Due: "2026-12-31", Projects: [site] }),
    page("Later", { Status: "Paused", Projects: [site] }),
  ]
  expect(activeGoals({ query: () => english }, site)).toEqual([{ name: "Ship it", criterion: "Ten customers", due: "2026-12-31" }])
  expect(activeGoals({ query: down })).toEqual([])
})
