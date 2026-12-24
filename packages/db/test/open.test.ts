import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { sql } from "drizzle-orm"
import { afterEach, beforeEach, expect, test } from "vitest"

import { openReadOnly } from "../src/index.ts"

let folder: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "ponos-db-"))
})
afterEach(() => rmSync(folder, { recursive: true }))

test("a board another process is writing is read, and refuses to be written", () => {
  const location = join(folder, "ponos.db")
  const writer = new DatabaseSync(location)
  writer.exec("PRAGMA journal_mode = WAL; PRAGMA user_version = 73")
  writer.exec("CREATE TABLE tickets (id TEXT, title TEXT); INSERT INTO tickets VALUES ('a', 'Été')")

  const board = openReadOnly(location)
  expect(board.version()).toBe(73)
  expect(board.db.all(sql`SELECT title FROM tickets`)).toEqual([{ title: "Été" }])
  writer.exec("INSERT INTO tickets VALUES ('b', 'Two')")
  expect(board.db.all(sql`SELECT id FROM tickets`)).toHaveLength(2)
  expect(() => board.db.run(sql`DELETE FROM tickets`)).toThrow()
  board.close()
  writer.close()
})

test("a database that is not there is said, not created", () => {
  expect(() => openReadOnly(join(folder, "none.db"))).toThrow("no database")
})
