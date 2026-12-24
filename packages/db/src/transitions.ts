/**
 * The status each ticket was last seen with, and what its « On » prompt was run for — the
 * tables of `transitions.py`. The daemon watches the statuses and runs the prompts.
 *
 * **A change is written down before it is run.** The status last seen moves forward in the
 * transaction that writes the change, so that a restart finds both or neither. One left
 * `running` by a run that died is closed and never run again: its session may have done half of
 * what it was asked, and a second go at “create the ticket” is two tickets.
 */

import { bare, head } from "@ponos/core"
import { and, asc, desc, eq, lt } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { transitions, watched } from "./schema.ts"

/**
 * Take `status` as the starting point of a ticket nobody watches yet, and leave a watched
 * one alone. A prompt just written is only seen at the daemon's next look, as a first
 * sight: a ticket moved in between would lose its first change.
 */
export function beginWatching(board: Database, ticket: string, status: string): void {
  const row = { ticket: bare(ticket), status, depth: 0, at: stamp() }
  board.write((orm) => orm.insert(watched).values(row).onConflictDoNothing().run())
}

/** How much of the result a row keeps: it is read in a table, not archived. */
const LONGEST_RESULT = 600

export type TransitionState = "pending" | "running" | "ok" | "failed" | "skipped"
export type Transition = typeof transitions.$inferSelect

/**
 * Remember the status a ticket has now; the change that is to be run, if it moved. Null for no
 * change: a ticket never seen before is a starting point, and one more than `deepest`
 * generations down a chain of prompts is written as skipped.
 */
export function observeStatus(
  board: Database,
  ticket: string,
  status: string,
  { title, deepest }: { title: string; deepest: number },
): Transition | null {
  return board.write((orm) => {
    const [its, at] = [eq(watched.ticket, ticket), stamp()]
    const seen = orm.select().from(watched).where(its).get()
    if (!seen) {
      orm.insert(watched).values({ ticket, status, depth: 0, at }).run()
      return null
    }
    const { depth, status: old } = seen
    if (old === status) return null
    orm.update(watched).set({ status, at }).where(its).run()
    const change = { ticket, title, old, new: status, depth, seen_at: at }
    if (depth <= deepest) return orm.insert(transitions).values({ ...change, state: "pending" }).returning().get()
    const result = `chain deeper than ${deepest} generation(s): not run`
    orm.insert(transitions).values({ ...change, state: "skipped", ended_at: at, result }).run()
    return null
  })
}

/**
 * Watch no more the tickets that carry no prompt: their last status would be stale the day one
 * is written again. A ticket born of an execution keeps its row, where its generation is.
 */
export function watchOnly(board: Database, kept: ReadonlySet<string>): void {
  board.write((orm) => {
    for (const { ticket } of orm.select().from(watched).where(eq(watched.depth, 0)).all()) {
      if (!kept.has(ticket)) orm.delete(watched).where(eq(watched.ticket, ticket)).run()
    }
  })
}

/** Take `status` as a ticket's starting point and run nothing; `depth` for one an execution created. */
export function adoptStatus(board: Database, ticket: string, status: string, depth?: number): void {
  const row = { status, at: stamp(), ...(depth !== undefined && { depth }) }
  board.write((orm) =>
    orm.insert(watched).values({ ticket, ...row }).onConflictDoUpdate({ target: watched.ticket, set: row }).run(),
  )
}

/** Close the executions started longer ago than that, which a run died in the middle of. */
export function abandonTransitions(board: Database, olderThanSeconds: number): void {
  const before = stamp(new Date(Date.now() - olderThanSeconds * 1000))
  const lost = and(eq(transitions.state, "running"), lt(transitions.started_at, before))
  const ended = { state: "failed", ended_at: stamp(), result: "interrupted: the runner stopped during this execution" }
  board.write((orm) => orm.update(transitions).set(ended).where(lost).run())
}

/** The changes still to be run, the oldest first. */
export function pendingTransitions(board: Database, limit: number): Transition[] {
  const waiting = eq(transitions.state, "pending")
  return board.read((orm) => orm.select().from(transitions).where(waiting).orderBy(asc(transitions.id)).limit(limit).all())
}

/** Take a pending change to run it; false when somebody else has it. */
export function startTransition(board: Database, id: number): boolean {
  const which = and(eq(transitions.id, id), eq(transitions.state, "pending"))
  const started = { state: "running", started_at: stamp() }
  return Number(board.write((orm) => orm.update(transitions).set(started).where(which).run()).changes) === 1
}

/** Its session never started, for want of credit: nothing was done, and the change is still to be run. */
export function requeueTransition(board: Database, id: number): void {
  board.write((orm) => orm.update(transitions).set({ state: "pending", started_at: "" }).where(eq(transitions.id, id)).run())
}

export function endTransition(
  board: Database,
  id: number,
  state: "ok" | "failed" | "skipped",
  { result = "", ...ran }: Partial<Pick<Transition, "result" | "cost_usd" | "seconds" | "session" | "project">>,
): void {
  const ended = { state, ended_at: stamp(), result: head(result, LONGEST_RESULT), ...ran }
  board.write((orm) => orm.update(transitions).set(ended).where(eq(transitions.id, id)).run())
}

/** The executions of one ticket's prompt, the latest first. */
export function transitionsOf(board: Database, ticket: string, limit = 50) {
  const { id, old, new: next, depth, state, seen_at, started_at, ended_at, cost_usd, seconds, session, result } = transitions
  const shown = { id, old, new: next, depth, state, seen_at, started_at, ended_at, cost_usd, seconds, session, result }
  return quietly([], () =>
    board.read((orm) =>
      orm.select(shown).from(transitions).where(eq(transitions.ticket, bare(ticket))).orderBy(desc(id)).limit(limit).all(),
    ),
  )
}
