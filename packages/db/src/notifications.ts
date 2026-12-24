/**
 * The bell, as the console reads it: what asks for your attention, kept until you have seen
 * it — the reading half of `notifications.py`.
 *
 * **One line per ticket**: what it last rang for, and how many times it rang so. A ticket
 * whose four questions were four lines would make the bell a log of the day rather than a
 * list of what waits, so the count is of tickets that wait.
 */

import { desc } from "drizzle-orm"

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
