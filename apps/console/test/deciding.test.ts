/**
 * What somebody decides on: the cards that wait and the ideas proposed. The panel's cases of
 * `test_decisions.py`, and those of `test_ideas.py` and `test_idea_schedule.py` the console
 * plays: the answers, the tables and `config.toml`.
 *
 * The daemon is played by a socket: it hears a score asked for and never gives it.
 */

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { beforeAll, describe, expect, test } from "vitest"

import { type Answer, ask, deafDaemon, home, seed } from "./support.ts"
import { Served } from "./desk.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const at = home('[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN, TZ: "Europe/Paris" })
const drawn = seed(at, "waiting")
const { shop, away } = drawn
const NOBODY = "0".repeat(32)

let served: Served
/** What the console asked of its daemon. */
const heard: [string, unknown][] = []
beforeAll(async () => {
  served = await Served.on(at, KEY, (built) => deafDaemon(built, heard))
}, 60_000)

const panel = (name: string) => `/api/tickets/${drawn[name]}/decision`
const shown = (name: string, status = 200) => served.ask("GET", panel(name), {}, status)
const body = <T>({ body: said }: Answer) => said as T
type Panel = { solutions: { key: string; spent?: boolean; label: string }[]; created: string[]; told: string[] }
const keys = (answer: Answer) => body<Panel>(answer).solutions.map(({ key }) => key)
const row = (name: string) => served.rows("tickets").find(({ id }) => id === drawn[name])

const act = (id: number, action: string, status = 200) => served.post(`/api/ideas/${id}/${action}`, {}, status)
const every = async () => {
  await served.ask("GET", `/api/ideas?project=${shop}`)
  await served.ask("GET", "/api/ideas")
  await served.ask("GET", `/api/ideas/all?project=${shop}`)
  await served.ask("GET", "/api/ideas/all?scope=all")
}
const file = () => readFileSync(join(served.home.config, "config.toml"), "utf8")

describe("a card that waits", () => {
  test("offers what fits how it stopped", async () => {
    for (const name of ["yes", "split", "conflict", "crashed", "quiet", "accepted"]) await shown(name)
    expect(keys(await shown("options"))).toEqual(["option", "option", "instruct", "abandon", "other"])
    expect(keys(await shown("review"))).toEqual(["validate", "rework", "screenshots", "caveat", "reject"])
    await shown("ready", 409)
  })

  test("one sent back to work reads the choice first, then goes to ready", async () => {
    await served.post(panel("options"), { key: "option", number: 2 })
    await expect.poll(() => row("options")?.["status"]).toBe("ready")
    await served.post(panel("crashed"), { key: "model" }, 400)
    await served.post(panel("crashed"), { key: "other" }, 400)
    await served.post(panel("crashed"), { key: "option", number: 1 }, 400)
    await served.post(panel("crashed"), { key: "model", model: " opus " })
    await served.post(panel("review"), { key: "screenshots", text: "Sur mobile aussi.\nMerci." })
    await served.post(panel("ready"), { key: "retry" }, 400)
  })

  test("one filed away is moved at once, then told", async () => {
    await served.post(panel("given_up"), { key: "abandon", text: "Plus besoin." })
    expect(row("given_up")?.["status"], "not a moment later").toBe("cancelled")
    await served.post(panel("yes"), { key: "close" })
    expect(row("yes")?.["status"]).toBe("done")
    await served.post(panel("accepted"), { key: "validate" })
    await expect.poll(() => row("accepted")?.["status"]).toBe("validated")
  })

  test("a split makes drafts that serve what the whole served", async () => {
    await served.post(panel("split"), { key: "split", titles: ["  "] }, 400)
    const { created } = body<Panel>(await served.post(panel("split"), { key: "split", titles: ["L’API", " ", "La page"] }))
    const parts = served.rows("tickets").filter(({ id }) => created.includes(String(id)))
    expect(parts).toHaveLength(2)
    for (const part of parts) expect(part).toMatchObject({ status: "draft", project: shop, goal: row("split")?.["goal"] })
  })

  test("rebase, resolve and fix is asked for twice, and not a third time", async () => {
    const path = panel("conflict")
    const again = async () => {
      await expect.poll(() => row("conflict")?.["status"]).toBe("ready")
      await served.post(`/api/tickets/${drawn["conflict"]}/status`, { column: "blocked" })
      await expect.poll(() => row("conflict")?.["status"]).toBe("blocked")
    }
    const { told } = body<Panel>(await served.post(path, { key: "fix", text: "garde main" }))
    expect(told.at(-1)).toBe("Pour le conflit : garde main")
    await again()
    await served.post(path, { key: "fix" })
    await again()
    expect(body<Panel>(await shown("conflict")).solutions[0]).toMatchObject({ key: "fix", spent: true })
    await served.post(path, { key: "fix" }, 400)
  })
})

const talkPath = (name: string) => `/api/tickets/${drawn[name]}/talk`
const discussion = (answer: Answer) => body<{ messages: { role: string; text: string }[]; waiting: boolean }>(answer)
const commentsOf = (name: string) => served.rows("ticket_comments").filter(({ ticket }) => ticket === drawn[name])

describe("the discussion of a ticket", () => {
  test("an answer goes under the question it answers, spelled out", async () => {
    expect(discussion(await served.ask("GET", talkPath("asked")))).toMatchObject({ waiting: true })
    await served.post(talkPath("asked"), { text: " 2 " })
    const [question, answer] = commentsOf("asked")
    expect(answer?.["discussion"], "in the runner's thread").toBe(question?.["discussion"])
    expect(answer?.["text"]).toContain("Vercel")
    const { messages, waiting } = discussion(await served.ask("GET", talkPath("asked")))
    expect([messages.at(-1)?.role, waiting]).toEqual(["you", false])
    await served.post(talkPath("quiet"), { text: "Une remarque.\nSur deux lignes.", mode: "follow" })
    await served.post(talkPath("quiet"), { text: "  " }, 400)
    await served.ask("GET", `/api/tickets/${drawn["quiet"]}/audit`)
  })

  test("a change asked for sends the ticket back to work, once", async () => {
    const path = `/api/tickets/${drawn["written"]}/revise`
    await served.post(path, {}, 400)
    const { told } = body<Panel>(await served.post(path, { text: "Plus court.\nMerci." }))
    expect(told).toHaveLength(1)
    await expect.poll(() => row("written")?.["status"]).toBe("ready")
    await served.post(path, { text: "Encore." }, 400)
    expect((await ask(served.address, "POST", `/api/tickets/${NOBODY}/revise`, { headers: KEY, body: { text: "x" } })).status).toBe(404)
  })

  test("a run that is not there, or of a ticket at work, starts nothing again", async () => {
    await served.post("/api/runs/999/fork", { position: 1 }, 404)
    await served.post("/api/runs/1/fork", { position: 1 }, 409)
    await served.post("/api/runs/1/fork", { position: "x" }, 400)
  })
})

test("a member decides and talks under their name, and the audit says who", async () => {
  const invited = await ask(served.address, "POST", "/api/invitations", { headers: KEY, body: { role: "member" } })
  const code = new URL((invited.body as { link: string }).link).searchParams.get("code")
  const joined = await ask(served.address, "POST", "/api/invite", {
    body: { code, name: "Léa", email: "lea@example.com", password: "long enough" },
  })
  expect(joined.status).toBe(200)
  const Cookie = joined.headers["set-cookie"]?.split(";")[0] ?? ""
  const asLea = (path: string, said: object, status = 200) =>
    served.ask("POST", path, { headers: { Authorization: "", Cookie }, body: said }, status)
  await asLea("/api/settings", {}, 403)
  await asLea("/api/projects", { name: "x", kind: "document" })
  await asLea(talkPath("given_up"), { text: "Bonjour." })
  await asLea(panel("validated_by_lea"), { key: "validate" })
  expect(commentsOf("validated_by_lea").at(-1)?.["text"]).toContain("Léa")
  const { entries } = body<{ entries: { who: string; action: string }[] }>(
    await served.ask("GET", `/api/tickets/${drawn["validated_by_lea"]}/audit`),
  )
  expect(entries).toMatchObject([{ who: "Léa", action: "decided" }])
})

describe("an idea", () => {
  test("is kept, thrown away, made a ticket, and taken back", async () => {
    await every()
    await act(1, "keep")
    await act(2, "discard")
    const tickets = served.rows("tickets").length
    const { ticket } = body<{ ticket: string }>(await act(3, "ticket"))
    expect(served.rows("tickets").find(({ id }) => id === ticket)).toMatchObject({ status: "draft", model: "", project: shop })
    await act(3, "discard", 400)
    await act(3, "reopen")
    const again = body<{ ticket: string }>(await act(3, "ticket"))
    expect([again.ticket, served.rows("tickets").length], "written once").toEqual([ticket, tickets + 1])
    // A project, its brief, and the ticket that frames it.
    const made = body<{ created: string; ticket: string }>(await act(4, "ticket"))
    expect(served.rows("tickets").find(({ id }) => id === made.ticket)).toMatchObject({ project: made.created })
    await every()
    await served.post("/api/ideas/undo", { project: "" })
    await served.post("/api/ideas/undo", { project: "" }, 404)
    await served.post("/api/ideas/undo")
    await act(99, "keep", 404)
    await act(1, "burn", 404)
    await every()
  })

  test("is written and reworded by hand, and scored behind the answer", async () => {
    const written = await served.post("/api/ideas", { project: shop, title: "  Une carte  des usines ", description: "Pour voir.\n\nOù.", category: "feature" })
    expect(body(written)).toMatchObject({ title: "Une carte des usines", scoring: true, origin: "manual" })
    const { id } = body<{ id: number }>(written)
    await expect.poll(() => heard).toContainEqual(["/ideas/score", { ids: [id] }])
    await served.post("/api/ideas", { title: "Un club", kind: "project" })
    await served.post("/api/ideas", { project: shop, title: "  " }, 400)
    await served.post("/api/ideas", { project: NOBODY, title: "Rien" }, 404)
    await served.post(`/api/ideas/${id}`, { title: "Une carte", description: "Oui." })
    await served.post(`/api/ideas/${id}`, { title: "Une carte", category: "poem" })
    await served.post("/api/ideas/99", { title: "x" }, 404)
  })

  test("those with no score are scored once asked, the ceiling said first", async () => {
    await served.ask("GET", `/api/ideas/unscored?project=${shop}`)
    await served.ask("GET", "/api/ideas/unscored?scope=all")
    expect(body(await served.post("/api/ideas/score"))).toMatchObject({ running: true, model: "haiku", calls: 2 })
    await served.post("/api/ideas/score", {}, 409)
  })
})

const RECURRING = "/api/schedules"
type Row = Record<string, unknown> & { id: string; next: string }

/** Written in the database as a pass would, which the console has no way to. */
const passed = (id: string, statement: string, ...values: (string | number)[]) => {
  const board = new DatabaseSync(join(served.home.state, "ponos.db"))
  board.prepare(statement).run(...values, id)
  board.close()
}
/** The board drawn again: the list says what a schedule's tickets came to from there. */
const redrawn = async () => {
  for (const [method, path] of [["POST", "/api/refresh"], ["GET", "/api/board"]] as const) {
    await ask(served.address, method, path, { headers: KEY })
  }
}
const recurring = async () => {
  await redrawn()
  return body<{ schedules: Row[]; choices: { type: { value: string }[] } }>(await served.ask("GET", RECURRING))
}
const born = async (name: string, given: object) => {
  await redrawn()
  const made = await served.post(RECURRING, { name, ...given })
  const { id: each } = body<Row>(made)
  const save = (values: object, status = 200) => served.post(`${RECURRING}/${each}`, values, status)
  const opened = async () => body<Row>(await served.ask("GET", `${RECURRING}/${each}`))
  return { each, save, opened }
}

describe("a schedule", () => {
  test("saves its validation, and refuses an unknown one", async () => {
    const { save, opened } = await born("Quotidienne", { cadence: "Daily", at: "09:00" })
    expect(await opened()).toMatchObject({ validation: "", unreviewed: false })
    await save({ validation: "forced" })
    expect(await opened()).toMatchObject({ validation: "forced", unreviewed: true })
    await save({ validation: "inherit" })
    expect((await opened())["validation"]).toBe("")
    await save({ validation: "maybe" }, 400)
  })

  test("says in the list what its tickets came to, and which waits for an answer", async () => {
    const { each } = await born("Revue", { cadence: "Daily", at: "09:00" })
    const listed = async () => (await recurring()).schedules.find(({ id }) => id === each)
    expect(await listed()).toMatchObject({ month_cost: 0 })
    expect(await listed()).not.toHaveProperty("latest")
    const ticket = async (title: string, cost: number) => {
      const made = await served.post("/api/tickets", { title, ready: false })
      const { id } = body<Row>(made)
      passed(id, "UPDATE tickets SET cost = ? WHERE id = ?", cost)
      return id
    }
    const old = await ticket("Revue — 2020-01-01", 9)
    passed(old, "UPDATE tickets SET status = 'done', created_at = '2020-01-01T09:00:00+00:00' WHERE id = ?")
    const now = new Date()
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-")
    const last = await ticket(`Revue — ${day}`, 1.5)
    await ticket("Autre", 4)
    passed(last, "UPDATE tickets SET status = 'blocked', block = 'session.question' WHERE id = ?")
    expect(await listed()).toMatchObject({
      month_cost: 1.5,
      latest: { id: last, outcome: "blocked" },
      waiting: { id: last },
    })
    passed(last, "UPDATE tickets SET block = 'runner.crashed' WHERE id = ?")
    expect(await listed()).toMatchObject({ latest: { outcome: "failed" } })
    expect(await listed()).not.toHaveProperty("waiting")
  })

  test("moves its next occurrence with its hour, and makes no ticket", async () => {
    const { each, save, opened } = await born("À neuf heures", { cadence: "Daily", at: "09:00" })
    const tickets = served.rows("tickets").length
    await save({ active: true })
    expect((await opened()).next, "the pass gives the first one").toBe("")
    passed(each, "UPDATE board_pages SET properties = json_set(properties, '$.Next', '2030-01-01T09:00') WHERE id = ?")
    await save({ at: "11:00" })
    expect((await opened()).next).toMatch(/T11:00/)
    await save({ cadence: "Weekly", day: "Monday", at: "11:00" })
    await save({ day: "Wednesday" })
    expect(new Date((await opened()).next).getDay()).toBe(3)
    // An hour already behind today: tomorrow, never now.
    await save({ cadence: "Daily" })
    await save({ at: "00:00" })
    const { next, last } = await opened()
    expect(new Date(next).getTime()).toBeGreaterThan(Date.now())
    expect([last, served.rows("tickets").length]).toEqual(["", tickets])
  })

  test("is written without touching what a pass writes back", async () => {
    const { each, save, opened } = await born("Dépendances", { cadence: "Weekly", at: "09:00", day: "Monday", active: true })
    expect(await opened(), "unticked, whatever was asked").toMatchObject({ active: false, cadence: "Weekly", day: "Monday", problem: "" })
    await save({ active: true, at: "07:30", priority: 80, project: shop, effort: "max", model: "opus", on: "Relis." })
    expect(await opened()).toMatchObject({ active: true, at: "07:30", priority: 80, next: "", last: "", project: "Boutique" })
    await save({ type: "code", subtype: "bug", goal: row("split")?.["goal"] })
    const { schedules, choices } = await recurring()
    expect(schedules.find(({ id }) => id === each)).toMatchObject({ type: "code", subtype: "bug", goal: "Vendre", goal_lost: false })
    expect(choices.type.map(({ value }) => value)).toContain("code")
    await save({ type: "", goal: NOBODY, name: " Autrement " })
    expect(await opened()).toMatchObject({ type: "", goal_lost: true, name: "Autrement" })
    for (const wrong of [{ type: "poem" }, { subtype: "poem" }, { priority: 101 }, { effort: "huge" }, { workflow: NOBODY }]) await save(wrong, 400)
    await save({ next: "2030-01-01", last: "2030-01-01" }, 400)
    expect(await opened()).toMatchObject({ next: "", last: "" })
    await served.post(RECURRING, { name: "  " }, 400)
  })

  test("opens on the brief its tickets are born with, replaced and not stacked", async () => {
    const { save, opened } = await born("Un brief", { cadence: "Weekly", body: "Première version." })
    expect(await opened()).toMatchObject({ name: "Un brief", body: "Première version." })
    for (let time = 0; time < 2; time++) await save({ body: "## Deuxième\n\n- une liste" })
    expect((await opened())["body"]).toBe("## Deuxième\n\n- une liste")
    await served.ask("GET", `${RECURRING}/${"f".repeat(32)}`, {}, 404)
  })

  test("that launches a workflow says the last execution, and its loss", async () => {
    const graph = { nodes: [{ id: "a", type: "prompt", title: "Écrire", text: "Écris." }], edges: [] }
    const made = await served.post("/api/workflows", { name: "Rédaction", project: shop, ...graph })
    const { id: flow } = body<Row>(made)
    const { each, opened } = await born("Le workflow", { cadence: "Daily", at: "09:00" })
    await served.ask("POST", `${RECURRING}/${each}`, { body: { workflow: flow } })
    expect(await opened()).toMatchObject({ workflow_name: "Rédaction", workflow_lost: false, project_id: shop, unreviewed: false })
    for (const [validation, unreviewed] of [["forced", true], ["free", false]] as const) {
      await served.post(`/api/workflows/${flow}`, { nodes: [{ ...graph.nodes[0], validation }] })
      expect(await opened()).toMatchObject({ unreviewed })
    }
    await served.post(`/api/workflows/${flow}/launch`)
    passed(each, "UPDATE workflow_runs SET schedule = ?")
    expect(await opened()).toMatchObject({ last_run: { status: "running" } })
    // The console refuses to delete one a schedule launches.
    passed(flow, "DELETE FROM workflows WHERE id = ?")
    expect(await opened()).toMatchObject({ workflow_name: "", workflow_lost: true, project_id: "" })
  })
})

describe("the schedule of the ideas", () => {
  const plan = "/api/ideas/schedule"

  test("is read with the projects it covers, one put away aside", async () => {
    const { projects } = body<{ projects: { id: string; enabled: boolean }[] }>(await served.ask("GET", plan))
    expect(projects.map(({ id }) => id)).not.toContain(away)
    expect(projects.find(({ id }) => id === shop)).toMatchObject({ enabled: false, own: false })
  })

  test("is saved whole into the file, and the projects ticked replace what each said", async () => {
    // One put away is in the selection, by its name: the dialog cannot show it, and does not lose it.
    writeFileSync(join(served.home.config, "config.toml"), '[runner]\nlanguage = "fr" # la mienne\nideas_projects = "Archivé, Gone"\n')
    const saved = await served.post(plan, {
      schedule: "cron",
      cron: "0 9 * * 1-5",
      scope: "selected",
      projects: [shop],
      per_batch: "5",
      skip_above: 8,
      budget_usd: 1.5,
      notify: true,
      workspace: true,
      model: "sonnet",
      day: "friday",
    })
    expect(body<{ next: string }>(saved).next).toMatch(/T09:00/)
    expect(file()).toContain(`ideas_projects = "${shop}, ${away}"`)
    expect(file()).toContain('language = "fr" # la mienne')
    expect(served.rows("project_settings").map(({ project }) => project), "its own word is kept too").toEqual([away])
    await served.post(plan, { schedule: "off", budget_usd: 0, projects: [] })
    await served.post(plan, {})
    served.expectKept(file(), "config.toml")
  })

  test.each([
    { cron: "nope", schedule: "cron" },
    { schedule: "sometimes" },
    { schedule: "daily", at: "tôt" },
    { per_batch: 99 },
    { per_batch: 0 },
    { every_hours: 1.5 },
    { skip_above: "beaucoup" },
    { notify: "yes" },
    { scope: "some" },
    { day: "Someday" },
    { budget_usd: "lots" },
    { budget_usd: -1 },
    { budget_usd: null },
    { projects: shop },
  ])("refuses %j, and writes nothing", async (given) => {
    const before = file()
    await served.post(plan, given, 400)
    expect(file()).toBe(before)
  })
})

test("the board holds the rows it held", () => {
  const moves = served.rows("sync_journal").filter(({ what }) => what === "console→board")
  served.expectKept(moves.map((line) => ({ ...line, id: 0, title: "" })), "sync_journal")
  // An account's password is salted, and its invitation drawn: `contract.test.ts` has them.
  served.expectKeptTables("images", "sync_journal", "accounts", "invitations")
})
