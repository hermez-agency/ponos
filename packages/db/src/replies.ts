/**
 * Where a conversation may be waiting, the session that has it, and how many answers a ticket
 * was given — `Threads` of `conversation.py`.
 *
 * All read off the board's own comments. The session is kept on the runner's answer itself,
 * so that a follow-up lands in the same one: a conversation rather than a series of strangers.
 *
 * What holds the cap throws when the database does not answer, where the rest passes over it:
 * a limit that cannot be read must not read as room.
 */

import { bare } from "@ponos/core"
import { and, count, desc, eq, gt, lte, max, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { jot } from "./flight.ts"
import { replyLog, replyStops, ticketComments } from "./schema.ts"

/** Past two hundred tickets, a conversation nobody has touched is over. */
const REMEMBERED = 200
/** The sliding window `reply_max_per_day` counts the answers of a ticket over: a day. */
const WINDOW = 86_400_000

const windowStart = (): string => stamp(new Date(Date.now() - WINDOW))

export class Replies {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  /** The tickets commented on, the latest first. */
  recent(): string[] {
    const { ticket, id } = ticketComments
    return quietly([], () =>
      this.#board.read((orm) =>
        orm.select({ ticket }).from(ticketComments).groupBy(ticket).orderBy(desc(max(id))).limit(REMEMBERED).all(),
      ),
    ).map((row) => row.ticket)
  }

  /** The number of the board's newest comment, 0 when there is none. */
  last(): number {
    const row = quietly(undefined, () =>
      this.#board.read((orm) => orm.select({ id: max(ticketComments.id) }).from(ticketComments).get()),
    )
    return row?.id ?? 0
  }

  /** The session that last answered in that thread, or "". */
  sessionOf(ticket: string, discussion: string): string {
    const within = and(
      eq(ticketComments.ticket, bare(ticket)),
      eq(ticketComments.discussion, discussion),
      ne(ticketComments.session, ""),
    )
    const row = quietly(undefined, () =>
      this.#board.read((orm) =>
        orm.select().from(ticketComments).where(within).orderBy(desc(ticketComments.id)).get(),
      ),
    )
    return row?.session ?? ""
  }

  /** The answer just written in that thread was this session's. */
  remember(ticket: string, discussion: string, session: string): void {
    const within = and(eq(ticketComments.ticket, bare(ticket)), eq(ticketComments.discussion, discussion))
    jot(this.#board, (orm) => {
      const newest = orm.select({ id: max(ticketComments.id) }).from(ticketComments).where(within).get()?.id
      if (newest) orm.update(ticketComments).set({ session }).where(eq(ticketComments.id, newest)).run()
    })
  }

  /** A session that could not be resumed is gone; the thread keeps its history on the board. */
  forget(ticket: string, discussion: string): void {
    const within = and(eq(ticketComments.ticket, bare(ticket)), eq(ticketComments.discussion, discussion))
    jot(this.#board, (orm) => orm.update(ticketComments).set({ session: "" }).where(within).run())
  }

  /** The tickets a session still answers on: their scratch folders are kept. */
  talkedOn(): Set<string> {
    const { ticket, session } = ticketComments
    const rows = quietly([], () =>
      this.#board.read((orm) => orm.selectDistinct({ ticket }).from(ticketComments).where(ne(session, "")).all()),
    )
    return new Set(rows.map((row) => row.ticket))
  }

  // -- the cap -------------------------------------------------------------

  /** How many answers this ticket was given over the last day. */
  answeredLately(ticket: string): number {
    const lately = and(eq(replyLog.ticket, bare(ticket)), gt(replyLog.at, windowStart()))
    return this.#board.read((orm) => orm.select({ answers: count() }).from(replyLog).where(lately).get())?.answers ?? 0
  }

  countAnswer(ticket: string): void {
    this.#board.write((orm) => {
      orm.delete(replyLog).where(lte(replyLog.at, windowStart())).run()
      orm.insert(replyLog).values({ ticket: bare(ticket), at: stamp() }).run()
    })
  }

  /** Answer that ticket no more, until a comment newer than `after` lifts it. */
  stop(ticket: string, after: number): void {
    const row = { at: stamp(), after }
    this.#board.write((orm) =>
      orm
        .insert(replyStops)
        .values({ ticket: bare(ticket), ...row })
        .onConflictDoUpdate({ target: replyStops.ticket, set: row })
        .run(),
    )
  }

  /** The last comment there was when that ticket was stopped, null if it was not. */
  stoppedAfter(ticket: string): number | null {
    const stop = eq(replyStops.ticket, bare(ticket))
    return this.#board.read((orm) => orm.select().from(replyStops).where(stop).get())?.after ?? null
  }

  /** The stop is over, and the count starts again from nothing. */
  lift(ticket: string): void {
    this.#board.write((orm) => {
      orm.delete(replyStops).where(eq(replyStops.ticket, bare(ticket))).run()
      orm.delete(replyLog).where(eq(replyLog.ticket, bare(ticket))).run()
    })
  }
}
