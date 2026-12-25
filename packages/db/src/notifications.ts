/**
 * The bell: what asks for your attention, kept until you have seen it — `notifications.py`.
 * The run that lived a moment rings it, the console reads it, marks it read, lets go of it.
 *
 * Rare on purpose: a ticket picked up or in progress is routine and never lands here. And one
 * unread notification per ticket and kind: a ticket that asks twice before you looked is still
 * one question waiting. A bell that cannot be written is never a reason for a ticket to fail.
 *
 * **One line per ticket**: what it last rang for, and how many times it rang so. A ticket
 * whose four questions were four lines would make the bell a log of the day rather than a
 * list of what waits, so the count is of tickets that wait.
 */

import { causeOf, knownBlock, parseTimestamp } from "@ponos/core"
import { and, desc, eq, inArray, lt, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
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

export type Bell = "question" | "review" | "ci" | "failed" | "blocked"

/**
 * The bell a moment of a ticket rings, "" for the routine ones. A stop that only an answer
 * lifts is a session waiting for you; checks that are red are the CI's; any other is a block.
 */
export function bellOf(verdict: string, code = ""): Bell | "" {
  if (verdict === "review" || verdict === "failed") return verdict
  if (verdict !== "blocked") return ""
  if (code === "merge.checks-failed" || code === "ci.rework-exhausted") return "ci"
  const known = knownBlock(code)
  if (!known) return "question"
  const { action, family } = causeOf(known)
  return family === "question" || action === "answer" ? "question" : "blocked"
}

const forget = (orm: Orm): void => {
  const oldest = stamp(new Date(Date.now() - KEPT))
  orm.delete(notifications).where(and(ne(notifications.read_at, ""), lt(notifications.read_at, oldest))).run()
}

/** Ring it; whether it rang anew, which is what a phone is told about. */
export function ringBell(board: Database, kind: Bell, ticket: string, title: string): boolean {
  return quietly(false, () =>
    board.write((orm) => {
      const same = and(unread, eq(notifications.ticket, ticket), eq(notifications.kind, kind))
      if (orm.select().from(notifications).where(same).get()) return false
      orm.insert(notifications).values({ kind, ticket, title, at: stamp() }).run()
      forget(orm)
      return true
    }),
  )
}

/** Mark read the ticket of one notification — or, with no id, all of them. */
export function readNotifications(board: Database, id?: number): void {
  quietly(undefined, () => {
    board.write((orm) => {
      const rung = orm.select({ ticket: notifications.ticket }).from(notifications)
      const which = id === undefined ? unread : and(unread, inArray(notifications.ticket, rung.where(eq(notifications.id, id))))
      orm.update(notifications).set({ read_at: stamp() }).where(which).run()
      forget(orm)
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
