/**
 * What became of every ticket, one line each — the history of `state.py`.
 *
 * A line keeps the whole entry as JSON, and beside it the columns one sorts and sums on:
 * a count or a total is asked of those, never of the lines decoded.
 */

import { bare } from "@ponos/core"
import { and, asc, count, desc, eq, gte, inArray, lt, ne, sql, sum } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { record } from "./json.ts"
import { digests, history } from "./schema.ts"

export type HistoryEntry = Record<string, unknown>

/** A line cut down to what the statistics count. */
export interface OutcomeLine {
  id: string
  at: string
  status: string
  kind: string
  cost_usd: number | null
  seconds: number | null
  code: string
  merged: boolean
  reason: unknown
}

function text(value: unknown): string {
  return value ? String(value) : ""
}

function number(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const found = Number(value)
  return Number.isNaN(found) ? null : found
}

/** The entries of those lines; one that does not parse is left out. */
function entriesOf(rows: readonly { entry: string }[]): HistoryEntry[] {
  return rows.map((row) => record(row.entry)).filter((entry) => entry !== null)
}

/** One line of history: the whole entry, and beside it what one sorts and sums on. */
export function recordOutcome(board: Database, given: HistoryEntry): void {
  const entry: HistoryEntry = { at: stamp(), ...given }
  const row = {
    at: text(entry["at"]),
    ticket: text(entry["id"]),
    status: text(entry["status"]),
    kind: text(entry["kind"]),
    project: text(entry["project"]),
    seconds: number(entry["seconds"]),
    cost_usd: number(entry["cost_usd"]),
    code: text(entry["code"]),
    entry: JSON.stringify(entry),
  }
  board.write((orm) => orm.insert(history).values(row).run())
}

/** The last `limit` entries, oldest first. */
export function lastOutcomes(board: Database, limit = 20): HistoryEntry[] {
  const rows = board.read((orm) => orm.select().from(history).orderBy(desc(history.id)).limit(limit).all())
  return entriesOf(rows.toReversed())
}

/** The lines that say a schedule made this ticket, the latest first: which one, and its name then. */
export function birthsOf(board: Database, ticket: string): { schedule: string; name: string }[] {
  const which = and(eq(history.status, "scheduled"), eq(sql`replace(${history.ticket}, '-', '')`, bare(ticket)))
  const rows = quietly([], () => board.read((orm) => orm.select().from(history).where(which).orderBy(desc(history.id)).all()))
  return entriesOf(rows).map((entry) => ({ schedule: bare(text(entry["schedule"])), name: text(entry["from"]) }))
}

/** Every ticket the history says a schedule made: by its page, or by the name it had before that was kept. */
export function birthsBySchedule(board: Database): { ticket: string; schedule: string; name: string }[] {
  const which = eq(history.status, "scheduled")
  const rows = quietly([], () => board.read((orm) => orm.select().from(history).where(which).orderBy(asc(history.id)).all()))
  return entriesOf(rows).map((entry) => {
    return { ticket: bare(text(entry["id"])), schedule: bare(text(entry["schedule"])), name: text(entry["from"]) }
  })
}

function window(after: string, before: string) {
  return and(gte(history.at, after), lt(history.at, before))
}

/** The entries written from `start` up to, not including, `end`, oldest first. */
export function outcomesBetween(board: Database, start: Date, end: Date): HistoryEntry[] {
  const which = window(stamp(start), stamp(end))
  const rows = board.read((orm) => orm.select().from(history).where(which).orderBy(asc(history.id)).all())
  return entriesOf(rows)
}

/**
 * The same window, each entry over its columns: a line that does not parse still counts —
 * the spending export lists every session, whatever became of its detail.
 */
export function historyLines(board: Database, after: string, before: string): HistoryEntry[] {
  const rows = board.read((orm) =>
    orm.select().from(history).where(window(after, before)).orderBy(asc(history.id)).all(),
  )
  return rows.map(({ at, ticket, status, project, seconds, cost_usd, entry }) => ({
    at,
    id: ticket,
    status,
    project,
    seconds,
    cost_usd,
    ...record(entry),
  }))
}

/** Every line, oldest first. A merge and a reason are asked of the entry only where they matter. */
export function outcomes(board: Database): OutcomeLine[] {
  const entry = history.entry
  return board.read((orm) =>
    orm
      .select({
        id: history.ticket,
        at: history.at,
        status: history.status,
        kind: history.kind,
        cost_usd: history.cost_usd,
        seconds: history.seconds,
        code: history.code,
        merged: sql`CASE WHEN ${history.status} = 'done' AND json_valid(${entry})
          THEN COALESCE(json_extract(${entry}, '$.merged'), 0) ELSE 0 END`.mapWith(Boolean),
        reason: sql<unknown>`CASE WHEN ${history.code} = '' AND ${history.status} IN ('blocked', 'failed')
          AND json_valid(${entry}) THEN json_extract(${entry}, '$.reason') END`,
      })
      .from(history)
      .orderBy(asc(history.id))
      .all(),
  )
}

/** Every outcome the history holds, and what they cost. */
export function historyTotals(board: Database): { handled: number; spend: number } {
  const row = board.read((orm) =>
    orm
      .select({ handled: count(), spend: sum(history.cost_usd).mapWith(Number) })
      .from(history)
      .get(),
  )
  return { handled: row?.handled ?? 0, spend: row?.spend ?? 0 }
}

/**
 * The cause each ticket last stopped on, by id without dashes; one ticket's only when
 * named, under either form of its id — a line may have kept the dashes.
 */
export function causes(board: Database, ticket = ""): Map<string, string> {
  const key = bare(ticket)
  const dashed = key.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")
  const which = and(ne(history.code, ""), key ? inArray(history.ticket, [key, dashed]) : undefined)
  const rows = quietly([], () =>
    board.read((orm) =>
      orm.select({ ticket: history.ticket, code: history.code }).from(history).where(which).orderBy(history.id).all(),
    ),
  )
  return new Map(rows.map((row) => [bare(row.ticket), row.code]))
}

/** What the sessions ended since `since` cost, project by project, the dearest first. */
export function spentByProject(board: Database, since: Date): { project: string; sessions: number; cost: number }[] {
  const cost = sql`COALESCE(SUM(${history.cost_usd}), 0)`.mapWith(Number)
  return board.read((orm) =>
    orm
      .select({ project: history.project, sessions: count(), cost })
      .from(history)
      .where(gte(history.at, stamp(since)))
      .groupBy(history.project)
      .orderBy(desc(cost), asc(history.project))
      .all(),
  )
}

/** Take the digest of a period: true for the one pass that did. */
export function claimDigest(board: Database, period: string): boolean {
  const done = board.write((orm) =>
    orm.insert(digests).values({ period, at: stamp() }).onConflictDoNothing().run(),
  )
  return done.changes > 0
}

/** Give a period's digest back, because no channel took it. */
export function releaseDigest(board: Database, period: string): void {
  board.write((orm) => orm.delete(digests).where(eq(digests.period, period)).run())
}
