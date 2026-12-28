/**
 * What a file has been through, and what it still has to — `db.migrate`.
 *
 * **The Python's migrations are the baseline.** The 72 that made this file are not
 * written again: a new file is made as they leave one (`baseline.ts`), under the same
 * names, and a file that has been through all of them is carried on from there. One that
 * stopped before is refused: the Python that wrote it is what brings it up to date.
 *
 * **Those of the rewrite follow them**, in `MIGRATIONS`, by the same rules. A file keeps
 * the name of each one it went through, and only a name that is missing is applied,
 * wherever it sits: counting alone once applied a branch's migration twice. Each runs in
 * its own `BEGIN IMMEDIATE`, with its name and `user_version` written inside: one that
 * throws leaves the file as it was, and of two processes starting together the second
 * finds nothing left to do.
 *
 * **While the Python is delivered, `MIGRATIONS` stays empty.** It refuses a file that has
 * been through a migration it does not know, and going back to it is what the shared file
 * is for: until the switch a change of the tables is written in `db.py`, then
 * `scripts/db_schema.py` run.
 *
 * **A file newer than the code is refused, not read**: an old runner would write into
 * tables it does not know the shape of.
 */

import { closeSync, constants, openSync, readdirSync, renameSync, rmSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { PROJECTLESS_ID, PROJECTLESS_NAMES } from "@ponos/core"

import { BASELINE, BOARD_STATEMENTS } from "./baseline.ts"
import { preciseStamp, stamp } from "./clock.ts"
import { PRIVATE } from "./disk.ts"
import { DatabaseError } from "./errors.ts"

export interface Migration {
  /** What a file remembers it by: never changed once released. */
  name: string
  up: (client: DatabaseSync) => void
}

/** Appended to, never edited. Empty until the switch: see above. */
export const MIGRATIONS: readonly Migration[] = []

/** The version of a file this code has brought up to date. */
export const KNOWN_VERSION = BASELINE.length + MIGRATIONS.length

/** How many copies taken before a migration stay beside the file. */
const BACKUPS_KEPT = 3

/** The file was written by a newer Ponos than the one running. */
export class TooNew extends DatabaseError {}

/** The file stopped before the last of the Python's migrations. */
export class TooOld extends DatabaseError {}

function rows(client: DatabaseSync, statement: string, ...values: string[]): Record<string, unknown>[] {
  return client.prepare(statement).all(...values)
}

/** How many migrations the file says it has been through. */
export function version(client: DatabaseSync): number {
  return Number(rows(client, "PRAGMA user_version")[0]?.["user_version"] ?? 0)
}

/** Their names, in the order the file went through them; null for a file that names none. */
export function applied(client: DatabaseSync): string[] | null {
  const named = rows(client, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations'")
  if (named.length === 0) return null
  return rows(client, "SELECT name FROM migrations ORDER BY rowid").map((row) => String(row["name"]))
}

function pathOf(client: DatabaseSync): string {
  return client.location() ?? "the database"
}

/** Throws for a file this code must not touch; the names it has still to go through otherwise. */
function pending(client: DatabaseSync, migrations: readonly Migration[]): string[] {
  const names = [...BASELINE, ...migrations.map((migration) => migration.name)]
  const [found, done, path] = [version(client), applied(client), pathOf(client)]
  if (done === null && found === 0) return names
  const known = done ?? names.slice(0, found)
  const unknown = known.filter((name) => !names.includes(name))
  if (unknown.length > 0) {
    throw new TooNew(
      `${path} has been through ${unknown.join(", ")}, which this Ponos does not know — it was ` +
        "written by a newer version, or by another branch's code. Update Ponos rather than let this one write into it",
    )
  }
  if (found > known.length) {
    throw new TooNew(
      `${path} is at schema version ${found} and this Ponos knows ${known.length} of its migrations — ` +
        "it was written by a newer version. Update Ponos rather than let an older one write into it",
    )
  }
  const missing = names.filter((name) => !known.includes(name))
  const before = missing.filter((name) => BASELINE.includes(name))
  if (before.length > 0 || done === null) {
    throw new TooOld(
      `${path} is at schema version ${found} and has not been through ${before.join(", ") || "the naming of its migrations"}: ` +
        "open it once with the last Python version of Ponos (1.1.0), which brings it up to date",
    )
  }
  return missing
}

function within(client: DatabaseSync, work: () => void): void {
  client.exec("BEGIN IMMEDIATE")
  try {
    work()
    client.exec("COMMIT")
  } catch (error) {
    if (client.isTransaction) client.exec("ROLLBACK")
    throw error
  }
}

function remember(client: DatabaseSync, name: string): void {
  client.prepare("INSERT INTO migrations (name, at) VALUES (?, ?)").run(name, stamp())
}

/** A new file, as the Python's migrations leave one: its tables, their names, « Sans projet ». */
function create(client: DatabaseSync): void {
  for (const statement of BOARD_STATEMENTS) client.exec(statement)
  for (const name of BASELINE) remember(client, name)
  const now = preciseStamp()
  client
    .prepare("INSERT INTO board_pages (id, collection, title, properties, created, edited) VALUES (?, 'projects', ?, ?, ?, ?)")
    // Spelled as the Python spells it: an import compares the two as text.
    .run(PROJECTLESS_ID, PROJECTLESS_NAMES.en, '{"Shelved":false}', now, now)
  client.exec(`PRAGMA user_version = ${BASELINE.length}`)
}

/** The copies taken of `location` before a migration, newest version first. */
export function backups(location: string): { version: number; path: string }[] {
  const opening = `${basename(location)}.v`
  return readdirSync(dirname(location))
    .filter((name) => name.startsWith(opening) && /^\d+\.bak$/.test(name.slice(opening.length)))
    .map((name) => ({ version: Number.parseInt(name.slice(opening.length), 10), path: join(dirname(location), name) }))
    .toSorted((one, other) => other.version - one.version)
}

/**
 * Copy the file as it is to `<name>.v<version>.bak`, and keep the last few. Written under
 * another name and then renamed: a copy is whole or absent.
 */
function backUp(client: DatabaseSync): void {
  const [found, location] = [version(client), client.location()]
  if (!found || !location) return
  const copy = `${location}.v${found}.bak`
  const writing = `${copy}.${process.pid}`
  try {
    closeSync(openSync(writing, constants.O_CREAT | constants.O_RDWR | constants.O_TRUNC, PRIVATE))
    client.prepare("VACUUM INTO ?").run(writing)
    renameSync(writing, copy)
  } catch (error) {
    rmSync(writing, { force: true })
    const why = error instanceof Error ? error.message : String(error)
    throw new DatabaseError(`cannot copy ${location} to ${copy} before migrating it: ${why}`, { cause: error })
  }
  for (const old of backups(location).slice(BACKUPS_KEPT)) rmSync(old.path, { force: true })
}

/** Take the file through every migration it has not been through; its version. */
export function migrate(client: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): number {
  if (pending(client, migrations).length === 0) return version(client)
  backUp(client)
  // Each is asked for again under the write lock: another process may have applied it
  // while we were waiting.
  within(client, () => {
    if (pending(client, migrations).includes(BASELINE[0] ?? "")) create(client)
  })
  for (const migration of migrations) {
    within(client, () => {
      if (!pending(client, migrations).includes(migration.name)) return
      migration.up(client)
      remember(client, migration.name)
      client.exec(`PRAGMA user_version = ${applied(client)?.length ?? 0}`)
    })
  }
  return version(client)
}

/**
 * How the migrations the file went through differ from this code's list, "" when they do
 * not. Another order alone is no harm — a branch's, before it was rebased; whether the
 * tables are the code's is `drift`'s to say.
 */
export function disorder(client: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): string {
  const names = [...BASELINE, ...migrations.map((migration) => migration.name)]
  const done = applied(client) ?? []
  const missing = names.filter((name) => !done.includes(name))
  const unknown = done.filter((name) => !names.includes(name))
  const said = [
    ...(missing.length > 0 ? [`missing ${missing.join(", ")}`] : []),
    ...(unknown.length > 0 ? [`unknown to this code: ${unknown.join(", ")}`] : []),
  ]
  if (said.length > 0) return said.join("; ")
  const place = names.findIndex((name, index) => done[index] !== name)
  if (place < 0) return ""
  return (
    `applied in another order than this code's — ${done[place]} as number ${place + 1}, ` +
    `where this code has ${names[place]}: migrated by another branch's code`
  )
}

/** What the file's schema lacks of the code's, and the statements that add it. */
export interface Drift {
  said: string[]
  /** Empty when a column differs: only what is missing whole can be made without touching a row. */
  repair: string[]
}

/** Each column's type, NOT NULL, default and rank in the key — not its place in the table. */
function columns(client: DatabaseSync, table: string): Map<string, string> {
  const found = rows(client, "SELECT * FROM pragma_table_info(?)", table)
  return new Map(
    found.map((row) => [String(row["name"]), JSON.stringify([row["type"], row["notnull"], row["dflt_value"], row["pk"]])]),
  )
}

/** The statement behind each table or index, on one line; SQLite's own have none. */
function made(client: DatabaseSync, kind: "table" | "index"): Map<string, string> {
  const found = rows(
    client,
    "SELECT name, sql FROM sqlite_master WHERE type = ? AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
    kind,
  )
  return new Map(found.map((row) => [String(row["name"]), String(row["sql"]).trim().split(/\s+/).join(" ")]))
}

/**
 * How the file's tables differ from those made on an empty one. A name is not the table
 * it stands for: `mends`, filled in by rank, once stood for a branch's `repairs`, and
 * every read of it failed for two months. What this code does not know is left out.
 */
export function drift(client: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): Drift {
  const expected = new DatabaseSync(":memory:")
  try {
    migrate(expected, migrations)
    const [said, repair]: [string[], string[]] = [[], []]
    let altered = false
    const held = made(client, "table")
    for (const [table, statement] of made(expected, "table")) {
      if (!held.has(table)) {
        said.push(`table ${table} is missing`)
        repair.push(statement)
        continue
      }
      const [wanted, found] = [columns(expected, table), columns(client, table)]
      const differing = [
        ...[...wanted.keys()].filter((name) => !found.has(name)).map((name) => `column ${table}.${name} is missing`),
        ...[...found]
          .filter(([name, declared]) => wanted.get(name) !== declared)
          .map(([name]) => `column ${table}.${name} is not this code's`),
      ]
      altered ||= differing.length > 0
      said.push(...differing)
    }
    const present = made(client, "index")
    for (const [index, statement] of made(expected, "index")) {
      if (!present.has(index)) {
        said.push(`index ${index} is missing`)
        repair.push(statement)
      } else if (present.get(index) !== statement) {
        altered = true
        said.push(`index ${index} is not this code's`)
      }
    }
    return { said, repair: altered ? [] : repair }
  } finally {
    expected.close()
  }
}
