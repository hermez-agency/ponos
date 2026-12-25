/**
 * What somebody decides on: the cards that wait and the ideas proposed. The panel's cases of
 * `test_decisions.py`, and those of `test_ideas.py` and `test_idea_schedule.py` the console
 * plays, asked of both consoles: the answers, the tables and `config.toml` are the same.
 *
 * The daemon is played by a socket: it hears a score asked for and never gives it, as the
 * Python's here.
 */

import { readFileSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { text } from "node:stream/consumers"

import { afterAll, beforeAll, describe, expect, test } from "vitest"

import { type Answer, ask, home, seed } from "./support.ts"
import { type Sides, Twins } from "./twins.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const at = home('[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN, TZ: "Europe/Paris" })
const drawn = seed(at, "waiting")
const { shop, away } = drawn
const NOBODY = "0".repeat(32)

let twins: Twins
let daemon: Server
/** What GitHub says of a pull request, as the daemon hands it on. */
const heard: [string, unknown][] = []
beforeAll(async () => {
  twins = await Twins.of(at, KEY)
  daemon = createServer(async (asked, answer) => {
    const body = await text(asked)
    heard.push([asked.url ?? "", body && JSON.parse(body)])
    if (asked.url === "/pull-request") answer.end(JSON.stringify({ checks: [], files: [] }))
    else if (asked.url === "/message") answer.end(JSON.stringify({ reached: false }))
    else if (asked.url === "/wake") answer.writeHead(202).end()
  })
  await new Promise<void>((ready) => daemon.listen(join(twins.homes.built.state, "daemon.sock"), ready))
}, 60_000)
afterAll(() => {
  daemon.closeAllConnections()
  daemon.close()
})

const panel = (name: string) => `/api/tickets/${drawn[name]}/decision`
const shown = (name: string, status = 200) => twins.ask("GET", panel(name), {}, status)
const body = <T>({ built }: Sides<Answer>) => built.body as T
type Panel = { solutions: { key: string; spent?: boolean; label: string }[]; created: string[]; told: string[] }
const keys = (answer: Sides<Answer>) => body<Panel>(answer).solutions.map(({ key }) => key)
const row = (name: string) => twins.rows("tickets").built.find(({ id }) => id === drawn[name])

const act = (id: number, action: string, status = 200) => twins.post(`/api/ideas/${id}/${action}`, {}, status)
const every = async () => {
  await twins.ask("GET", `/api/ideas?project=${shop}`)
  await twins.ask("GET", "/api/ideas")
  await twins.ask("GET", `/api/ideas/all?project=${shop}`)
  await twins.ask("GET", "/api/ideas/all?scope=all")
}
/** `config.toml`, the same on both sides. */
const files = () => {
  const [python, built] = [twins.homes.python, twins.homes.built].map(({ config }) => readFileSync(join(config, "config.toml"), "utf8"))
  expect(built).toBe(python)
  return built ?? ""
}

describe("a card that waits", () => {
  test("offers what fits how it stopped", async () => {
    for (const name of ["yes", "split", "conflict", "crashed", "quiet", "accepted"]) await shown(name)
    expect(keys(await shown("options"))).toEqual(["option", "option", "instruct", "abandon", "other"])
    expect(keys(await shown("review"))).toEqual(["validate", "rework", "screenshots", "caveat", "reject"])
    await shown("ready", 409)
  })

  test("one sent back to work reads the choice first, then goes to ready", async () => {
    await twins.post(panel("options"), { key: "option", number: 2 })
    await expect.poll(() => row("options")?.["status"]).toBe("ready")
    await twins.post(panel("crashed"), { key: "model" }, 400)
    await twins.post(panel("crashed"), { key: "other" }, 400)
    await twins.post(panel("crashed"), { key: "option", number: 1 }, 400)
    await twins.post(panel("crashed"), { key: "model", model: " opus " })
    await twins.post(panel("review"), { key: "screenshots", text: "Sur mobile aussi.\nMerci." })
    await twins.post(panel("ready"), { key: "retry" }, 400)
  })

  test("one filed away is moved at once, then told", async () => {
    await twins.post(panel("given_up"), { key: "abandon", text: "Plus besoin." })
    expect(row("given_up")?.["status"], "not a moment later").toBe("cancelled")
    await twins.post(panel("yes"), { key: "close" })
    expect(row("yes")?.["status"]).toBe("done")
    await twins.post(panel("accepted"), { key: "validate" })
    await expect.poll(() => row("accepted")?.["status"]).toBe("validated")
  })

  test("a split makes drafts that serve what the whole served", async () => {
    await twins.post(panel("split"), { key: "split", titles: ["  "] }, 400)
    const { created } = body<Panel>(await twins.post(panel("split"), { key: "split", titles: ["L’API", " ", "La page"] }))
    const parts = twins.rows("tickets").built.filter(({ id }) => created.includes(String(id)))
    expect(parts).toHaveLength(2)
    for (const part of parts) expect(part).toMatchObject({ status: "draft", project: shop, goal: row("split")?.["goal"] })
  })

  test("rebase, resolve and fix is asked for twice, and not a third time", async () => {
    const path = panel("conflict")
    const again = async () => {
      await expect.poll(() => row("conflict")?.["status"]).toBe("ready")
      await expect.poll(() => twins.rows("tickets").python.find(({ id }) => id === drawn["conflict"])?.["status"]).toBe("ready")
      await twins.post(`/api/tickets/${drawn["conflict"]}/status`, { column: "blocked" })
      await expect.poll(() => row("conflict")?.["status"]).toBe("blocked")
      await expect.poll(() => twins.rows("tickets").python.find(({ id }) => id === drawn["conflict"])?.["status"]).toBe("blocked")
    }
    const { told } = body<Panel>(await twins.post(path, { key: "fix", text: "garde main" }))
    expect(told.at(-1)).toBe("Pour le conflit : garde main")
    await again()
    await twins.post(path, { key: "fix" })
    await again()
    expect(body<Panel>(await shown("conflict")).solutions[0]).toMatchObject({ key: "fix", spent: true })
    await twins.post(path, { key: "fix" }, 400)
  })
})

const talkPath = (name: string) => `/api/tickets/${drawn[name]}/talk`
const discussion = (answer: Sides<Answer>) => body<{ messages: { role: string; text: string }[]; waiting: boolean }>(answer)
const commentsOf = (name: string) => twins.rows("ticket_comments").built.filter(({ ticket }) => ticket === drawn[name])

describe("the discussion of a ticket", () => {
  test("an answer goes under the question it answers, spelled out", async () => {
    expect(discussion(await twins.ask("GET", talkPath("asked")))).toMatchObject({ waiting: true })
    await twins.post(talkPath("asked"), { text: " 2 " })
    const [question, answer] = commentsOf("asked")
    expect(answer?.["discussion"], "in the runner's thread").toBe(question?.["discussion"])
    expect(answer?.["text"]).toContain("Vercel")
    const { messages, waiting } = discussion(await twins.ask("GET", talkPath("asked")))
    expect([messages.at(-1)?.role, waiting]).toEqual(["you", false])
    await twins.post(talkPath("quiet"), { text: "Une remarque.\nSur deux lignes.", mode: "follow" })
    await twins.post(talkPath("quiet"), { text: "  " }, 400)
    await twins.ask("GET", `/api/tickets/${drawn["quiet"]}/audit`)
  })

  test("a change asked for sends the ticket back to work, once", async () => {
    const path = `/api/tickets/${drawn["written"]}/revise`
    await twins.post(path, {}, 400)
    const { told } = body<Panel>(await twins.post(path, { text: "Plus court.\nMerci." }))
    expect(told).toHaveLength(1)
    await expect.poll(() => row("written")?.["status"]).toBe("ready")
    await expect.poll(() => twins.rows("tickets").python.find(({ id }) => id === drawn["written"])?.["status"]).toBe("ready")
    await twins.post(path, { text: "Encore." }, 400)
    // The Python says 502, as though the board were away.
    expect((await ask(twins.address("built"), "POST", `/api/tickets/${NOBODY}/revise`, { headers: KEY, body: { text: "x" } })).status).toBe(404)
  })

  test("a run that is not there, or of a ticket at work, starts nothing again", async () => {
    // The Python knows a ticket's status once it has drawn its board.
    await ask(twins.address("python"), "GET", "/api/board", { headers: KEY })
    await twins.post("/api/runs/999/fork", { position: 1 }, 404)
    await twins.post("/api/runs/1/fork", { position: 1 }, 409)
    await twins.post("/api/runs/1/fork", { position: "x" }, 400)
  })
})

test("a member decides and talks under their name, and the audit says who", async () => {
  const cookies: string[] = []
  for (const side of ["python", "built"] as const) {
    const invited = await ask(twins.address(side), "POST", "/api/invitations", { headers: KEY, body: { role: "member" } })
    const code = new URL((invited.body as { link: string }).link).searchParams.get("code")
    const joined = await ask(twins.address(side), "POST", "/api/invite", {
      body: { code, name: "Léa", email: "lea@example.com", password: "long enough" },
    })
    expect(joined.status).toBe(200)
    cookies.push(joined.headers["set-cookie"]?.split(";")[0] ?? "")
  }
  const [python = "", built = ""] = cookies
  const asLea = (path: string, said: object, status = 200) =>
    twins.ask("POST", path, (of) => ({ headers: { Authorization: "", Cookie: of({ python, built }) }, body: said }), status)
  await asLea("/api/settings", {}, 403)
  await asLea("/api/projects", { name: "x", kind: "document" })
  await asLea(talkPath("given_up"), { text: "Bonjour." })
  await asLea(panel("validated_by_lea"), { key: "validate" })
  expect(commentsOf("validated_by_lea").at(-1)?.["text"]).toContain("Léa")
  const { entries } = body<{ entries: { who: string; action: string }[] }>(
    await twins.ask("GET", `/api/tickets/${drawn["validated_by_lea"]}/audit`),
  )
  expect(entries).toMatchObject([{ who: "Léa", action: "decided" }])
})

describe("an idea", () => {
  test("is kept, thrown away, made a ticket, and taken back", async () => {
    await every()
    await act(1, "keep")
    await act(2, "discard")
    const tickets = twins.rows("tickets").built.length
    const { ticket } = body<{ ticket: string }>(await act(3, "ticket"))
    expect(twins.rows("tickets").built.find(({ id }) => id === ticket)).toMatchObject({ status: "draft", model: "", project: shop })
    await act(3, "discard", 400)
    await act(3, "reopen")
    const again = body<{ ticket: string }>(await act(3, "ticket"))
    expect([again.ticket, twins.rows("tickets").built.length], "written once").toEqual([ticket, tickets + 1])
    // A project, its brief, and the ticket that frames it.
    const made = body<{ created: string; ticket: string }>(await act(4, "ticket"))
    expect(twins.rows("tickets").built.find(({ id }) => id === made.ticket)).toMatchObject({ project: made.created })
    await every()
    await twins.post("/api/ideas/undo", { project: "" })
    await twins.post("/api/ideas/undo", { project: "" }, 404)
    await twins.post("/api/ideas/undo")
    await act(99, "keep", 404)
    await act(1, "burn", 404)
    await every()
  })

  test("is written and reworded by hand, and scored behind the answer", async () => {
    const written = await twins.post("/api/ideas", { project: shop, title: "  Une carte  des usines ", description: "Pour voir.\n\nOù.", category: "feature" })
    expect(body(written)).toMatchObject({ title: "Une carte des usines", scoring: true, origin: "manual" })
    const { id } = body<{ id: number }>(written)
    await expect.poll(() => heard).toContainEqual(["/ideas/score", { ids: [id] }])
    await twins.post("/api/ideas", { title: "Un club", kind: "project" })
    await twins.post("/api/ideas", { project: shop, title: "  " }, 400)
    await twins.post("/api/ideas", { project: NOBODY, title: "Rien" }, 404)
    await twins.post(`/api/ideas/${id}`, { title: "Une carte", description: "Oui." })
    await twins.post(`/api/ideas/${id}`, { title: "Une carte", category: "poem" })
    await twins.post("/api/ideas/99", { title: "x" }, 404)
  })

  test("those with no score are scored once asked, the ceiling said first", async () => {
    await twins.ask("GET", `/api/ideas/unscored?project=${shop}`)
    await twins.ask("GET", "/api/ideas/unscored?scope=all")
    expect(body(await twins.post("/api/ideas/score"))).toMatchObject({ running: true, model: "haiku", calls: 2 })
    await twins.post("/api/ideas/score", {}, 409)
  })
})

const RECURRING = "/api/schedules"
type Row = Record<string, unknown> & { id: string; next: string }
const SIDES = ["python", "built"] as const

/** Written in both databases as a pass would, which the console has no way to. */
const passed = (each: Sides<string>, statement: string, ...values: (string | number)[]) => {
  for (const side of SIDES) {
    const board = new DatabaseSync(join(twins.homes[side].state, "ponos.db"))
    board.prepare(statement).run(...values, each[side])
    board.close()
  }
}
/** The two boards drawn again: the list says what a schedule's tickets came to from there. */
const redrawn = async () => {
  for (const [method, path] of [["POST", "/api/refresh"], ["GET", "/api/board"]] as const) {
    await Promise.all(SIDES.map((side) => ask(twins.address(side), method, path, { headers: KEY })))
  }
}
const recurring = async () => {
  await redrawn()
  return body<{ schedules: Row[]; choices: { type: { value: string }[] } }>(await twins.ask("GET", RECURRING))
}
const born = async (name: string, given: object) => {
  await redrawn()
  const made = await twins.post(RECURRING, { name, ...given })
  const each = { python: (made.python.body as Row).id, built: body<Row>(made).id }
  const save = (values: object, status = 200) => twins.post((of) => `${RECURRING}/${of(each)}`, values, status)
  const opened = async () => body<Row>(await twins.ask("GET", (of) => `${RECURRING}/${of(each)}`))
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
    const listed = async () => (await recurring()).schedules.find(({ id }) => id === each.built)
    expect(await listed()).toMatchObject({ month_cost: 0 })
    expect(await listed()).not.toHaveProperty("latest")
    const ticket = async (title: string, cost: number) => {
      const made = await twins.post("/api/tickets", { title, ready: false })
      const ids = { python: (made.python.body as Row).id, built: body<Row>(made).id }
      passed(ids, "UPDATE tickets SET cost = ? WHERE id = ?", cost)
      return ids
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
      latest: { id: last.built, outcome: "blocked" },
      waiting: { id: last.built },
    })
    passed(last, "UPDATE tickets SET block = 'runner.crashed' WHERE id = ?")
    expect(await listed()).toMatchObject({ latest: { outcome: "failed" } })
    expect(await listed()).not.toHaveProperty("waiting")
  })

  test("moves its next occurrence with its hour, and makes no ticket", async () => {
    const { each, save, opened } = await born("À neuf heures", { cadence: "Daily", at: "09:00" })
    const tickets = twins.rows("tickets").built.length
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
    expect([last, twins.rows("tickets").built.length]).toEqual(["", tickets])
  })

  test("is written without touching what a pass writes back", async () => {
    const { each, save, opened } = await born("Dépendances", { cadence: "Weekly", at: "09:00", day: "Monday", active: true })
    expect(await opened(), "unticked, whatever was asked").toMatchObject({ active: false, cadence: "Weekly", day: "Monday", problem: "" })
    await save({ active: true, at: "07:30", priority: 80, project: shop, effort: "max", model: "opus", on: "Relis." })
    expect(await opened()).toMatchObject({ active: true, at: "07:30", priority: 80, next: "", last: "", project: "Boutique" })
    await save({ type: "code", subtype: "bug", goal: row("split")?.["goal"] })
    const { schedules, choices } = await recurring()
    expect(schedules.find(({ id }) => id === each.built)).toMatchObject({ type: "code", subtype: "bug", goal: "Vendre", goal_lost: false })
    expect(choices.type.map(({ value }) => value)).toContain("code")
    await save({ type: "", goal: NOBODY, name: " Autrement " })
    expect(await opened()).toMatchObject({ type: "", goal_lost: true, name: "Autrement" })
    for (const wrong of [{ type: "poem" }, { subtype: "poem" }, { priority: 101 }, { effort: "huge" }, { workflow: NOBODY }]) await save(wrong, 400)
    await save({ next: "2030-01-01", last: "2030-01-01" }, 400)
    expect(await opened()).toMatchObject({ next: "", last: "" })
    await twins.post(RECURRING, { name: "  " }, 400)
  })

  test("opens on the brief its tickets are born with, replaced and not stacked", async () => {
    const { save, opened } = await born("Un brief", { cadence: "Weekly", body: "Première version." })
    expect(await opened()).toMatchObject({ name: "Un brief", body: "Première version." })
    for (let time = 0; time < 2; time++) await save({ body: "## Deuxième\n\n- une liste" })
    expect((await opened())["body"]).toBe("## Deuxième\n\n- une liste")
    await twins.ask("GET", `${RECURRING}/${"f".repeat(32)}`, {}, 404)
  })

  test("that launches a workflow says the last execution, and its loss", async () => {
    const graph = { nodes: [{ id: "a", type: "prompt", title: "Écrire", text: "Écris." }], edges: [] }
    const made = await twins.post("/api/workflows", { name: "Rédaction", project: shop, ...graph })
    const flow = { python: (made.python.body as Row).id, built: body<Row>(made).id }
    const { each, opened } = await born("Le workflow", { cadence: "Daily", at: "09:00" })
    await twins.ask("POST", (of) => `${RECURRING}/${of(each)}`, (of) => ({ body: { workflow: of(flow) } }))
    expect(await opened()).toMatchObject({ workflow_name: "Rédaction", workflow_lost: false, project_id: shop })
    await twins.post((of) => `/api/workflows/${of(flow)}/launch`)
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
    const { projects } = body<{ projects: { id: string; enabled: boolean }[] }>(await twins.ask("GET", plan))
    expect(projects.map(({ id }) => id)).not.toContain(away)
    expect(projects.find(({ id }) => id === shop)).toMatchObject({ enabled: false, own: false })
  })

  test("is saved whole into the file, and the projects ticked replace what each said", async () => {
    // One put away is in the selection, by its name: the dialog cannot show it, and does not lose it.
    for (const { config } of [twins.homes.python, twins.homes.built]) {
      writeFileSync(join(config, "config.toml"), '[runner]\nlanguage = "fr" # la mienne\nideas_projects = "Archivé, Gone"\n')
    }
    const saved = await twins.post(plan, {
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
    expect(files()).toContain(`ideas_projects = "${shop}, ${away}"`)
    expect(files()).toContain('language = "fr" # la mienne')
    expect(twins.rows("project_settings").built.map(({ project }) => project), "its own word is kept too").toEqual([away])
    await twins.post(plan, { schedule: "off", budget_usd: 0, projects: [] })
    await twins.post(plan, {})
    files()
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
    const before = files()
    await twins.post(plan, given, 400)
    expect(files()).toBe(before)
  })
})

/** The moves alone, unnamed and unnumbered: the drift is the installed console's, which holds a copy of the board and takes the titles there. */
const moves = (rows: Record<string, unknown>[]) => {
  return rows.filter(({ what }) => what === "console→board").map((line) => ({ ...line, id: 0, title: "" }))
}

test("the two boards hold the same rows", () => {
  expect(dirname(twins.homes.built.state)).not.toBe(dirname(twins.homes.python.state))
  const { python, built } = twins.rows("sync_journal")
  twins.expectAlike(moves(built), moves(python), "sync_journal")
  // An account's password is salted, and its invitation drawn: `contract.test.ts` compares them.
  twins.expectSameTables("images", "sync_journal", "accounts", "invitations")
})
