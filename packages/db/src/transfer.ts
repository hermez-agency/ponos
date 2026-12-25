/**
 * A whole Ponos in one archive, and the same archive read back into another — `transfer.py`.
 *
 * The copies taken before a migration are the file itself, for this machine and this version;
 * an export is what a person carries to another machine, a reinstallation, a drawer. It is one
 * zip: a `manifest.json` that says what it holds, and one JSON file per category, each a list
 * of rows per table, under the columns' own names.
 *
 * **By category, not by table.** A person picks “the tickets” or “the conversations”, not
 * `ticket_results`; what a category leaves out — the runs and their steps, the worktrees, the
 * logs, the caches, the library's files — is left out of every one. The conversations are the
 * one category not ticked by default: what was said to the assistant is more private.
 *
 * **Never a secret, and no case to tick for one.** The vault is not read for its values, and
 * `config.toml` is exported less the keys `SECRETS` names. What is exported instead are the
 * *names*, so that whoever imports knows what to type again. Every string also goes through
 * the masking, should a secret have found its way into a ticket's text.
 *
 * **An import never starts anything.** A ticket arrives in its status, except the four the
 * runner acts on by itself, which arrive as drafts; its « On » starts from the status it
 * arrives in (`watched`), so nothing runs for the move; a recurrence arrives switched off.
 *
 * **Merge by default.** A row whose identifier is already there is left as it is: identical it
 * is ignored, different it is a conflict, listed by its title. Page and ticket identifiers are
 * kept — the relations are made of them — and the rows SQLite numbers are given new numbers,
 * their children following them. Replacing empties the chosen categories first, which is why
 * it asks for a confirmation and copies `ponos.db` beside itself before it begins.
 *
 * **The preview is the import, rolled back**: what it says it would do is what the import
 * does — the configuration excepted, which is compared rather than written.
 */

import { closeSync, constants, existsSync, openSync, renameSync, rmSync } from "node:fs"
import { dirname } from "node:path"
import type { SQLInputValue } from "node:sqlite"

import { PROJECTLESS_ID, PROPERTIES, trim } from "@ponos/core"
import { ConfigError, type Environment, type Parsed, readRaw, SECRETS, withoutSecrets, type Writable } from "@ponos/core/agent"

import { stamp } from "./clock.ts"
import { type ConfigChange, type ConfigFile, isVaultFailure } from "./config-file.ts"
import type { Database, Orm } from "./database.ts"
import { errorCode, PRIVATE, privateDir, writePrivate } from "./disk.ts"
import { isDatabaseFailure } from "./errors.ts"
import { record, spelled } from "./json.ts"
import { takePublicId } from "./public-ids.ts"
import type { Vault } from "./vault.ts"
import { NotAnArchive, type ZipEntry, zipEntries, zipped } from "./zip.ts"

const KIND = "ponos-export"
/**
 * Raised the day a category changes shape in a way an older reader would get wrong; a newer
 * archive is refused, an older one read as far as it goes.
 */
export const EXPORT_FORMAT = 1
const OLDEST = 1

/** In the order they are shown and imported — a project before the tickets that point at it. */
export const EXPORTED = [
  "settings",
  "projects",
  "context",
  "memories",
  "goals",
  "schedules",
  "ideas",
  "skills",
  "tickets",
  "conversations",
] as const
export type Category = (typeof EXPORTED)[number]
export const EXPORTED_BY_DEFAULT: readonly Category[] = EXPORTED.filter((key) => key !== "conversations")

export const IMPORT_MODES = ["merge", "replace"] as const
export type ImportMode = (typeof IMPORT_MODES)[number]

/** The statuses the runner acts on by itself: a ticket in one of them arrives as a draft. */
const HELD = ["ready", "progress", "validated", "waiting"]

/**
 * What an archive may weigh, read whole and once unpacked: an export of years of tickets is a
 * few megabytes, and a zip that unpacks to more is not ours.
 */
export const MAX_ARCHIVE = 256 * 1024 * 1024
const MAX_UNPACKED = 1024 * 1024 * 1024

/** The board's collections each category of pages holds. */
const PAGES: Partial<Record<Category, readonly string[]>> = {
  projects: ["projects"],
  context: ["context", "agents"],
  goals: ["goals"],
  schedules: ["schedules"],
}

/** A column of bytes, written in JSON. */
const BYTES = "$base64"

/** An archive that cannot be read, or an import that cannot be made. */
export class TransferError extends Error {}

type Row = Record<string, unknown>
/** One category: its rows, by table — or the configuration. */
type Data = Record<string, unknown>

export interface ToTypeAgain {
  vault: unknown[]
  own: unknown[]
  config: unknown[]
}

export interface ExportManifest {
  kind: string
  format: number
  ponos: string
  created: string
  categories: Category[]
  counts: Partial<Record<Category, number>>
  secrets: ToTypeAgain
  excluded: string[]
}

/** The Ponos that is exported, or imported into. */
export interface TransferDesk {
  board: Database
  file: ConfigFile
  vault: Vault
  environment: Environment
  /** The version that writes or reads, as the archive says it. */
  version: string
}

/** The categories asked for, in their own order; the defaults for none said. */
export function chosenCategories(asked: readonly string[] | null | undefined): Category[] {
  if (!asked) return [...EXPORTED_BY_DEFAULT]
  const wanted = new Set(asked.map((key) => trim(key)).filter(Boolean))
  const unknown = [...wanted].filter((key) => !EXPORTED.some((known) => known === key)).toSorted()
  if (unknown.length > 0) {
    throw new TransferError(`no such category: ${unknown.join(", ")} — known: ${EXPORTED.join(", ")}`)
  }
  return EXPORTED.filter((key) => wanted.has(key))
}

// -- rows --------------------------------------------------------------------------

const isObject = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value)

function jsonable(value: unknown): unknown {
  return value instanceof Uint8Array ? { [BYTES]: Buffer.from(value).toString("base64") } : value
}

function stored(value: unknown): SQLInputValue {
  if (typeof value === "string" || typeof value === "number") return value
  if (typeof value === "boolean") return Number(value)
  if (value === null || value === undefined) return null
  if (isObject(value) && Object.keys(value).join() === BYTES) return Buffer.from(String(value[BYTES]), "base64")
  return spelled(value)
}

function rowsOf({ client }: Database, sql: string, ...args: unknown[]): Row[] {
  const found = client.prepare(sql).all(...args.map(stored))
  return found.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, jsonable(value)])))
}

const one = (board: Database, table: string, where: string, ...args: unknown[]): Row | undefined =>
  rowsOf(board, `SELECT * FROM ${table} WHERE ${where}`, ...args)[0]

const holds = (board: Database, table: string, where: string, ...args: unknown[]): boolean =>
  one(board, table, where, ...args) !== undefined

/**
 * Write one row, of the columns this schema has; its number. A column the archive has and this
 * table does not — a newer Ponos of the same format — is dropped, one it lacks takes its default.
 */
function insert({ client }: Database, table: string, row: Row, { renumbered = false } = {}): number {
  const known = client.prepare(`PRAGMA table_info(${table})`).all().map(({ name }) => String(name))
  const names = known.filter((name) => Object.hasOwn(row, name) && !(renumbered && name === "id"))
  if (names.length === 0) throw new TransferError(`a row of ${table} holds none of its columns`)
  const marks = names.map(() => "?").join(", ")
  const written = client.prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${marks})`)
  return Number(written.run(...names.map((name) => stored(row[name]))).lastInsertRowid)
}

/** Whether the row that is here says what the archive's does, of those columns. */
function same(here: Row, row: Row, ...columns: string[]): boolean {
  return columns.every((name) => !Object.hasOwn(row, name) || spelled(here[name] ?? null) === spelled(row[name]))
}

// -- export ------------------------------------------------------------------------

/** The rows of each category that is not of pages, table by table, in their own order. */
const TABLES: Partial<Record<Category, Readonly<Record<string, string>>>> = {
  memories: { memories: "id", memory_options: "name" },
  ideas: { idea_batches: "id", ideas: "id" },
  skills: { skills: "id", skill_files: "skill, path" },
  tickets: {
    tickets: "created_at, id",
    ticket_after: "ticket, after",
    ticket_comments: "id",
    ticket_results: "id",
    audit: "id",
    history: "id",
  },
  conversations: { chats: "created, id" },
}

function gather(board: Database, category: Category): Data {
  const collections = PAGES[category]
  if (!collections) {
    const tables = Object.entries(TABLES[category] ?? {})
    return Object.fromEntries(tables.map(([table, order]) => [table, rowsOf(board, `SELECT * FROM ${table} ORDER BY ${order}`)]))
  }
  const kept = `collection IN (${collections.map(() => "?").join(", ")}) AND trashed = 0`
  return {
    board_pages: rowsOf(board, `SELECT * FROM board_pages WHERE ${kept} ORDER BY created, id`, ...collections),
    board_comments: rowsOf(
      board,
      `SELECT * FROM board_comments WHERE page IN (SELECT id FROM board_pages WHERE ${kept}) ORDER BY at, id`,
      ...collections,
    ),
    ...(category === "projects" && {
      project_settings: rowsOf(board, "SELECT * FROM project_settings ORDER BY project"),
    }),
  }
}

/** The file as it is written, less its secrets, its whole numbers those of JSON. */
function settingsOf(raw: Parsed): Parsed {
  const plain = (value: unknown): unknown => {
    if (typeof value === "bigint") return Number(value)
    if (Array.isArray(value)) return value.map(plain)
    if (value instanceof Date) return value.toJSON()
    return isObject(value) ? Object.fromEntries(Object.entries(value).map(([key, held]) => [key, plain(held)])) : value
  }
  return plain(withoutSecrets(raw)) as Parsed
}

/** What each category counts as one item of it. */
const COUNTED: Partial<Record<Category, string>> = {
  memories: "memories",
  ideas: "ideas",
  skills: "skills",
  tickets: "tickets",
  conversations: "chats",
}

function countOf(category: Category, data: Data): number {
  if (category === "settings") return leaves(isObject(data["config"]) ? data["config"] : {}).length
  const rows = data[COUNTED[category] ?? "board_pages"]
  return Array.isArray(rows) ? rows.length : 0
}

/** What has to be typed again after an import: names, never a value. */
function toTypeAgain({ environment, vault }: TransferDesk): ToTypeAgain {
  let [entries, own]: [unknown[], string[]] = [[], []]
  try {
    entries = vault.entries().map(({ kind, name, projects, variables }) => ({ name, kind, variables, projects }))
    own = vault.ownNames()
  } catch (error) {
    if (!isVaultFailure(error)) throw error
  }
  const config = Object.entries(SECRETS)
    .filter(([, name]) => own.includes(name) || trim(environment[name] ?? ""))
    .map(([setting, name]) => ({ setting, name }))
  return { vault: entries, own: own.toSorted(), config }
}

export interface Exported {
  name: string
  archive: Buffer
  manifest: ExportManifest
}

const two = (value: number) => String(value).padStart(2, "0")

/** `2026-12-25-0930`, in UTC: how an archive is dated in its name. */
export function dated(at: Date): string {
  return `${at.toISOString().slice(0, 10)}-${two(at.getUTCHours())}${two(at.getUTCMinutes())}`
}

/** These categories in one archive — the defaults when none is said. */
export function exportPonos(desk: TransferDesk, categories?: readonly string[] | null): Exported {
  const { board, environment, file, vault, version } = desk
  const keys = chosenCategories(categories)
  const { masking } = vault
  // Ponos's own secrets, and those of the environment.
  for (const value of Object.values(file.keptSecrets())) masking.remember(value)
  for (const name of Object.values(SECRETS)) masking.remember(trim(environment[name] ?? ""))
  const data = board.read(() =>
    keys.map((key) => {
      const held = key === "settings" ? { config: settingsOf(readRaw(file.path)) } : gather(board, key)
      return [key, masking.masked(held) as Data] as const
    }),
  )
  const manifest: ExportManifest = {
    kind: KIND,
    format: EXPORT_FORMAT,
    ponos: version,
    created: stamp(),
    categories: keys,
    counts: Object.fromEntries(data.map(([key, held]) => [key, countOf(key, held)])),
    secrets: masking.masked(toTypeAgain(desk)) as ToTypeAgain,
    excluded: ["vault", "secrets", "runs", "logs", "worktrees", "caches", "library files"],
  }
  const archive = zipped([
    ["manifest.json", JSON.stringify(manifest, null, 2)],
    ...data.map(([key, held]) => [`${key}.json`, JSON.stringify(held)] as const),
  ])
  return { name: `ponos-export-${dated(new Date())}.zip`, archive, manifest }
}

// -- reading an archive --------------------------------------------------------------

export interface Archive {
  manifest: Row
  /** Each category it holds, in the order they are imported. */
  data: ReadonlyMap<Category, Data>
}

function member(entries: readonly ZipEntry[], name: string): unknown {
  // A name written twice is its last: what a zip says again replaces what it said.
  const found = entries.findLast((entry) => entry.name === name)
  if (!found) throw new TransferError(`the archive has no ${name}`)
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(found.read()))
  } catch (error) {
    throw new TransferError(`${name} in the archive is not JSON: ${error instanceof Error ? error.message : error}`, {
      cause: error,
    })
  }
}

/** The archive's manifest and categories, checked; throws `TransferError` saying why not. */
export function readExport(blob: Uint8Array, version: string): Archive {
  if (blob.length > MAX_ARCHIVE) {
    throw new TransferError(`the archive is larger than ${MAX_ARCHIVE / (1024 * 1024)} MB`)
  }
  let entries: ZipEntry[]
  try {
    entries = zipEntries(blob)
  } catch (error) {
    if (!(error instanceof NotAnArchive)) throw error
    throw new TransferError("this file is not a Ponos export: it is not a zip archive", { cause: error })
  }
  if (entries.reduce((sum, { size }) => sum + size, 0) > MAX_UNPACKED) {
    throw new TransferError("the archive unpacks to more than Ponos reads")
  }
  if (!entries.some(({ name }) => name === "manifest.json")) {
    throw new TransferError("this file is not a Ponos export: it has no manifest.json")
  }
  const manifest = member(entries, "manifest.json")
  if (!isObject(manifest) || manifest["kind"] !== KIND) {
    throw new TransferError("this file is not a Ponos export: its manifest says otherwise")
  }
  const { categories, format, ponos = "?" } = manifest
  if (typeof format !== "number" || !Number.isInteger(format)) {
    throw new TransferError("the export's manifest says no format version")
  }
  if (format > EXPORT_FORMAT) {
    throw new TransferError(
      `this export is in format ${format}, written by Ponos ${String(ponos)}; ` +
        `this Ponos (${version}) reads up to format ${EXPORT_FORMAT} — update it, then import again`,
    )
  }
  if (format < OLDEST) {
    throw new TransferError(
      `this export is in format ${format}, which this Ponos no longer reads ` +
        `(format ${OLDEST} at the oldest) — export it again from a recent Ponos`,
    )
  }
  if (!Array.isArray(categories)) throw new TransferError("the export's manifest lists no categories")
  const kept: readonly unknown[] = categories
  const data = EXPORTED.filter((key) => kept.includes(key)).map((key) => {
    const content = member(entries, `${key}.json`)
    if (!isObject(content)) throw new TransferError(`${key}.json in the archive is not an object`)
    return [key, content] as const
  })
  return { manifest, data: new Map(data) }
}

// -- import ------------------------------------------------------------------------

/** What one category came to. */
export interface Imported {
  key: Category
  count: number
  imported: number
  ignored: number
  conflicts: string[]
}

/** Thrown at the end of a preview, to cancel what it wrote. */
class RolledBack extends Error {}

function listed(data: Data, table: string): Row[] {
  const rows = data[table] || []
  if (!Array.isArray(rows)) throw new TransferError(`${table} in the archive is not a list`)
  return rows.filter(isObject)
}

/** What `replace` removes of a category before it writes the archive's. */
function empty({ client }: Database, category: Category): void {
  const collections = PAGES[category]
  if (!collections) {
    // Children first: `skill_files` before `skills`, what hangs from a ticket before it.
    for (const table of Object.keys(TABLES[category] ?? {}).toReversed()) client.exec(`DELETE FROM ${table}`)
    return
  }
  const kept = `collection IN (${collections.map(() => "?").join(", ")})`
  client.prepare(`DELETE FROM board_comments WHERE page IN (SELECT id FROM board_pages WHERE ${kept})`).run(...collections)
  client.prepare(`DELETE FROM board_pages WHERE ${kept}`).run(...collections)
  if (category === "projects") client.exec("DELETE FROM project_settings")
}

const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value))

/** A page as it is written: a recurrence arrives inactive, to be switched on by hand. */
function switchedOff(row: Row): Row {
  if (row["collection"] !== "schedules") return row
  const properties = record(text(row["properties"]) || "{}") ?? {}
  return { ...row, properties: spelled({ ...properties, [PROPERTIES.active]: false }) }
}

function importPages(board: Database, category: Category, data: Data, done: Imported): void {
  for (const row of listed(data, "board_pages")) {
    const { body, collection, id, title } = row
    if (!PAGES[category]?.some((kept) => kept === collection)) continue
    const here = one(board, "board_pages", "id = ?", id)
    if (!here) {
      insert(board, "board_pages", switchedOff(row))
      done.imported += 1
    } else if ([row, switchedOff(row)].some((written) => same(here, written, "collection", "title", "properties", "body"))) {
      done.ignored += 1
    } else if (collection === "context" && !trim(text(here["body"]))) {
      const written = board.client.prepare("UPDATE board_pages SET body = ?, edited = ? WHERE id = ?")
      written.run(text(body), stamp(), stored(id))
      done.imported += 1
    } else {
      done.conflicts.push(text(title) || text(id))
    }
  }
  for (const row of listed(data, "board_comments")) {
    const { id, page } = row
    if (holds(board, "board_pages", "id = ?", page) && !holds(board, "board_comments", "id = ?", id)) {
      insert(board, "board_comments", row)
    }
  }
  if (category !== "projects") return
  for (const row of listed(data, "project_settings")) {
    const here = one(board, "project_settings", "project = ?", row["project"])
    if (!here) insert(board, "project_settings", row)
    else if (!same(here, row, "settings")) done.conflicts.push(`${text(row["name"]) || text(row["project"])} (settings)`)
  }
}

function importMemories(board: Database, data: Data, done: Imported): void {
  for (const row of listed(data, "memories")) {
    const here = one(board, "memories", "scope = ? AND mark = ?", row["scope"], row["mark"])
    if (!here) {
      insert(board, "memories", row, { renumbered: true })
      done.imported += 1
    } else if (same(here, row, "text", "kind", "status")) {
      done.ignored += 1
    } else {
      done.conflicts.push(Array.from(text(row["text"])).slice(0, 80).join(""))
    }
  }
  for (const row of listed(data, "memory_options")) {
    const here = one(board, "memory_options", "name = ?", row["name"])
    if (!here) insert(board, "memory_options", row)
    else if (!same(here, row, "value")) done.conflicts.push(`option ${text(row["name"])}`)
  }
}

function importIdeas(board: Database, data: Data, done: Imported): void {
  const batches = new Map(listed(data, "idea_batches").map((row) => [row["id"], row]))
  const numbered = new Map<unknown, number>()
  const batchOf = (old: unknown): number | null => {
    const row = batches.get(old)
    if (old === null || !row) return null
    const known = numbered.get(old)
    if (known !== undefined) return known
    const here = one(board, "idea_batches", "created_at = ? AND scope = ? AND project = ?", row["created_at"], row["scope"], row["project"])
    const number = here ? Number(here["id"]) : insert(board, "idea_batches", row, { renumbered: true })
    numbered.set(old, number)
    return number
  }
  for (const row of listed(data, "ideas")) {
    const { created_at, project, scope, title } = row
    if (holds(board, "ideas", "scope = ? AND project = ? AND title = ? AND created_at = ?", scope, project, title, created_at)) {
      done.ignored += 1
      continue
    }
    insert(board, "ideas", { ...row, batch: batchOf(row["batch"]) }, { renumbered: true })
    done.imported += 1
  }
}

function importSkills(board: Database, data: Data, done: Imported): void {
  const files = Map.groupBy(listed(data, "skill_files"), ({ skill }) => skill)
  for (const row of listed(data, "skills")) {
    const here = one(board, "skills", "name = ?", row["name"])
    if (here) {
      if (same(here, row, "description", "scope")) done.ignored += 1
      else done.conflicts.push(text(row["name"]))
      continue
    }
    const skill = insert(board, "skills", row, { renumbered: true })
    for (const kept of files.get(row["id"]) ?? []) insert(board, "skill_files", { ...kept, skill })
    done.imported += 1
  }
}

function importTickets(board: Database, orm: Orm, data: Data, done: Imported): void {
  const taken = new Set<unknown>()
  for (const row of listed(data, "tickets")) {
    const id = text(row["id"])
    const here = one(board, "tickets", "id = ?", id)
    if (here) {
      if (same(here, row, "title", "mission", "result", "journal")) done.ignored += 1
      else done.conflicts.push(text(row["title"]) || id)
      continue
    }
    const said = text(row["status"]) || "draft"
    const status = HELD.includes(said) ? "draft" : said
    // Numbered here, whatever the archive says: its `PON-12` may be this board's already.
    const numbered = takePublicId(orm, text(row["project"]) || PROJECTLESS_ID)
    insert(board, "tickets", { ...row, status, progress: "", waiting: 0, ...numbered })
    // The « On » starts from the status the ticket arrives in: the import is no change of status.
    board.client.prepare("INSERT OR REPLACE INTO watched (ticket, status, depth, at) VALUES (?, ?, 0, ?)").run(id, status, stamp())
    taken.add(id)
    done.imported += 1
  }
  for (const { after, ticket } of listed(data, "ticket_after")) {
    if (!taken.has(ticket)) continue
    board.client.prepare("INSERT OR IGNORE INTO ticket_after (ticket, after) VALUES (?, ?)").run(stored(ticket), stored(after))
  }
  for (const table of ["ticket_comments", "ticket_results", "audit", "history"]) {
    for (const row of listed(data, table)) if (taken.has(row["ticket"])) insert(board, table, row, { renumbered: true })
  }
}

function importConversations(board: Database, data: Data, done: Imported): void {
  for (const row of listed(data, "chats")) {
    const here = one(board, "chats", "id = ?", row["id"])
    if (!here) {
      insert(board, "chats", row)
      done.imported += 1
    } else if (same(here, row, "messages")) {
      done.ignored += 1
    } else {
      done.conflicts.push(text(row["title"]) || text(row["id"]))
    }
  }
}

function importInto(board: Database, orm: Orm, category: Category, data: Data, done: Imported): void {
  if (category === "memories") importMemories(board, data, done)
  else if (category === "ideas") importIdeas(board, data, done)
  else if (category === "skills") importSkills(board, data, done)
  else if (category === "tickets") importTickets(board, orm, data, done)
  else if (category === "conversations") importConversations(board, data, done)
  else importPages(board, category, data, done)
}

// -- the configuration ---------------------------------------------------------------

interface Leaf {
  table: string
  key: string
  value: unknown
}

/** Every value of a parsed file; tables followed, their names joined by dots. */
function leaves(raw: Parsed, table = ""): Leaf[] {
  return Object.entries(raw).flatMap(([key, value]) => {
    if (isObject(value)) return leaves(value, table ? `${table}.${key}` : key)
    return table ? [{ table, key, value }] : []
  })
}

const nameOf = ({ key, table }: Pick<Leaf, "key" | "table">) => `${table}.${key}`

/** The edits the file is to go through, and the conflicts a merge leaves alone. */
function settingsChanges(file: ConfigFile, data: Data, mode: ImportMode, done: Imported): ConfigChange[] {
  const wanted = data["config"] || {}
  if (!isObject(wanted)) throw new TransferError("settings.json in the archive holds no configuration")
  const current = leaves(settingsOf(readRaw(file.path)))
  const here = new Map(current.map((leaf) => [nameOf(leaf), leaf.value]))
  const given = leaves(wanted)
  const changes: ConfigChange[] = []
  for (const leaf of given) {
    const [name, value] = [nameOf(leaf), leaf.value as Writable]
    if (Object.hasOwn(SECRETS, name)) continue
    if (here.has(name) && spelled(here.get(name)) === spelled(value)) {
      done.ignored += 1
    } else if (!here.has(name) || mode === "replace") {
      changes.push({ table: leaf.table, key: leaf.key, value })
      done.imported += 1
    } else {
      done.conflicts.push(name)
    }
  }
  if (mode === "merge") return changes
  const named = new Set(given.map(nameOf))
  const gone = current.filter((leaf) => !named.has(nameOf(leaf)))
  return [...changes, ...gone.map(({ key, table }) => ({ table, key, value: null }))]
}

function applySettings(file: ConfigFile, changes: readonly ConfigChange[]): void {
  if (changes.length === 0) return
  if (!existsSync(file.path)) {
    privateDir(dirname(file.path))
    writePrivate(file.path, "")
  }
  file.edit(changes)
}

// -- the whole import ------------------------------------------------------------------

/** A copy of the board as it is now, beside it: what `replace` takes before it starts. */
function copied({ client, location }: Database): string {
  const copy = `${location}.before-import-${dayAndTime(new Date())}.bak`
  const writing = `${copy}.${process.pid}`
  try {
    closeSync(openSync(writing, constants.O_CREAT | constants.O_RDWR | constants.O_TRUNC, PRIVATE))
    client.prepare("VACUUM INTO ?").run(writing)
    renameSync(writing, copy)
  } catch (error) {
    rmSync(writing, { force: true })
    throw new TransferError(`cannot copy ${location} before replacing: ${error instanceof Error ? error.message : error}`, {
      cause: error,
    })
  }
  return copy
}

/** `20261225-093012`, in UTC: how what an import displaced is dated. */
export function dayAndTime(at: Date): string {
  return at.toISOString().slice(0, 19).replaceAll(/[-:]/g, "").replace("T", "-")
}

export interface ImportAsked {
  /** Every category the archive holds, when none is said. */
  categories?: readonly string[] | null
  mode?: string
  /** Without it, what the import would do is said and nothing is written. */
  apply?: boolean
  /** What replacing asks for. */
  confirmed?: boolean
}

export interface ImportSaid {
  applied: boolean
  mode: ImportMode
  format: unknown
  ponos: string
  created: string
  available: Category[]
  chosen: Category[]
  categories: Imported[]
  backup: string
  secrets: ToTypeAgain
}

/** Import the chosen categories of an archive, or preview it. */
export function importPonos(desk: TransferDesk, { data, manifest }: Archive, asked: ImportAsked = {}): ImportSaid {
  const { board, file } = desk
  const { apply = false, categories = null, confirmed = false } = asked
  const mode = IMPORT_MODES.find((known) => known === (asked.mode ?? "merge"))
  if (!mode) throw new TransferError(`no such mode: ${asked.mode} — ${IMPORT_MODES.join(" or ")}`)
  const available = [...data.keys()]
  const chosen = categories ? chosenCategories(categories).filter((key) => data.has(key)) : available
  if (apply && mode === "replace" && !confirmed) {
    throw new TransferError("replacing what is here asks for an explicit confirmation")
  }
  const backup = apply && mode === "replace" ? copied(board) : ""
  const outcomes = [...data].map(([key, held]): Imported => ({ key, count: countOf(key, held), imported: 0, ignored: 0, conflicts: [] }))
  let changes: ConfigChange[] = []
  try {
    board.write((orm) => {
      for (const done of outcomes.filter(({ key }) => chosen.includes(key))) {
        const held = data.get(done.key) ?? {}
        if (done.key === "settings") {
          changes = settingsChanges(file, held, mode, done)
          continue
        }
        if (mode === "replace") empty(board, done.key)
        importInto(board, orm, done.key, held, done)
      }
      if (!apply) throw new RolledBack()
    })
  } catch (error) {
    if (isDatabaseFailure(error)) {
      const why = error instanceof Error ? error.message : String(error)
      throw new TransferError(`the import was cancelled, nothing was written: ${why}`, { cause: error })
    }
    if (!(error instanceof RolledBack)) throw error
  }
  if (apply) {
    try {
      applySettings(file, changes)
    } catch (error) {
      if (!(error instanceof ConfigError) && !errorCode(error)) throw error
      const settings = outcomes.find(({ key }) => key === "settings")
      settings?.conflicts.push(`refused: ${error instanceof Error ? error.message : String(error)}`)
      if (settings) settings.imported = 0
    }
  }
  return {
    applied: apply,
    mode,
    format: manifest["format"],
    ponos: text(manifest["ponos"]),
    created: text(manifest["created"]),
    available,
    chosen,
    categories: outcomes,
    backup,
    secrets: secretsOf(manifest),
  }
}

function secretsOf({ secrets }: Row): ToTypeAgain {
  const said = isObject(secrets) ? secrets : {}
  const names = (key: string): unknown[] => (Array.isArray(said[key]) ? said[key] : [])
  return { vault: names("vault"), own: names("own"), config: names("config") }
}
