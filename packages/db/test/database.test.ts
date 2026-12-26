/** `test_db.py`, `test_disk.py`: the file, its migrations, and who may read it. */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { eq, sql } from "drizzle-orm"
import { expect, test } from "vitest"

import {
  backups,
  drift,
  isDatabaseFailure,
  type Migration,
  openDatabase,
  openReadOnly,
  openToOthers,
  privateDir,
  RealStateRefused,
  schema,
  TooNew,
  TooOld,
  writeAtomic,
} from "../src/index.ts"
import { BASELINE } from "../src/baseline.ts"
import { disorder } from "../src/migrations.ts"
import { board, folder, home, python } from "./support.ts"

const NOTES: Migration = {
  name: "a table of notes",
  up: (client) => client.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL)"),
}

test("a new file is private, in WAL, and already at the last of the Python's migrations", () => {
  const opened = board()
  expect(statSync(opened.location).mode & 0o777).toBe(0o600)
  expect(opened.client.prepare("PRAGMA journal_mode").get()).toEqual({ journal_mode: "wal" })
  expect(opened.version()).toBe(BASELINE.length)
  expect(disorder(opened.client)).toBe("")
  expect(backups(opened.location)).toEqual([])
})

test("a migration of the rewrite goes on from the Python's last one, once, a copy taken first", () => {
  const at = home()
  python(at, "fill")
  const location = join(at.state, "ponos.db")
  for (const _ of [1, 2]) {
    const opened = openDatabase(location, [NOTES])
    expect(opened.version()).toBe(BASELINE.length + 1)
    expect(opened.client.prepare("SELECT count(*) AS count FROM notes").get()).toEqual({ count: 0 })
    expect(opened.read((orm) => orm.select().from(schema.tickets).all())).toHaveLength(2)
    opened.close()
  }
  const [copy, ...others] = backups(location)
  expect(others).toEqual([])
  expect(copy?.version).toBe(BASELINE.length)
  expect(statSync(copy?.path ?? "").mode & 0o777).toBe(0o600)
  // The way back: the copy is a board the code without that migration opens.
  const before = openDatabase(copy?.path ?? "")
  expect(before.read((orm) => orm.select().from(schema.tickets).all())).toHaveLength(2)
  before.close()
  // And the file itself is newer than that code.
  expect(() => openDatabase(location)).toThrow(TooNew)
})

test("a migration that fails leaves the file as it was", () => {
  const location = board().location
  const broken: Migration = {
    name: "half a change",
    up: (client) => {
      client.exec("CREATE TABLE half (id INTEGER)")
      throw new Error("cut short")
    },
  }
  expect(() => openDatabase(location, [NOTES, broken])).toThrow(/cut short/)
  const opened = openDatabase(location, [NOTES])
  expect(opened.version()).toBe(BASELINE.length + 1)
  expect(opened.client.prepare("SELECT name FROM sqlite_master WHERE name = 'half'").all()).toEqual([])
  opened.close()
})

test("a file that stopped before the Python's last migration is refused, untouched", () => {
  const location = board().location
  const client = new DatabaseSync(location)
  client.exec(`DELETE FROM migrations WHERE name = '${BASELINE.at(-1)}'; PRAGMA user_version = ${BASELINE.length - 1}`)
  expect(() => openDatabase(location)).toThrow(TooOld)
  expect(() => openDatabase(location)).toThrow(/open it once with the last Python version of Ponos \(1\.1\.0\)/)
  expect(client.prepare("PRAGMA user_version").get()).toEqual({ user_version: BASELINE.length - 1 })
  client.close()
})

test("a table missing under a migration said applied is seen and can be made", () => {
  const { client } = board()
  client.exec("DROP TABLE mends")
  const found = drift(client)
  expect(found.said).toEqual(["table mends is missing"])
  for (const statement of found.repair) client.exec(statement)
  expect(drift(client)).toEqual({ said: [], repair: [] })
})

test("a column that differs is said without a repair to run", () => {
  const { client } = board()
  client.exec("ALTER TABLE claims RENAME COLUMN status TO state")
  const found = drift(client)
  expect(found.said).toEqual(["column claims.status is missing", "column claims.state is not this code's"])
  expect(found.repair).toEqual([])
})

test("a transaction is kept whole or not at all, and one inside another is part of it", () => {
  const opened = board()
  const add = (ticket: string) =>
    opened.write((orm) => orm.insert(schema.claims).values({ ticket, status: "ready" }).run())
  expect(() =>
    opened.write(() => {
      add("one")
      throw new Error("no")
    }),
  ).toThrow("no")
  expect(() => opened.write(async () => {})).toThrow(/no await/)
  add("two")
  expect(opened.read((orm) => orm.select().from(schema.claims).all())).toEqual([{ ticket: "two", status: "ready" }])
})

test("a refusal of SQLite is told from any other error", () => {
  const opened = board()
  const broken = () => opened.read((orm) => orm.get(sql`SELECT * FROM nowhere`))
  let refused: unknown
  try {
    broken()
  } catch (error) {
    refused = error
  }
  expect(isDatabaseFailure(refused)).toBe(true)
  expect(isDatabaseFailure(new Error("other"))).toBe(false)
})

test("a board is read without being written nor migrated, and one that is not there is said", () => {
  const opened = board()
  opened.write((orm) => orm.insert(schema.claims).values({ ticket: "a", status: "ready" }).run())
  const read = openReadOnly(opened.location)
  const mine = eq(schema.claims.ticket, "a")
  expect(read.version()).toBe(BASELINE.length)
  expect(read.read((orm) => orm.select().from(schema.claims).where(mine).get())?.status).toBe("ready")
  expect(() => read.write((orm) => orm.delete(schema.claims).run())).toThrow()
  read.close()
  expect(() => openReadOnly(join(folder(), "ponos.db"))).toThrow(/no database/)
})

test("the installation's board is refused, whatever leads to it", () => {
  const real = join(process.env["HOME"] ?? "", ".local", "state", "ponos", "rewrite-test", "ponos.db")
  expect(() => openDatabase(real)).toThrow(RealStateRefused)
  expect(existsSync(real)).toBe(false)
})

test("the disk is given back what deleted rows left free", () => {
  const opened = board()
  const text = "x".repeat(4000)
  opened.write((orm) => {
    for (let index = 0; index < 500; index += 1) orm.insert(schema.syncJournal).values({ detail: text }).run()
  })
  opened.write((orm) => orm.delete(schema.syncJournal).run())
  expect(opened.compact()).toBeGreaterThan(1_000_000)
  expect(opened.compact()).toBe(0)
})

test("what is written is private even with no umask, and so are the folders made on the way", () => {
  const umask = process.umask(0)
  try {
    const root = folder()
    const [there, made] = [join(root, "there"), join(root, "there", "a", "b")]
    mkdirSync(there, { mode: 0o755 })
    privateDir(made)
    expect([there, join(there, "a"), made].map((path) => statSync(path).mode & 0o777)).toEqual([0o755, 0o700, 0o700])
    writeAtomic(join(made, "kept"), "one")
    writeAtomic(join(made, "kept"), "two")
    expect(readFileSync(join(made, "kept"), "utf8")).toBe("two")
    writeFileSync(join(made, "open"), "", { mode: 0o644 })
    expect(openToOthers(made)).toEqual([join(made, "open")])
  } finally {
    process.umask(umask)
  }
})
