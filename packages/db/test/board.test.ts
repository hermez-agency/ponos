/** `test_tickets.py`, `test_public_ids.py`, `test_pages.py`, `test_ledger.py`, `test_projectless.py`. */

import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { PROJECTLESS_ID, PROPERTIES, publicId, TYPES } from "@ponos/core"
import { expect, test, vi } from "vitest"

import {
  boardConflicts,
  boardJournal,
  checkAfter,
  choosePrefix,
  createTicket,
  type Database,
  deleteTicket,
  derivePrefix,
  ensureProjectless,
  fingerprint,
  getTicket,
  listResults,
  listTickets,
  Missing,
  PrefixTaken,
  prefixOf,
  read,
  resolveTicket,
  schema,
  setResult,
  StoreError,
  ticketDiscussion,
  TicketRefused,
  ticketResultVersions,
  updateTicket,
  writeBoardJournal,
} from "../src/index.ts"
import { board, ledger } from "./support.ts"

function idOf(ticket: { id: string }): string {
  return ticket.id
}

function drawn(name: string, ...taken: string[]): string {
  return derivePrefix(name, new Set(taken))
}

function line(what: "seen" | "conflict", page: string, detail: string) {
  return { what, page, detail, collection: "tickets" }
}

function project(on: Database, name: string): string {
  return ledger(on).create("projects", name)
}

test("a ticket is read back as it was written, and an id is not taken twice", () => {
  const on = board()
  const made = createTicket(on, "Ajouter X", { id: "ab-".repeat(16), mission: "Fais X.", plan_first: true })
  expect(made.id).toBe("ab".repeat(16))
  expect(getTicket(on, made.id)).toEqual(made)
  expect(made).toMatchObject({ status: "draft", priority: 50, plan_first: true, waiting: false, after: [] })
  expect(() => createTicket(on, "Encore", { id: made.id })).toThrow(/already exists/)
  expect(() => createTicket(on, "Non", { status: "nowhere" })).toThrow(TicketRefused)
  expect(() => updateTicket(on, made.id, { status: "nowhere" })).toThrow(TicketRefused)
  expect(updateTicket(on, "f".repeat(32), { title: "Personne" })).toBeNull()
})

test("a change moves the edit date only when it changes something, and a status leaves its trace", () => {
  const on = board()
  const made = createTicket(on, "un", { edited_at: "2020-01-01T00:00:00+00:00" })
  expect(updateTicket(on, made.id, { title: "un" })?.edited_at).toBe(made.edited_at)
  expect(updateTicket(on, made.id, { status: "ready" })?.edited_at).not.toBe(made.edited_at)
  const moves = on.read((orm) => orm.select().from(schema.ticketMoves).all())
  expect(moves).toMatchObject([{ ticket: made.id, old: "draft", new: "ready" }])
})

test("tickets are listed by priority within a status", () => {
  const on = board()
  for (const [title, priority] of [["bas", 10], ["haut", 90], ["moyen", 50]] as const) {
    createTicket(on, title, { status: "ready", priority })
  }
  createTicket(on, "brouillon")
  expect(listTickets(on, { status: "ready" }).map((one) => one.title)).toEqual(["haut", "moyen", "bas"])
})

test("a list leaves the long texts in the database, and does not name them", () => {
  const on = board()
  const texts = { mission: "la mission", result: "le résultat", journal: "le journal" }
  // Its priority puts it first: made in the same second, two equals come in the order of their ids.
  const made = createTicket(on, "un", { status: "ready", priority: 90, ...texts })
  createTicket(on, "deux", { status: "blocked" })
  createTicket(on, "trois", { status: "done" })
  const asked = vi.spyOn(on.client, "prepare")
  const [first] = listTickets(on, { status: ["ready", "blocked"] })
  const said = asked.mock.calls.map(([sql]) => sql).join("\n")
  expect(said).toContain('from "tickets"')
  expect(said).not.toMatch(/mission|result|journal|\*/)
  const { mission: _mission, result: _result, journal: _journal, ...listed } = made
  expect(first).toEqual(listed)
  expect(getTicket(on, made.id)).toMatchObject(texts)
})

test("its type does not offer them either, which only the compiler can say", { timeout: 60_000 }, () => {
  const [tsc, folder] = ["../../../node_modules/.bin/tsc", "types"].map((path) => fileURLToPath(new URL(path, import.meta.url)))
  const { status, stdout } = spawnSync(tsc ?? "", ["-p", folder ?? ""], { encoding: "utf8" })
  expect(stdout).toBe("")
  expect(status).toBe(0)
})

test("several statuses are asked at once, and none of them is no ticket", () => {
  const on = board()
  for (const status of ["ready", "blocked", "done"]) createTicket(on, status, { status })
  const titles = (status: string[]) => listTickets(on, { status }).map(({ title }) => title).toSorted()
  expect([titles(["ready", "blocked"]), titles([])]).toEqual([["blocked", "ready"], []])
})

test("the results come with the list, in its order, when they are what is asked", () => {
  const on = board()
  createTicket(on, "bas", { priority: 10, result: "fait" })
  createTicket(on, "haut", { priority: 90 })
  expect(listResults(on).map(({ title, result }) => [title, result])).toEqual([["haut", ""], ["bas", "fait"]])
  expect(ledger(on).query("tickets").map(({ result }) => result)).toEqual(["", "fait"])
})

test("a ticket cannot come after itself, even through others", () => {
  const on = board()
  const [one, two, three] = ["un", "deux", "trois"].map((title) => createTicket(on, title)) as [never, never, never]
  updateTicket(on, idOf(two), { after: [idOf(one), idOf(one)] })
  updateTicket(on, idOf(three), { after: [idOf(two)] })
  expect(getTicket(on, idOf(two))?.after).toEqual([idOf(one)])
  expect(() => checkAfter(on, idOf(one), [idOf(one)])).toThrow("T-1 cannot wait for itself")
  expect(() => updateTicket(on, idOf(one), { after: [idOf(three)] })).toThrow("circular dependency: T-1 → T-3 → T-2 → T-1")
  expect(getTicket(on, idOf(one))?.after).toEqual([])
})

test("a result is only ever a new version, and what a ticket has goes with it", () => {
  const on = board()
  const made = createTicket(on, "un")
  expect(setResult(on, made.id, "")).toBeNull()
  expect(setResult(on, made.id, " Premier ")?.version).toBe(1)
  expect(setResult(on, made.id, "Premier")).toBeNull()
  expect(setResult(on, made.id, "Second", { source: "user", author: "Zoé" })?.version).toBe(2)
  expect(ticketResultVersions(on, made.id).map((one) => one.text)).toEqual(["Second", "Premier"])
  expect(getTicket(on, made.id)?.result).toBe("Second")
  ledger(on).comment(made.id, "Une question ?")
  expect(deleteTicket(on, made.id)).toBe(true)
  expect(deleteTicket(on, made.id)).toBe(false)
  expect([ticketResultVersions(on, made.id), ticketDiscussion(on, made.id)]).toEqual([[], []])
})

// -- public ids --------------------------------------------------------------

test("a prefix is drawn from the name and unique among projects", () => {
  expect(["Ponos", "Brand Assets", "Éléphant Rose"].map((name) => drawn(name))).toEqual(["PON", "BA", "ER"])
  expect(drawn("Ponos", "PON")).toBe("PONO")
  expect(drawn("Ponos", "PON", "PONO")).toMatch(/^[A-Z]{2,4}$/)
  expect(drawn("")).not.toBe("")
})

test("tickets are numbered per project, a chosen prefix is kept, and a number is given once", () => {
  const on = board()
  const [ponos, brand] = [project(on, "Ponos"), project(on, "Brand Assets")]
  const numbered = (title: string, owner = "") => publicId(createTicket(on, title, { project: owner }))
  expect([numbered("un", ponos), numbered("deux", ponos), numbered("autre", brand), numbered("libre")]).toEqual(
    ["PON-1", "PON-2", "BA-1", "T-1"],
  )
  expect(on.write((orm) => choosePrefix(orm, ponos, " po "))).toBe("PO")
  expect(numbered("trois", ponos)).toBe("PO-1")
  expect(() => on.write((orm) => choosePrefix(orm, brand, "PO"))).toThrow(PrefixTaken)
  for (const wrong of ["1A", "T"]) expect(() => on.write((orm) => choosePrefix(orm, brand, wrong))).toThrow()
  ledger(on).update(ponos, { Name: "Autre" })
  expect(on.write((orm) => prefixOf(orm, ponos))).toBe("PO")
  const again = { id: "8".repeat(32), project: ponos, prefix: "PON", number: 1, created_at: "", edited_at: "" }
  expect(() => on.write((orm) => orm.insert(schema.tickets).values(again).run())).toThrow()
})

test("a ticket is found by every form of its id", () => {
  const on = board()
  const owner = project(on, "Ponos")
  const { id } = createTicket(on, "un", { project: owner })
  createTicket(on, "deux", { project: owner })
  const dashed = id.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")
  const console = "https://console.invalid/tickets"
  for (const said of ["PON-1", " Pon-1 ", id, id.toUpperCase(), dashed, id.slice(-8), `${console}/${id}?tab=1`, `${console}/pon-1/`]) {
    expect(resolveTicket(on, said)?.id, said).toBe(id)
  }
  for (const said of ["", "PON-9", "XYZ-1", "ffffffff", "not a ticket", "%"]) {
    expect(resolveTicket(on, said), said).toBeNull()
  }
})

// -- pages -------------------------------------------------------------------

test("a page is created, read, filtered and changed by the names of the board", () => {
  const { pages } = ledger(board())
  const due = new Date("2026-09-01T10:00:00Z")
  const site = pages.create("projects", " Site ", { Repository: " user/site ", Shelved: false })
  const goal = pages.create("goals", "But", { Échéance: due, Projets: [site], Priorité: 3, Critère: null })
  expect(pages.page(site)).toMatchObject({ title: "Site", collection: "projects" })
  expect(pages.page(goal).properties).toEqual({
    Name: "But",
    Échéance: "2026-09-01T10:00:00+00:00",
    Projets: [site],
    Priorité: 3,
  })
  expect(pages.query("projects", (page) => read(page, "Repository") === "user/site").map((page) => page.id)).toEqual([site])
  pages.update(site, { Repository: "user/other", Name: "Vitrine" })
  expect(pages.page(site)).toMatchObject({ title: "Vitrine", properties: { Repository: "user/other", Shelved: false } })
})

test("a page has a body, a discussion, and a trash that keeps it", () => {
  const on = board()
  const { pages } = ledger(on, { mask: (text) => text.replaceAll("secret", "••••") })
  const site = pages.create("projects", "Site")
  expect(pages.append(site, "First.")).toBe(1)
  pages.append(site, "## Fin\n\nLe secret.")
  expect(pages.text(site)).toBe("First.\n\n## Fin\n\nLe ••••.")
  pages.replaceSection(site, ["Fin"], "## Fin\n\nVoilà.")
  expect(pages.text(site)).toBe("First.\n\n## Fin\n\nVoilà.")
  pages.replace(site, "Only this.")
  expect(pages.text(site)).toBe("Only this.")
  pages.comment(site, "One")
  pages.comment(site, "Two secret")
  expect(pages.comments(site).map((one) => [one.text, one.author])).toEqual([["One", "ponos"], ["Two ••••", "ponos"]])
  pages.trash(site)
  expect(pages.query("projects").map((page) => page.id)).toEqual([PROJECTLESS_ID])
  expect(() => pages.page(site)).toThrow(Missing)
  expect(on.read((orm) => orm.select().from(schema.boardPages).all())).toHaveLength(2)
})

test("a page's picture is a file beside the board, an address, or an emoji for an icon only", () => {
  const { pages } = ledger(board())
  const site = pages.create("projects", "Site")
  const { cover } = pages.setPicture(site, "cover", { data: Buffer.from("PNG"), type: "image/png" })
  expect(cover && "url" in cover && readFileSync(fileURLToPath(cover.url), "utf8")).toBe("PNG")
  expect(pages.setPicture(site, "icon", { emoji: "🚀" }).icon).toEqual({ emoji: "🚀" })
  expect(() => pages.setPicture(site, "cover", { emoji: "🚀" })).toThrow(StoreError)
  expect(() => pages.setPicture(site, "icon", { data: Buffer.from("<svg>"), type: "image/svg+xml" })).toThrow(/not an image/)
  expect(pages.setPicture(site, "cover", null).cover).toBeNull()
})

test("the standing context is a page of its own", () => {
  const on = ledger(board())
  expect(on.workspace().warnings).toHaveLength(1)
  on.append("context", "Je suis Zoé.")
  on.append("context", "En français.")
  expect(on.workspace()).toEqual({ context: "Je suis Zoé.\n\nEn français.", warnings: [] })
  expect(on.query("projects").map((page) => page.id)).toEqual([PROJECTLESS_ID])
})

test("« Sans projet » is called in the runner's language, and kept when renamed", () => {
  const on = board()
  const { pages } = ledger(on)
  ensureProjectless(on, "fr")
  expect(pages.page(PROJECTLESS_ID).title).toBe("Sans projet")
  pages.trash(PROJECTLESS_ID)
  ensureProjectless(on, "en")
  expect(pages.page(PROJECTLESS_ID).title).toBe("Unknown")
  pages.update(PROJECTLESS_ID, { Name: "Divers" })
  ensureProjectless(on, "fr")
  expect(pages.page(PROJECTLESS_ID).title).toBe("Divers")
})

// -- the ledger --------------------------------------------------------------

test("a ticket is read as a page with the columns of the board, at the console's address", () => {
  const on = board()
  const made = createTicket(on, "Ajouter X", { mission: "Fais X.", status: "ready", priority: 70, kind: "code" })
  const page = ledger(on, { console: "http://127.0.0.1:8787/" }).page(made.id)
  expect(page).toMatchObject({ title: "Ajouter X", public_id: "T-1", url: `http://127.0.0.1:8787/tickets/${made.id}` })
  expect(read(page, PROPERTIES.status)).toBe("ready")
  expect(read(page, PROPERTIES.priority)).toBe(70)
  expect(read(page, PROPERTIES.type)).toBe(TYPES.code)
  expect(read(page, PROPERTIES.pull_request)).toBeNull()
  expect(ledger(on, { language: "fr" }).text(made.id)).toBe("## Mission\n\nFais X.")
})

test("a ticket written through the ledger is a row, its page cut back into its parts", () => {
  const on = board()
  const written = ledger(on, { language: "fr", mask: (text) => text.replaceAll("secret", "••••") })
  const id = written.create("tickets", "Ajouter secret", { [PROPERTIES.status]: "draft" })
  written.replace(id, "## Mission\n\nFais Y.\n\n## Ce qui a été fait\n\nLe secret.")
  written.comment(id, "Une question ?")
  expect(getTicket(on, id)).toMatchObject({ title: "Ajouter ••••", mission: "Fais Y.", journal: "Le ••••." })
  setResult(on, id, "Livré.")
  const text = written.text(id)
  written.replace(id, text)
  expect(written.text(id)).toBe(text)
  expect(written.comments(id)).toMatchObject([{ text: "Une question ?", author: "ponos" }])
  written.trash(id)
  expect(getTicket(on, id)).toBeNull()
})

test("a project is named by its name or its id, and one nobody has is refused", () => {
  const on = board()
  const written = ledger(on)
  const site = written.create("projects", "Site")
  const id = written.create("tickets", "un", { [PROPERTIES.project]: "site" })
  expect(getTicket(on, id)?.project).toBe(site)
  expect(() => written.update(id, { [PROPERTIES.project]: "Nowhere" })).toThrow(StoreError)
})

test("a ready ticket whose moment has not come waits, and the daemon is told of one that may start", () => {
  const on = board()
  let told = 0
  const written = ledger(on, { nudge: () => (told += 1) })
  const status = (which: string) => getTicket(on, which)?.status
  const first = written.create("tickets", "un")
  const later = written.create("tickets", "deux", { [PROPERTIES.status]: "ready", [PROPERTIES.after]: [first] })
  expect([status(later), told]).toEqual(["waiting", 0])
  written.update(later, { [PROPERTIES.after]: [] })
  expect([status(later), told]).toEqual(["ready", 1])
  written.update(later, { [PROPERTIES.due]: new Date(Date.now() + 3_600_000) })
  expect(status(later)).toBe("waiting")
  written.update(later, { [PROPERTIES.due]: "2020-01-01" })
  expect(status(later)).toBe("ready")
})

test("a ticket changed by the columns of its row waits and nudges alike, and one that is not here throws", () => {
  const on = board()
  let told = 0
  const written = ledger(on, { nudge: () => (told += 1) })
  const id = written.create("tickets", "un")
  written.change(id, { status: "ready", scheduled: new Date(Date.now() + 3_600_000).toISOString() })
  expect([getTicket(on, id)?.status, told]).toEqual(["waiting", 0])
  written.change(id, { status: "ready", scheduled: "" })
  expect([getTicket(on, id)?.status, told]).toEqual(["ready", 1])
  expect(() => written.change("f".repeat(32), { title: "Personne" })).toThrow(Missing)
})

// -- the journal of the board ------------------------------------------------

test("the last conflict of each page is found however old it is", () => {
  const on = board()
  writeBoardJournal(on, [line("conflict", "a", "1"), line("conflict", "a", "2"), line("conflict", "b", "3")])
  writeBoardJournal(on, Array.from({ length: 60 }, (_, index) => line("seen", "c", String(index))))
  expect(boardJournal(on, 2).map((one) => one.detail)).toEqual(["58", "59"])
  expect(boardConflicts(on, "tickets").map((one) => one.detail)).toEqual(["2", "3"])
  expect(fingerprint({ properties: { a: 1, b: "x" } })).toBe(fingerprint({ properties: { b: "x", a: 1 } }))
})
