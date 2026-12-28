/** The scripts of the repository somebody relies on the figures of. */

import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { expect, onTestFinished, test } from "vitest"

const ROOT = resolve(import.meta.dirname, "../../..")

test("a ticket costs its runs added up, and what ended after the cut is left out", () => {
  const folder = mkdtempSync(join(tmpdir(), "ponos-costs-"))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const file = join(folder, "ponos.db")
  const board = new DatabaseSync(file)
  board.exec(
    `CREATE TABLE runs (id INTEGER PRIMARY KEY, ticket TEXT, project TEXT DEFAULT '', kind TEXT DEFAULT 'code', subtype TEXT DEFAULT '',
       model TEXT DEFAULT '', reported TEXT DEFAULT '', started_at TEXT, ended_at TEXT, cost_usd REAL)`,
  )
  const write = board.prepare("INSERT INTO runs (ticket, started_at, ended_at, cost_usd) VALUES (?, ?, ?, ?)")
  const ended: [ticket: string, at: string, cost: number | null][] = [
    ["a", "2026-10-05T10:00:00+00:00", 1],
    ["a", "2026-10-06T10:00:00+00:00", 2], // taken again: one bill of 3
    ["b", "2026-10-07T10:00:00+00:00", 1],
    ["c", "2026-10-08T10:00:00+00:00", 5],
    ["d", "2026-10-09T10:00:00+00:00", null], // no cost reported: not free
    ["e", "2026-12-17T00:00:00+00:00", 100], // on the cut: after it
  ]
  for (const [ticket, at, cost] of ended) write.run(ticket, at, at, cost)
  board.close()

  const said = (...words: string[]) => spawnSync(process.execPath, [join(ROOT, "scripts/ticket-costs.mjs"), "--db", file, ...words], { encoding: "utf8" }).stdout
  expect(said("--until", "2026-12-17")).toBe(
    "tickets   3  (runs from 2026-10-05 to 2026-10-09)\nmedian    $3.00\nrange     $1.40 – $4.60  (10th – 90th centile)\nextremes  $1.00 – $5.00\ntotal     $9.00\n",
  )
  expect(said()).toContain("tickets   4 ")
  expect(said()).toContain("– $100.00\n")
})
