/**
 * The files of the versions before 2.0, as their Python wrote them: a machine that moves to
 * this one brings its board and its vault along. They are in `boards/`, made once by the last
 * of those versions: a row or two in every table, by one rule, and a vault with every kind of entry.
 */

import { join } from "node:path"

import { getTableName, is, sql } from "drizzle-orm"
import { SQLiteTable } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"

import { type Database, drift, openDatabase, schema } from "../src/index.ts"
import { before, board, type Home, vault } from "./support.ts"

type Rows = Record<string, Record<string, unknown>[]>

/** The tables of `ponos.db`; the vault's have a file, and tests, of their own. */
const TABLES = Object.entries(schema)
  .filter(([name, table]) => is(table, SQLiteTable) && !name.startsWith("vault") && name !== "migrations")
  .map(([, table]) => table as SQLiteTable)

function dump(on: Database): Rows {
  return on.read((orm) =>
    Object.fromEntries(TABLES.map((table) => [getTableName(table), orm.select().from(table).orderBy(sql`rowid`).all()])),
  )
}

test("every table written before 2.0 is read here, and nothing is converted", () => {
  const at = before("tables")
  const opened = board(at.state)
  const rows = dump(opened)
  expect(rows).toMatchSnapshot()
  expect(Object.entries(rows).filter(([, held]) => held.length === 0)).toEqual([])
  expect(drift(opened.client)).toEqual({ said: [], repair: [] })
})

test("a file of before 2.0 is opened twice without being touched", () => {
  const at = before("tables")
  const names = () => {
    const opened = openDatabase(join(at.state, "ponos.db"))
    const found = opened.read((orm) => orm.select().from(schema.migrations).all())
    opened.close()
    return found
  }
  expect(names()).toEqual(names())
})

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

test("a vault sealed before 2.0 opens here, is changed, and its key turned", () => {
  const at = before("vault")
  const sealed = vaultDump(at)
  expect(sealed).toMatchSnapshot()
  expect(sealed.values["UMAMI_PASSWORD"]).toBe('pa"ss\\word é')

  const mine = vault(at)
  mine.change("NPM_TOKEN", { projects: ["leadz", "Été", "𝒳", "ﬀ"], url: "" }, "ici")
  mine.revoke("MEMO")
  mine.keepOwn({ TELEGRAM_BOT_TOKEN: "42:secret-ici", SLACK_BOT_TOKEN: "" })
  mine.rotate()
  const { own, problem, values } = vaultDump(at)
  expect({ own, problem }).toEqual({ own: { TELEGRAM_BOT_TOKEN: "42:secret-ici" }, problem: "" })
  const { MEMO: _, ...left } = sealed.values
  expect(values).toEqual(left)
})
