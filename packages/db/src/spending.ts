/**
 * What every session cost, written down the moment it ends — the spending of `state.py`.
 *
 * It is what the day's limit adds up, so a write that fails is not passed over: swallowed,
 * it left the limit adding up a cheaper day than the one paid for. The line goes to
 * `spending.owed` beside the database — a file, because the database is what just
 * refused — counted as it is, and written down by the next pass that can.
 */

import { appendFileSync, existsSync, readFileSync, truncateSync } from "node:fs"
import { join } from "node:path"

import { BUDGET_WINDOW_DAYS, type LimitProposal, proposedLimit } from "@ponos/core"
import { and, gte, lt, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { privateDir } from "./disk.ts"
import { isDatabaseFailure } from "./errors.ts"
import { parsed } from "./json.ts"
import { locked } from "./lock.ts"
import { spending } from "./schema.ts"

interface Spent {
  at: string
  ticket: string
  cost_usd: number
}

function owedRows(text: string): Spent[] {
  return text.split("\n").flatMap((line) => {
    const row = parsed(line)
    if (!Array.isArray(row) || row.length !== 3 || !Number.isFinite(Number(row[2]))) return []
    return [{ at: String(row[0]), ticket: String(row[1]), cost_usd: Number(row[2]) }]
  })
}

export class Spending {
  readonly #board: Database
  readonly #owed: string
  readonly #report: (message: string, error: unknown) => void

  /** `state` is where the owed lines wait, `report` the runner's log. */
  constructor(board: Database, state: string, report: (message: string, error: unknown) => void) {
    this.#board = board
    this.#owed = join(state, "spending.owed")
    this.#report = report
  }

  /** What one session cost. Nothing to write when the CLI reports no cost. */
  spend(cost: number, ticket = ""): void {
    if (!cost) return
    this.settle()
    const row = { at: stamp(), ticket, cost_usd: cost }
    try {
      this.#write([row])
    } catch (error) {
      if (!isDatabaseFailure(error)) throw error
      const what = `the ${cost.toFixed(2)} $ a session of ${ticket || "no ticket"} cost`
      this.#report(`    ! ${what} could not be written down — kept in ${this.#owed}`, error)
      this.#owe(row)
    }
  }

  /**
   * Write down what `spend` could not, and hand back what is still owed. Under a lock on
   * the file, emptied and never removed: whoever waits on its lock holds this inode.
   */
  settle(): Spent[] {
    if (!existsSync(this.#owed)) return []
    try {
      return locked(this.#owed, () => {
        const rows = owedRows(readFileSync(this.#owed, "utf8"))
        if (rows.length === 0) return []
        try {
          this.#write(rows)
        } catch (error) {
          if (!isDatabaseFailure(error)) throw error
          this.#report(`    ! ${rows.length} session cost(s) still not written down — kept in ${this.#owed}`, error)
          return rows
        }
        truncateSync(this.#owed)
        return []
      })
    } catch (error) {
      this.#report(`    ! cannot settle ${this.#owed}: the sessions it holds stay owed`, error)
      return []
    }
  }

  #owe({ at, ticket, cost_usd }: Spent): void {
    try {
      privateDir(join(this.#owed, ".."))
      locked(this.#owed, () => appendFileSync(this.#owed, `${JSON.stringify([at, ticket, cost_usd])}\n`))
    } catch (error) {
      this.#report(`    ! cannot keep ${this.#owed} either: this session's cost is lost`, error)
    }
  }

  #write(rows: Spent[]): void {
    this.#board.write((orm) => orm.insert(spending).values(rows).run())
  }

  /**
   * What the sessions have cost since local midnight. One still in flight is not in the
   * figure yet: the limit is read where a session is about to *start*.
   */
  today(now = new Date()): number {
    const since = stamp(new Date(now.getFullYear(), now.getMonth(), now.getDate()))
    const owed = this.settle()
      .filter((row) => row.at >= since)
      .reduce((total, row) => total + row.cost_usd, 0)
    try {
      const total = sql`COALESCE(SUM(${spending.cost_usd}), 0)`.mapWith(Number)
      const found = this.#board.read((orm) =>
        orm.select({ total }).from(spending).where(gte(spending.at, since)).get(),
      )
      return (found?.total ?? 0) + owed
    } catch (error) {
      if (!isDatabaseFailure(error)) throw error
      this.#report("    ! what was spent today cannot be read: the limit counts only what is owed", error)
      return owed
    }
  }

  /** When and how much, for every session written down from `since` up to `until`. */
  between(since: Date, until: Date): { at: Date; cost: number }[] {
    const which = and(gte(spending.at, stamp(since)), lt(spending.at, stamp(until)))
    const rows = this.#board.read((orm) => orm.select().from(spending).where(which).all())
    return rows.map((row) => ({ at: new Date(row.at), cost: row.cost_usd }))
  }

  /** The day's limit to propose, over the days of this machine before today; null for too few. */
  proposal(now = new Date()): LimitProposal | null {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - BUDGET_WINDOW_DAYS)
    const days = Map.groupBy(this.between(since, midnight), ({ at }) => at.toDateString())
    return proposedLimit([...days.values()].map((spent) => spent.reduce((total, { cost }) => total + cost, 0)))
  }
}
