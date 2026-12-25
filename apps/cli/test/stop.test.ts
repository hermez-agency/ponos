/** `ponos stop` on tickets in progress, and a pause that puts one down and takes it back: the same on both sides. */

import { DatabaseSync } from "node:sqlite"
import { join } from "node:path"

import { expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** The twins, `count` tickets of theirs in progress: no session behind them, as a daemon killed at the wrong moment leaves. */
function going(count: number) {
  const at = home(CONFIGURATION)
  seed(at, "waiting")
  const board = new DatabaseSync(join(at.state, "ponos.db"))
  const ids = board.prepare("SELECT id FROM tickets ORDER BY rowid LIMIT ?").all(count).map(({ id }) => String(id))
  board.exec("UPDATE tickets SET status = 'draft' WHERE status = 'progress'")
  for (const id of ids) board.prepare("UPDATE tickets SET status = 'progress' WHERE id = ?").run(id)
  board.close()
  const lines = Lines.on(at)
  const statuses = () => lines.rows("tickets").built.filter(({ id }) => ids.includes(String(id))).map((row) => row["status"])
  return { ids, lines, statuses }
}

test("what is in progress is listed, paused, abandoned, and taken back", { timeout: 120_000 }, async () => {
  const { ids, lines, statuses } = going(4)
  const [first = "", second = ""] = ids
  await lines.same(["stop"])
  await lines.same(["stop", first])
  await lines.same(["stop", second, "--abandon"], { code: 1 })
  await lines.same(["stop", second, "--abandon", "--yes"])
  await lines.same(["stop", "nope"], { code: 1 })
  await lines.same(["stop", "--all"], { code: 1 })
  expect(statuses()).toEqual(["paused", "cancelled", "progress", "progress"])
  await lines.same(["stop", "--all", "--yes"])
  await lines.same(["resume", first])
  expect(statuses()).toEqual(["ready", "cancelled", "paused", "paused"])
  lines.expectSameTables("sync_journal")
})

// One ticket: several are put down side by side, on both sides, in whatever order they end.
test("a pause that does not wait puts the ticket down, and the resume takes it back", { timeout: 120_000 }, async () => {
  const { lines, statuses } = going(1)
  await lines.same(["pause", "--now"], { code: 1 })
  await lines.same(["pause", "--now", "--yes"])
  expect(statuses()).toEqual(["paused"])
  await lines.same(["resume"])
  expect(statuses()).toEqual(["ready"])
  lines.expectSameTables("sync_journal")
})
