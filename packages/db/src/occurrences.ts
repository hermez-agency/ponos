/** The occurrences of the schedules, and those waiting for a person to read them — `state.py`. */

import { bare } from "@ponos/core"
import { and, desc, eq, gte, inArray } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { jot } from "./flight.ts"
import { occurrences, scheduleSlots, schedulesToReview } from "./schema.ts"

export type Outcome = "born" | "launched" | "skipped" | "failed"
export type Occurrence = Omit<typeof occurrences.$inferSelect, "id" | "schedule">

/**
 * One occurrence of a schedule. Never a reason to fail a pass: a console that cannot say
 * where a ticket came from is better than a schedule that stops making them.
 */
export function occurred(
  board: Database,
  schedule: string,
  outcome: Outcome,
  { ticket = "", ...said }: { ticket?: string; title?: string; reason?: string; run?: string } = {},
): void {
  const row = { schedule: bare(schedule), at: stamp(), outcome, ticket: bare(ticket), ...said }
  jot(board, (orm) => orm.insert(occurrences).values(row).run())
}

/**
 * Take the occurrence that falls due at `due`: true for the one pass that gets it. The key
 * is the schedule and its due moment, so neither two passes reading the same late date nor
 * a restart can make its ticket twice. A database that cannot be written answers no: a
 * ticket skipped is cheaper than two sessions for the same post.
 */
export function takeSlot(board: Database, schedule: string, due: Date): boolean {
  const row = { schedule: bare(schedule), due: stamp(due), at: stamp() }
  return quietly(
    false,
    () => board.write((orm) => orm.insert(scheduleSlots).values(row).onConflictDoNothing().run()).changes === 1,
  )
}

/** Has a ticket been made for this schedule at or after `since`, closed or not? */
export function madeSince(board: Database, schedule: string, since: Date): boolean {
  const which = and(
    eq(occurrences.schedule, bare(schedule)),
    inArray(occurrences.outcome, ["born", "launched"]),
    gte(occurrences.at, stamp(since)),
  )
  return quietly(false, () => board.read((orm) => orm.select().from(occurrences).where(which).get()) !== undefined)
}

/** The schedule a ticket was born from, "" for one written by hand — `schedule_of`, `born_of`. */
export function bornOf(board: Database, ticket: string): string {
  return quietly("", () => {
    const row = board.read((orm) =>
      orm
        .select()
        .from(occurrences)
        .where(eq(occurrences.ticket, bare(ticket)))
        .orderBy(desc(occurrences.id))
        .get(),
    )
    return row?.schedule ?? ""
  })
}

/** Every occurrence of a schedule kept, the latest first. */
export function occurrencesOf(board: Database, schedule: string): Occurrence[] {
  const rows = quietly([], () =>
    board.read((orm) =>
      orm
        .select()
        .from(occurrences)
        .where(eq(occurrences.schedule, bare(schedule)))
        .orderBy(desc(occurrences.id))
        .all(),
    ),
  )
  return rows.map((row) => {
    const { id: _, schedule: __, ...occurrence } = row
    return occurrence
  })
}

/** A schedule an MCP client wrote: it waits for a person to read it, then turn it on. */
export function toReview(board: Database, schedule: string): void {
  const row = { schedule: bare(schedule), at: stamp() }
  jot(board, (orm) => orm.insert(schedulesToReview).values(row).onConflictDoNothing().run())
}

/** That schedule was turned on, or deleted. */
export function reviewed(board: Database, schedule: string): void {
  jot(board, (orm) => orm.delete(schedulesToReview).where(eq(schedulesToReview.schedule, bare(schedule))).run())
}

export function unreviewedSchedules(board: Database): Set<string> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(schedulesToReview).all()))
  return new Set(rows.map((row) => row.schedule))
}
