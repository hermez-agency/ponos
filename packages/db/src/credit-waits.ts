/**
 * The moments the runner waits for before it starts anything — the `waits` of `credits.py`.
 *
 * On disk, because what one process learned — the wall reached, the sign-in gone — only
 * reaches the next one by being there. Two waits that look alike are two rows: `spent` is the
 * CLI refusing, `reserve` the line drawn short of it, and each answers its own question. A
 * note nobody could write only means the next session is told the same thing again.
 */

import { and, eq, gt } from "drizzle-orm"

import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { waits } from "./schema.ts"

const now = () => Date.now() / 1000

/** Every moment is in seconds since the epoch, 0 for none. */
export class CreditWaits<What extends string = string> {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  hold(what: What, until: number): void {
    quietly(undefined, () => this.#board.write((orm) => void this.#put(orm, what, until)))
  }

  /** The same, unless it already stands. In one transaction: two sessions that die on it say it once. */
  holdOnce(what: What, until: number): boolean {
    return quietly(false, () =>
      this.#board.write((orm) => {
        const standing = and(eq(waits.what, what), gt(waits.until, now()))
        if (orm.select().from(waits).where(standing).get()) return false
        this.#put(orm, what, until)
        return true
      }),
    )
  }

  #put(orm: Parameters<Parameters<Database["write"]>[0]>[0], what: string, until: number): void {
    const row = { until, since: now() }
    orm
      .insert(waits)
      .values({ what, ...row })
      .onConflictDoUpdate({ target: waits.what, set: row })
      .run()
  }

  #row(what: What): { until: number; since: number } {
    const none = { until: 0, since: 0 }
    return quietly(
      none,
      () => this.#board.read((orm) => orm.select().from(waits).where(eq(waits.what, what)).get()) ?? none,
    )
  }

  /** Until when; 0 once it has passed, the note staying for `release` to say it is over. */
  held(what: What): number {
    const { until } = this.#row(what)
    return until > now() ? until : 0
  }

  /** Push a wait's end back, its beginning kept: what its reminders are counted from. */
  extend(what: What, until: number): void {
    const row = { what, until, since: now() }
    quietly(undefined, () =>
      this.#board.write(
        (orm) => void orm.insert(waits).values(row).onConflictDoUpdate({ target: waits.what, set: { until } }).run(),
      ),
    )
  }

  /** When it was written, over or not. */
  since(what: What): number {
    return this.#row(what).since
  }

  /** Lift it; whether there was one to lift. */
  release(what: What): boolean {
    return quietly(false, () => {
      const done = this.#board.write((orm) => orm.delete(waits).where(eq(waits.what, what)).run())
      return Number(done.changes) > 0
    })
  }
}
