/** `ponos stop` on tickets in progress, and a pause that puts them down and takes them back: the same on both sides. */

import { DatabaseSync } from "node:sqlite"
import { join } from "node:path"

import { expect, test } from "vitest"

import { home, seed } from "../../console/test/support.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

test("what is in progress is listed, paused, abandoned, and taken back", { timeout: 120_000 }, async () => {
  const at = home(CONFIGURATION)
  seed(at, "waiting")
  const board = new DatabaseSync(join(at.state, "ponos.db"))
  const ids = board.prepare("SELECT id FROM tickets ORDER BY rowid LIMIT 5").all().map(({ id }) => String(id))
  // No session behind them: what a daemon killed at the wrong moment leaves, which `stop` has to end all the same.
  for (const id of ids) board.prepare("UPDATE tickets SET status = 'progress' WHERE id = ?").run(id)
  board.close()
  const lines = Lines.on(at)
  const [first = "", second = ""] = ids
  const status = () => lines.rows("tickets").built.filter(({ id }) => ids.includes(String(id))).map((row) => row["status"])

  await lines.same(["stop"])
  await lines.same(["stop", first])
  await lines.same(["stop", second, "--abandon"], { code: 1 })
  await lines.same(["stop", second, "--abandon", "--yes"])
  await lines.same(["stop", "nope"], { code: 1 })
  await lines.same(["stop", "--all"], { code: 1 })
  expect(status()).toEqual(["paused", "cancelled", "progress", "progress", "progress"])
  await lines.same(["pause", "--now"], { code: 1 })
  await lines.same(["pause", "--now", "--yes"])
  await lines.same(["resume"])
  await lines.same(["stop", "--all", "--yes"])
  await lines.same(["resume", first])
  lines.expectSameTables("sync_journal")
})
