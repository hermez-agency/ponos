#!/usr/bin/env node
/**
 * What a ticket costs in Claude, read off a `ponos.db` — the figure the site quotes.
 *
 *     node scripts/ticket-costs.mjs --until 2026-12-17      # the site's figure
 *     node scripts/ticket-costs.mjs --db path/to/ponos.db   # someone else's board
 *
 * A number on a public page that nobody can find again is an advert, so it is printed by this
 * script, from the file the console reads, and the page says the date and the method beside it.
 *
 * **The console's own definition, not one of ours**: a ticket is what `paidTickets` makes of the
 * journal — its runs added up, and one none of whose runs reported a cost left out rather than
 * counted free. The file is opened read-only. The range is the 10th and the 90th centiles; the
 * cheapest and the dearest are printed too. The costs are what the CLI reports, at API prices.
 *
 * After `pnpm run build`: the definition is read from `@ponos/core` as it is built.
 */

import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { parseArgs } from "node:util"

import { paidTickets } from "../packages/core/dist/index.js"

const { values } = parseArgs({ options: { db: { type: "string" }, until: { type: "string" } } })
const file = values.db ?? join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "ponos/ponos.db")
const stop = (said) => {
  console.error(said)
  process.exit(1)
}
if (!existsSync(file)) stop(`no database at ${file}`)
const cut = values.until === undefined ? Infinity : Date.parse(`${values.until}T00:00:00Z`)
if (Number.isNaN(cut)) stop(`--until ${values.until}: expected a day, YYYY-MM-DD`)

const board = new DatabaseSync(file, { readOnly: true })
const runs = board
  .prepare(
    `SELECT ticket, project, kind, subtype, COALESCE(NULLIF(reported, ''), model, '') AS model, started_at, ended_at, cost_usd
       FROM runs WHERE ended_at IS NOT NULL ORDER BY id`,
  )
  .all()
  .filter(({ ended_at }) => cut === Infinity || Date.parse(ended_at) < cut)
board.close()

const costs = paidTickets(runs)
  .map(({ cost }) => cost)
  .toSorted((one, other) => one - other)
if (costs.length < 2) stop("fewer than two tickets reported a cost")

/** The value that share of them fall below, interpolated between the two around it. */
function centile(share) {
  const place = (costs.length - 1) * share
  const under = Math.floor(place)
  return costs[under] + ((costs[under + 1] ?? costs[under]) - costs[under]) * (place - under)
}
const day = (moments, pick) => new Date(pick(...moments.map((one) => Date.parse(one)).filter(Number.isFinite))).toISOString().slice(0, 10)
const first = day(runs.map(({ started_at }) => started_at), Math.min)
const last = day(runs.map(({ ended_at }) => ended_at), Math.max)
const dollars = (cost) => `$${cost.toFixed(2)}`

console.log(`tickets   ${costs.length}  (runs from ${first} to ${last})`)
console.log(`median    ${dollars(centile(0.5))}`)
console.log(`range     ${dollars(centile(0.1))} – ${dollars(centile(0.9))}  (10th – 90th centile)`)
console.log(`extremes  ${dollars(costs[0])} – ${dollars(costs.at(-1))}`)
console.log(`total     ${dollars(costs.reduce((sum, one) => sum + one, 0))}`)
