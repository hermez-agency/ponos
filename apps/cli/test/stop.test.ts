/** `ponos stop` on tickets in progress, and a pause that puts one down and takes it back. */

import { DatabaseSync } from "node:sqlite"
import { join } from "node:path"

import { expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

/** A board, `count` tickets of it in progress: no session behind them, as a daemon killed at the wrong moment leaves. */
function going(count: number) {
  const at = home(CONFIGURATION)
  seed(at, "waiting")
  const board = new DatabaseSync(join(at.state, "ponos.db"))
  const ids = board.prepare("SELECT id FROM tickets ORDER BY rowid LIMIT ?").all(count).map(({ id }) => String(id))
  board.exec("UPDATE tickets SET status = 'draft' WHERE status = 'progress'")
  for (const id of ids) board.prepare("UPDATE tickets SET status = 'progress' WHERE id = ?").run(id)
  board.close()
  const lines = new Lines(at)
  const statuses = () => lines.rows("tickets").filter(({ id }) => ids.includes(String(id))).map((row) => row["status"])
  return { ids, lines, statuses }
}

test("what is in progress is listed, paused, abandoned, and taken back", { timeout: 120_000 }, async () => {
  const { ids, lines, statuses } = going(4)
  const [first = "", second = ""] = ids
  await lines.say(["stop"])
  await lines.say(["stop", first])
  await lines.say(["stop", second, "--abandon"], { code: 1 })
  await lines.say(["stop", second, "--abandon", "--yes"])
  await lines.say(["stop", "nope"], { code: 1 })
  await lines.say(["stop", "--all"], { code: 1 })
  expect(statuses()).toEqual(["paused", "cancelled", "progress", "progress"])
  await lines.say(["stop", "--all", "--yes"])
  await lines.say(["resume", first])
  expect(statuses()).toEqual(["ready", "cancelled", "paused", "paused"])
  lines.expectKeptTables("sync_journal")
})

// One ticket: several are put down side by side, in whatever order they end.
test("a pause that does not wait puts the ticket down, and the resume takes it back", { timeout: 120_000 }, async () => {
  const { lines, statuses } = going(1)
  await lines.say(["pause", "--now"], { code: 1 })
  await lines.say(["pause", "--now", "--yes"])
  expect(statuses()).toEqual(["paused"])
  await lines.say(["resume"])
  expect(statuses()).toEqual(["ready"])
  lines.expectKeptTables("sync_journal")
})
