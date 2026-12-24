/**
 * The bell, as the console reads it: what asks for your attention, kept until you have seen
 * it — the console's half of `notifications.py`: read, marked read, let go of.
 *
 * **One line per ticket**: what it last rang for, and how many times it rang so. A ticket
 * whose four questions were four lines would make the bell a log of the day rather than a
 * list of what waits, so the count is of tickets that wait.
 */

import { parseTimestamp } from "@ponos/core"
import { and, desc, eq, inArray, lt, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { notifications } from "./schema.ts"

/** How many tickets are listed — but never fewer than wait, however old they are. */
const LISTED = 50

export function recentNotifications(board: Database, limit = LISTED) {
  const rows = quietly([], () =>
    board.read((orm) => orm.select().from(notifications).orderBy(desc(notifications.id)).all()),
  )
  const waiting = new Set(rows.filter((row) => !row.read_at).map((row) => row.ticket))
  const lines = [...Map.groupBy(rows, (row) => row.ticket)].flatMap(([ticket, rung]) => {
    const [last] = rung // the latest
    if (!last) return []
    const { id, kind, title, at } = last
    const count = rung.filter((row) => row.kind === kind).length
    return [{ id, kind, ticket, title, at, read: !waiting.has(ticket), count }]
  })
  const items = lines.toSorted((one, other) => Number(one.read) - Number(other.read))
  return { items: items.slice(0, Math.max(limit, waiting.size)), unread: waiting.size }
}

/** The columns in which a ticket still needs what its bell rang for. */
const STILL: Readonly<Record<string, readonly string[]>> = {
  question: ["blocked", "failed"],
  review: ["review"],
  ci: ["blocked", "failed"],
  failed: ["failed", "blocked"],
  blocked: ["blocked", "failed"],
}

/** How long a bell is trusted over a board edited before it: longer than a read may lag behind the move. */
const SETTLING = 2 * 60_000
/** How long a notification you have read is kept. */
const KEPT = 30 * 86_400_000

const unread = eq(notifications.read_at, "")

/** Mark read the ticket of one notification — or, with no id, all of them. */
export function readNotifications(board: Database, id?: number): void {
  quietly(undefined, () => {
    board.write((orm) => {
      const rung = orm.select({ ticket: notifications.ticket }).from(notifications)
      const which = id === undefined ? unread : and(unread, inArray(notifications.ticket, rung.where(eq(notifications.id, id))))
      orm.update(notifications).set({ read_at: stamp() }).where(which).run()
      const oldest = stamp(new Date(Date.now() - KEPT))
      orm.delete(notifications).where(and(ne(notifications.read_at, ""), lt(notifications.read_at, oldest))).run()
    })
  })
}

/** A ticket as a board just read says it: the column it is drawn in, and when it was edited. */
export interface SettledTicket {
  id: string
  column: string
  edited?: string
}

/**
 * Mark read what the board says no longer needs you, once the board was edited after the
 * bell rang or it has had time to settle. A ticket the board does not hold is left as it
 * is: a board read is not a deletion.
 */
export function settleNotifications(board: Database, tickets: readonly SettledTicket[], now = new Date()): void {
  if (tickets.length === 0) return
  const drawn = new Map(tickets.map((ticket) => [ticket.id, ticket]))
  quietly(undefined, () => {
    board.write((orm) => {
      const rows = orm.select().from(notifications).where(unread).all()
      const done = rows.filter(({ kind, ticket, at }) => {
        const found = drawn.get(ticket)
        if (!found || STILL[kind]?.includes(found.column)) return false
        const [rung, edited] = [parseTimestamp(at), parseTimestamp(found.edited)]
        return !rung || now.getTime() - rung.getTime() >= SETTLING || (edited !== null && edited > rung)
      })
      const ids = done.map((row) => row.id)
      if (ids.length > 0) orm.update(notifications).set({ read_at: stamp(now) }).where(inArray(notifications.id, ids)).run()
    })
  })
}
