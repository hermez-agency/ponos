/**
 * One board, two programs: what the Python writes is read here, what is written here is
 * read by the Python — every table, the vault included. It is what lets the installation
 * go back after the switch, and it runs for as long as the Python is delivered.
 */

import { execFileSync } from "node:child_process"
import { join, resolve } from "node:path"

import { getTableColumns, getTableName, is, sql } from "drizzle-orm"
import { SQLiteTable } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"

import {
  Busy,
  claimed,
  commentTicket,
  createTicket,
  type Database,
  drift,
  openDatabase,
  Memories,
  Notes,
  type Orm,
  ProjectSettings,
  Replies,
  schema,
  scheduler,
  scheduling,
  setResult,
  Skills,
  updateTicket,
} from "../src/index.ts"
import { board, type Home, home, ledger, python, pythonHolding, vault } from "./support.ts"

type Rows = Record<string, Record<string, unknown>[]>

/** The tables of `ponos.db`; the vault's have a file, and tests, of their own. */
const TABLES = Object.entries(schema)
  .filter(([name, table]) => is(table, SQLiteTable) && !name.startsWith("vault") && name !== "migrations")
  .map(([, table]) => table as SQLiteTable)

/** A value as both sides write it in JSON: a blob in hexadecimal, a yes or no as SQLite keeps it. */
function plain(value: unknown): unknown {
  if (value instanceof Uint8Array) return Buffer.from(value).toString("hex")
  return typeof value === "boolean" ? Number(value) : value
}

function dump(on: Database): Rows {
  return on.read((orm) =>
    Object.fromEntries(
      TABLES.map((table) => {
        const rows = orm.select().from(table).orderBy(sql`rowid`).all()
        const cells = rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, one]) => [name, plain(one)])))
        return [getTableName(table), cells]
      }),
    ),
  )
}

function columns(on: Database, table: string): { name: string; type: string }[] {
  const found = on.client.prepare("SELECT name, type FROM pragma_table_info(?)").all(table)
  return found.map((row) => ({ name: String(row["name"]), type: String(row["type"]) }))
}

/** What a column holds on that row — the rule of `python_side.value`. */
function valueOf(on: Database, table: string, column: string, row: number): string | number | Buffer {
  const links = on.client.prepare('SELECT "table", "from", "to" FROM pragma_foreign_key_list(?)').all(table)
  const link = links.find((one) => one["from"] === column)
  if (link) return valueOf(on, String(link["table"]), String(link["to"] ?? "id"), row)
  const type = columns(on, table).find((one) => one.name === column)?.type
  if (type === "INTEGER") return row
  if (type === "REAL") return row + 0.25
  return type === "BLOB" ? Buffer.from(`${column} é ${row}`) : `${column} é ${row}`
}

/** The Python's rows with a yes or no as it writes one: 0 or 1, where the rule of the rows says 2. */
function asKept(rows: Rows): Rows {
  return Object.fromEntries(
    TABLES.map((table) => {
      const flags = Object.values(getTableColumns(table)).filter((column) => column.dataType === "boolean")
      const kept = (rows[getTableName(table)] ?? []).map((row) => ({
        ...row,
        ...Object.fromEntries(flags.map(({ name }) => [name, Number(row[name] === 1)])),
      }))
      return [getTableName(table), kept]
    }),
  )
}

/** Every table filled through Drizzle, as `python_side.fill` does through SQL. */
function fill(on: Database): void {
  on.write((orm: Orm) => {
    orm.run(sql`PRAGMA defer_foreign_keys = ON`)
    for (const table of TABLES) orm.delete(table).run()
    for (const table of TABLES) {
      const name = getTableName(table)
      for (const row of name === "places" ? [1] : [1, 2]) {
        const cells = Object.entries(getTableColumns(table)).map(([key, column]) => {
          const value = valueOf(on, name, column.name, row)
          return [key, column.dataType === "boolean" ? value === 1 : value]
        })
        orm.insert(table).values(Object.fromEntries(cells)).run()
      }
    }
  })
}

test("the tables here are those the Python makes, and none is left out", () => {
  const at = home()
  const written = python(at, "dump") as Rows
  expect(TABLES.map((table) => getTableName(table)).toSorted()).toEqual(Object.keys(written).toSorted())
  const opened = board(at.state)
  expect(drift(opened.client)).toEqual({ said: [], repair: [] })
})

test("the generated schema is that of db.py: scripts/db_schema.py writes it again when it changes", () => {
  const script = resolve(import.meta.dirname, "../../../scripts/db_schema.py")
  const { PATH = "" } = process.env
  expect(() => execFileSync("python3", [script, "--check"], { env: { ...home().environment, PATH } })).not.toThrow()
})

test("every table written by the Python is read here, and nothing is converted", () => {
  const at = home()
  python(at, "fill")
  const before = python(at, "dump") as Rows
  const opened = board(at.state)
  expect(dump(opened)).toEqual(asKept(before))
  expect(Object.values(before).every((rows) => rows.length > 0)).toBe(true)
  opened.close()
  expect(python(at, "dump")).toEqual(before)
})

test("every table written here is read by the Python, in a file made here", () => {
  const at = home()
  const opened = board(at.state)
  fill(opened)
  const written = dump(opened)
  expect(python(at, "dump")).toEqual(written)
  // The same rows as the Python's own, by the same rule: no column is lost on the way.
  const other = home()
  python(other, "fill")
  expect(written).toEqual(asKept(python(other, "dump") as Rows))
})

test("a ticket written here is the same page for the Python", () => {
  const at = home()
  const opened = board(at.state)
  const first = createTicket(opened, "Avant", { status: "done" })
  const made = createTicket(opened, "Écrire la page", { mission: "Fais X.", kind: "code", after: [first.id] })
  setResult(opened, made.id, "C'est fait 🎉")
  commentTicket(opened, made.id, "Une question ?", { author: "ponos" })
  updateTicket(opened, made.id, { status: "ready" })
  const page = ledger(opened).page(made.id)
  expect(python(at, "ticket", made.id)).toEqual({
    title: "Écrire la page",
    status: "ready",
    type: page.properties["Type"],
    after: [first.id],
    text: ledger(opened).text(made.id),
    comments: ["Une question ?"],
    versions: ["C'est fait 🎉"],
  })
})

// -- the vault ---------------------------------------------------------------

function vaultDump(at: Home) {
  const opened = vault(at)
  const entries = opened.entries()
  return {
    entries,
    history: Object.fromEntries(entries.map((entry) => [entry.name, opened.history(entry.id)])),
    values: Object.fromEntries(
      entries.flatMap((entry) => entry.variables).map((variable) => [variable, opened.value(variable)]),
    ),
    granted: opened.granted("LEADZ"),
    addresses: opened.addresses("leadz"),
    own: opened.own(),
    problem: opened.problem(),
  }
}

test("a vault sealed by the Python opens here, and one changed here opens there", () => {
  const at = home()
  python(at, "vault-fill")
  const before = python(at, "vault-dump")
  expect(vaultDump(at)).toEqual(before)
  expect(vaultDump(at).values["UMAMI_PASSWORD"]).toBe('pa"ss\\word é')

  const mine = vault(at)
  mine.change("NPM_TOKEN", { projects: ["leadz", "Été", "𝒳", "ﬀ"], url: "" }, "ici")
  mine.change("UMAMI", { values: { user: "eve", password: "un autre mot" } })
  mine.revoke("MEMO")
  mine.keepOwn({ TELEGRAM_BOT_TOKEN: "42:secret-ici", SLACK_BOT_TOKEN: "" })
  expect(python(at, "vault-dump")).toEqual(vaultDump(at))
  expect(vault(at).own()).toEqual({ TELEGRAM_BOT_TOKEN: "42:secret-ici" })
})

test("a vault made here opens for the Python, before and after each has changed the key", () => {
  const at = home()
  const mine = vault(at)
  mine.create({ name: "Clé", kind: "token", values: { value: "façade-123456" }, projects: ["Leadz"], url: "a.dev" })
  mine.create({ name: "Site", kind: "login", values: { user: "bob", password: "secret 🎉 long" }, projects: ["*"] })
  mine.keepOwn({ SLACK_BOT_TOKEN: "xoxb-ici" })
  const written = vaultDump(at)
  expect(written.problem).toBe("")
  expect(python(at, "vault-dump")).toEqual(written)

  mine.rotate()
  expect((python(at, "vault-dump") as typeof written).values).toEqual(written.values)
  expect(python(at, "vault-rotate")).toBe(2)
  expect(vaultDump(at).values).toEqual(written.values)
})

// -- both at once ------------------------------------------------------------

test("the scheduler's place is one for both", async () => {
  const at = home()
  const theirs = await pythonHolding(at, "schedule")
  expect(scheduler(at.state)?.pid).toBe(theirs.pid)
  expect(() => scheduling(at.state)).toThrow(Busy)
  await theirs.letGo()
  expect(scheduler(at.state)).toBeNull()

  const mine = scheduling(at.state)
  expect(python(at, "try-schedule")).toBe("busy")
  expect(python(at, "scheduler")).toMatchObject({ pid: process.pid })
  mine.release()
  expect(python(at, "try-schedule")).toBe("taken")
})

test("a writer waits for the other's, and a reader does not", async () => {
  const at = home()
  const opened = board(at.state)
  const theirs = await pythonHolding(at, "writing")
  // Read while they write: the board as it was.
  expect(claimed(opened).size).toBe(0)
  opened.client.exec("PRAGMA busy_timeout = 50")
  expect(() => opened.write((orm) => orm.insert(schema.claims).values({ ticket: "x", status: "ready" }).run())).toThrow()
  opened.client.exec("PRAGMA busy_timeout = 5000")
  await theirs.letGo()
  opened.write((orm) => orm.insert(schema.claims).values({ ticket: "from-here", status: "ready" }).run())
  expect([...claimed(opened).keys()].toSorted()).toEqual(["from-here", "from-python"])
})

test("a file of the Python's is opened twice without being touched", () => {
  const at = home()
  python(at, "fill")
  const names = () => {
    const opened = openDatabase(join(at.state, "ponos.db"))
    const found = opened.read((orm) => orm.select().from(schema.migrations).all())
    opened.close()
    return found
  }
  expect(names()).toEqual(names())
})

test("what is remembered of a project is the same on both sides, and is not remembered twice", () => {
  const at = home()
  const opened = board(at.state)
  const [memories, notes, replies] = [new Memories(opened), new Notes(new ProjectSettings(opened)), new Replies(opened)]
  const fact = "Le client lit le français — seulement."
  memories.add({ text: fact, kind: "project", scope: "proj-x" })
  notes.add("proj-x", "X", "Lancer les tests avec TMPDIR.")
  const files = new Map([["a.txt", Buffer.from("a")]])
  const skill = new Skills(opened).create({ name: "revue", description: 'Dit "oui": vraiment', body: "# Revue\n", scope: "proj-x", files })
  const ticket = createTicket(opened, "Un ticket").id
  commentTicket(opened, ticket, "parce que.", { author: "bot", discussion: "d1" })
  replies.remember(ticket, "d1", "s-1")
  replies.countAnswer(ticket)
  replies.stop(ticket, 3)
  const said = python(at, "remembered", ticket) as { added: number }
  expect(said).toMatchObject({
    memories: [`[project] ${fact}`],
    again: null,
    notes: { kept: ["Lancer les tests avec TMPDIR."], proposed: [] },
    noted: false,
    skill: ["revue", ["projx"], 1, skill.markdown],
    session: "s-1",
    answers: 1,
    stopped: 3,
  })
  expect(memories.get(said.added).text).toBe("Écrit par le Python.")
  expect(memories.propose({ text: "écrit par le python" })).toBeNull()
})
