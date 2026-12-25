/** The cases of `tests/test_transfer.py`, and an archive of each program read by the other. */

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { installation, readRaw } from "@ponos/core/agent"
import { expect, test } from "vitest"

import {
  type Archive,
  ConfigFile,
  createTicket,
  type Database,
  EXPORTED,
  EXPORTED_BY_DEFAULT,
  exportPonos,
  type ImportAsked,
  importPonos,
  listTickets,
  Memories,
  readExport,
  Skills,
  type TransferDesk,
  TransferError,
} from "../src/index.ts"
import { zipEntries, zipped } from "../src/zip.ts"
import { board, type Home, home, python, vault } from "./support.ts"

const [TICKET, OTHER, PROJECT, GOAL, SCHEDULE] = ["a", "b", "c", "d", "e"].map((one) => one.repeat(32)) as [
  string,
  string,
  string,
  string,
  string,
]
const TELEGRAM = "tg-SECRET-0123456789"
const OPENROUTER = "sk-or-v1-SECRETSECRETSECRET"
const ENTRY = "entry-SECRET-value-42"
const STAMP = "2026-11-01T09:00:00+00:00"
const VERSION = "0.0.0-test"

/** An empty Ponos of its own, state and configuration. */
function ponos(at: Home = home()): TransferDesk & { at: Home } {
  const own = vault(at)
  const file = new ConfigFile(own, installation(at.environment, at.environment["HOME"]))
  return { at, board: board(at.state), vault: own, file, environment: at.environment, version: VERSION }
}

/** A Ponos with something of every category, secrets included. */
function filled(): ReturnType<typeof ponos> {
  const desk = ponos()
  const { client } = desk.board
  writeFileSync(
    desk.file.path,
    `[runner]\ninterval_seconds = 42\n\n[budget]\ndaily_usd = 12.5\nper_ticket_usd = 5.0\n\n[openrouter]\nkey = "${OPENROUTER}"\n`,
  )
  desk.vault.keepOwn({ PONOS_TELEGRAM_TOKEN: TELEGRAM })
  desk.vault.create({ name: "DEPLOY_KEY", kind: "token", values: { value: ENTRY }, projects: [PROJECT] })
  const page = client.prepare(
    "INSERT INTO board_pages (id, collection, title, properties, body, created, edited) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
  page.run(PROJECT, "projects", "Site", '{"Path": "/w/site"}', "", STAMP, STAMP)
  page.run(GOAL, "goals", "Launch", "{}", "the launch", STAMP, STAMP)
  const weekly = { Active: true, Cadence: "Weekly", Nom: "Été", Project: [PROJECT] }
  page.run(SCHEDULE, "schedules", "Weekly", JSON.stringify(weekly), "check the site", STAMP, STAMP)
  page.run("context", "context", "Context", "{}", "I sell bikes.", STAMP, STAMP)
  client
    .prepare("INSERT INTO board_comments (id, page, body, at) VALUES ('comment1', ?, 'à voir', ?)")
    .run(GOAL, STAMP)
  client
    .prepare("INSERT INTO project_settings (project, name, settings) VALUES (?, 'Site', ?)")
    .run(PROJECT, JSON.stringify({ validation: { code: true }, vault: { entries: { DEPLOY_KEY: "" } } }))
  const ticket = client.prepare(
    "INSERT INTO tickets (id, title, project, status, mission, result, goal, on_change, created_at, edited_at)" +
      " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  )
  ticket.run(TICKET, "Ready one", PROJECT, "ready", "do it", "", GOAL, "say hi", STAMP, STAMP)
  ticket.run(OTHER, "Done one", PROJECT, "done", `token ${TELEGRAM}`, "made", "", "", STAMP, STAMP)
  client.prepare("INSERT INTO ticket_after (ticket, after) VALUES (?, ?)").run(TICKET, OTHER)
  client.prepare("INSERT INTO ticket_comments (ticket, author, text, at) VALUES (?, 'me', 'well done', ?)").run(OTHER, STAMP)
  client.prepare("INSERT INTO ticket_results (ticket, version, text, at) VALUES (?, 1, 'made', ?)").run(OTHER, STAMP)
  client.exec(`INSERT INTO chats (id, title, messages) VALUES ('chat1', 'Talk', '[{"role": "user"}]')`)
  const { lastInsertRowid: batch } = client
    .prepare("INSERT INTO idea_batches (scope, created_at, cost_usd) VALUES ('global', ?, 0.25)")
    .run(STAMP)
  client
    .prepare("INSERT INTO ideas (batch, scope, kind, title, created_at) VALUES (?, 'global', 'x', 'An idea', ?)")
    .run(batch, STAMP)
  new Memories(desk.board).add({ text: "The client reads French only.", kind: "preference", scope: PROJECT })
  new Skills(desk.board).create({ name: "deploy", description: "how to deploy", body: "# Deploy\n" })
  return desk
}

const row = ({ board: { client } }: { board: Database }, sql: string, ...args: string[]) => {
  const found = client.prepare(sql).get(...args)
  return found ? Object.values(found) : null
}
const everything = (desk: TransferDesk) => exportPonos(desk, EXPORTED)
const readFrom = (desk: TransferDesk, categories?: readonly string[]): Archive =>
  readExport(exportPonos(desk, categories ?? EXPORTED).archive, VERSION)
const brought = (desk: TransferDesk, archive: Archive, asked: ImportAsked = {}) =>
  importPonos(desk, archive, { apply: true, ...asked })

test("an export imported into an empty Ponos gives back the same data", () => {
  const desk = filled()
  const { archive, manifest, name } = everything(desk)
  expect(name).toMatch(/^ponos-export-\d{4}-\d\d-\d\d-\d{4}\.zip$/)
  expect(manifest).toMatchObject({ format: 1, counts: { tickets: 2, conversations: 1, settings: 3 } })

  const there = ponos()
  const read = readExport(archive, VERSION)
  const said = brought(there, read)
  expect(said).toMatchObject({ applied: true, mode: "merge" })
  expect(said.categories.find(({ key }) => key === "tickets")).toMatchObject({ imported: 2, conflicts: [] })

  const same = (sql: string, ...args: string[]) => expect(row(there, sql, ...args), sql).toEqual(row(desk, sql, ...args))
  same("SELECT title, project, goal FROM tickets WHERE id = ?", OTHER)
  same("SELECT project, goal, on_change FROM tickets WHERE id = ?", TICKET)
  same("SELECT after FROM ticket_after WHERE ticket = ?", TICKET)
  same("SELECT text FROM ticket_comments WHERE ticket = ?", OTHER)
  same("SELECT text FROM ticket_results WHERE ticket = ?", OTHER)
  same("SELECT title FROM board_pages WHERE id = ?", PROJECT)
  same("SELECT body FROM board_pages WHERE id = ?", GOAL)
  same("SELECT body FROM board_pages WHERE id = 'context'")
  same("SELECT settings FROM project_settings WHERE project = ?", PROJECT)
  same("SELECT text, scope FROM memories")
  same("SELECT content FROM skill_files")
  same("SELECT title, messages FROM chats WHERE id = 'chat1'")
  same("SELECT i.title, b.cost_usd FROM ideas i JOIN idea_batches b ON b.id = i.batch")
  expect(readRaw(there.file.path)).toEqual({ runner: { interval_seconds: 42n }, budget: { daily_usd: 12.5, per_ticket_usd: 5n } })

  for (const category of brought(there, read).categories) expect(category).toMatchObject({ imported: 0, conflicts: [] })
})

test("imported tickets are numbered by the board they arrive on", () => {
  const archive = readFrom(filled())
  const there = ponos()
  createTicket(there.board, "already here", { project: PROJECT })
  brought(there, archive)
  const numbers = listTickets(there.board).map(({ prefix, number }) => `${prefix}-${number}`)
  expect(numbers).toHaveLength(3)
  expect(new Set(numbers).size).toBe(3)
})

test("no value of the vault, nor any secret, is in the archive", () => {
  const { archive, manifest } = everything(filled())
  const text = zipEntries(archive).map((entry) => Buffer.from(entry.read()).toString()).join("\n")
  for (const secret of [TELEGRAM, OPENROUTER, ENTRY]) expect(text).not.toContain(secret)
  expect(manifest.secrets).toEqual({
    vault: [{ name: "DEPLOY_KEY", kind: "token", variables: ["DEPLOY_KEY"], projects: [PROJECT] }],
    own: ["PONOS_TELEGRAM_TOKEN"],
    config: [{ setting: "notify.telegram.token", name: "PONOS_TELEGRAM_TOKEN" }],
  })
})

test("an import starts no ticket and no recurrence", () => {
  const there = ponos()
  brought(there, readFrom(filled()))
  expect(row(there, "SELECT status FROM tickets WHERE id = ?", TICKET)).toEqual(["draft"])
  expect(row(there, "SELECT status FROM tickets WHERE id = ?", OTHER)).toEqual(["done"])
  const [properties] = row(there, "SELECT properties FROM board_pages WHERE id = ?", SCHEDULE) ?? []
  expect(JSON.parse(String(properties))).toMatchObject({ Active: false, Cadence: "Weekly", Nom: "Été" })
  // The « On » sees the ticket as it arrived: no change, nothing run.
  expect(row(there, "SELECT status, depth FROM watched WHERE ticket = ?", TICKET)).toEqual(["draft", 0])
})

test("the conversations are left out unless asked", () => {
  const desk = filled()
  const { archive, manifest } = exportPonos(desk)
  expect(manifest.categories).toEqual(EXPORTED_BY_DEFAULT)
  expect(zipEntries(archive).map(({ name }) => name)).not.toContain("conversations.json")
  const without = EXPORTED_BY_DEFAULT.filter((key) => key !== "tickets")
  expect(exportPonos(desk, without).manifest.categories).not.toContain("tickets")
  expect(() => exportPonos(desk, ["vault"])).toThrow("no such category: vault — known: settings, projects,")
})

test("a merge lists conflicts and replaces nothing, and a preview writes nothing", () => {
  const desk = filled()
  const archive = readFrom(desk, ["tickets"])
  desk.board.client.prepare("UPDATE tickets SET title = 'Renamed here' WHERE id = ?").run(OTHER)
  desk.board.client.prepare("DELETE FROM tickets WHERE id = ?").run(TICKET)
  const preview = importPonos(desk, archive)
  expect(preview).toMatchObject({ applied: false, categories: [{ key: "tickets", imported: 1, conflicts: ["Done one"] }] })
  expect(row(desk, "SELECT 1 FROM tickets WHERE id = ?", TICKET)).toBeNull()
  brought(desk, archive)
  expect(row(desk, "SELECT title FROM tickets WHERE id = ?", OTHER)).toEqual(["Renamed here"])
  expect(row(desk, "SELECT 1 FROM tickets WHERE id = ?", TICKET)).toEqual([1])
})

test("replacing asks for a confirmation, and copies the database first", () => {
  const desk = filled()
  const archive = readFrom(desk, ["settings", "tickets"])
  desk.board.client.prepare("UPDATE tickets SET title = 'Renamed here' WHERE id = ?").run(OTHER)
  desk.file.edit([{ table: "web", key: "port", value: 9000 }])
  expect(() => brought(desk, archive, { mode: "replace" })).toThrow(TransferError)
  const { backup } = brought(desk, archive, { mode: "replace", confirmed: true })
  expect(existsSync(backup)).toBe(true)
  expect(statSync(backup).mode & 0o077).toBe(0)
  expect(row(desk, "SELECT title FROM tickets WHERE id = ?", OTHER)).toEqual(["Done one"])
  expect(readRaw(desk.file.path)["web"]).toEqual({})
})

test("an archive of a newer format, or none at all, is refused in words", () => {
  const newer = JSON.stringify({ kind: "ponos-export", format: 99, ponos: "9.0.0", categories: [] })
  const refusals: [Buffer, string][] = [
    [Buffer.from("not a zip"), "not a zip"],
    [zipped([["other.json", "{}"]]), "no manifest"],
    [zipped([["manifest.json", "{"]]), "manifest.json in the archive is not JSON"],
    [zipped([["manifest.json", newer]]), "format 99, written by Ponos 9.0.0"],
  ]
  for (const [blob, said] of refusals) expect(() => readExport(blob, VERSION)).toThrow(said)
})

// -- the two programs ----------------------------------------------------------------

/** What an import leaves on a board, each clock apart: `watched`, « Sans projet », the counters included. */
function tablesOf(at: Home): unknown {
  const kept = JSON.stringify(python(at, "dump"))
  return JSON.parse(kept.replaceAll(/\d{4}-\d\d-\d\dT(?!09:00:00\+00:00)[\d:.]+\+00:00/g, "NOW"))
}

test("each program writes the same archive, and reads the other's without losing anything", { timeout: 60_000 }, () => {
  const desk = filled()
  const path = (name: string) => join(desk.at.state, name)
  const manifest = python(desk.at, "transfer-export", path("python.zip")) as Record<string, unknown>
  const mine = everything(desk)
  writeFileSync(path("here.zip"), mine.archive)
  const [theirs, ours] = ["python.zip", "here.zip"].map((name) => readExport(readFileSync(path(name)), VERSION))
  if (!theirs || !ours) throw new Error("two archives")
  expect([...ours.data]).toEqual([...theirs.data])
  expect({ ...mine.manifest, created: "", ponos: "" }).toEqual({ ...manifest, created: "", ponos: "" })

  // Each archive, imported by each program into a Ponos of its own; then again, replacing it.
  const [readHere, readThere, pythonAlone] = [ponos(), home(), home()]
  const said = brought(readHere, theirs)
  const answers = [python(readThere, "transfer-import", path("here.zip"), "merge"), python(pythonAlone, "transfer-import", path("python.zip"), "merge")]
  for (const answer of answers) expect(answer).toMatchObject({ categories: said.categories, chosen: said.chosen, secrets: said.secrets })
  const expected = tablesOf(pythonAlone)
  expect(tablesOf(readHere.at)).toEqual(expected)
  expect(tablesOf(readThere)).toEqual(expected)
  expect(readFileSync(readHere.file.path, "utf8")).toBe(readFileSync(join(readThere.config, "config.toml"), "utf8"))

  expect(brought(readHere, theirs, { mode: "replace", confirmed: true }).categories).toEqual(
    (python(pythonAlone, "transfer-import", path("python.zip"), "replace") as { categories: unknown }).categories,
  )
  expect(tablesOf(readHere.at)).toEqual(tablesOf(pythonAlone))
})
