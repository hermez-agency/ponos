/**
 * What is in flight on this machine, and what the scheduler says of it — `state.py`.
 *
 * The claims are the column each ticket was taken from, so that a run which dies mid-way
 * is recovered as what it was; the sessions, what whoever schedules next adopts. Every
 * note here is kept `quietly`: one nobody could write is one nobody reads, and never a
 * reason to fail a run.
 */

import { bare } from "@ponos/core"
import { asc, eq } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { quietly } from "./errors.ts"
import { record } from "./json.ts"
import { claims, held, phases, places, sessions } from "./schema.ts"

/** Write a note the runner can do without. */
export function jot(board: Database, work: (orm: Orm) => unknown): void {
  quietly(undefined, () => {
    board.write((orm) => {
      work(orm)
    })
  })
}

// -- the sessions, for whoever schedules after this process ------------------

export interface FollowedSession {
  session: string
  ticket: string
  /** What finds its process again: the runner's own words, kept as given. */
  handle: Record<string, unknown>
  /** What continuing its ticket after a restart takes, as JSON; "" for a session nobody continues. */
  job: string
  started: string
}

/** Write down a session the moment it is started. */
export function trackSession(board: Database, given: Omit<FollowedSession, "started">): void {
  const row = { ticket: bare(given.ticket), handle: JSON.stringify(given.handle), job: given.job, started: stamp() }
  jot(board, (orm) =>
    orm
      .insert(sessions)
      .values({ session: given.session, ...row })
      .onConflictDoUpdate({ target: sessions.session, set: row })
      .run(),
  )
}

export function untrackSession(board: Database, session: string): void {
  jot(board, (orm) => orm.delete(sessions).where(eq(sessions.session, session)).run())
}

/** The sessions written down and not yet seen to their end, oldest first. */
export function followedSessions(board: Database): FollowedSession[] {
  const rows = quietly([], () =>
    board.read((orm) => orm.select().from(sessions).orderBy(asc(sessions.started)).all()),
  )
  return rows.flatMap((row) => {
    const handle = record(row.handle)
    return handle ? [{ ...row, handle }] : []
  })
}

/**
 * The tickets that are work in flight here: a session followed by this process (`live`),
 * one written down, or a claim. What every cleaning leaves alone.
 */
export function going(board: Database, live: Iterable<string>): Set<string> {
  const kept = [...claimed(board).keys(), ...followedSessions(board).map((row) => row.ticket)]
  return new Set([...live, ...kept].map(bare))
}

// -- the scheduler's own words -----------------------------------------------

/** What the scheduler says of its places and its queue, for `status` and the console. */
export function keepPlaces(board: Database, snapshot: Record<string, unknown>): void {
  const row = { snapshot: JSON.stringify(snapshot), at: stamp() }
  jot(board, (orm) =>
    orm
      .insert(places)
      .values({ id: 1, ...row })
      .onConflictDoUpdate({ target: places.id, set: row })
      .run(),
  )
}

/** The last of them, with when; null when there is none. */
export function lastPlaces(board: Database): (Record<string, unknown> & { at: string }) | null {
  const row = quietly(undefined, () => board.read((orm) => orm.select().from(places).where(eq(places.id, 1)).get()))
  const snapshot = row && record(row.snapshot)
  return snapshot ? { ...snapshot, at: row.at } : null
}

// -- claims ------------------------------------------------------------------

/**
 * Remember which column a ticket was taken from. Moving it to “in progress” is what stops
 * a second run from taking it, and what erases where it came from: re-doing the work of a
 * ticket somebody had already accepted is not recovery, it is a second ticket.
 */
export function claim(board: Database, ticket: string, status: string): void {
  jot(board, (orm) =>
    orm.insert(claims).values({ ticket, status }).onConflictDoUpdate({ target: claims.ticket, set: { status } }).run(),
  )
}

/** Forget a claim: the ticket has left “in progress” under its own steam. */
export function release(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(claims).where(eq(claims.ticket, ticket)).run())
}

/** The column each ticket in flight was taken from. */
export function claimed(board: Database): Map<string, string> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(claims).all()))
  return new Map(rows.map((row) => [row.ticket, row.status]))
}

// -- phases ------------------------------------------------------------------

export interface Phase {
  phase: string
  detail: string
  since: string
}

/**
 * What a ticket in progress is going through now, and since when. It is not always in a
 * session: replayed onto its base, waiting for its CI, none of that writes a log, and the
 * console had nothing to say for an hour but “starting…”.
 */
export function enter(board: Database, ticket: string, phase: string, detail = ""): void {
  const row = { phase, detail, since: stamp() }
  jot(board, (orm) =>
    orm
      .insert(phases)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: phases.ticket, set: row })
      .run(),
  )
}

export function leave(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(phases).where(eq(phases.ticket, ticket)).run())
}

export function currentPhases(board: Database): Map<string, Phase> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(phases).all()))
  return new Map(rows.map(({ ticket, ...phase }) => [ticket, phase]))
}

// -- why a ready ticket waits ------------------------------------------------

export interface HeldReason {
  reason: string
  detail: string
}

/** Why each of these ready tickets was left in its column: the whole set, replacing the last one. */
export function hold(board: Database, reasons: ReadonlyMap<string, HeldReason>): void {
  jot(board, (orm) => {
    orm.delete(held).run()
    for (const [ticket, { reason, detail }] of reasons) orm.insert(held).values({ ticket, reason, detail }).run()
  })
}

export function heldReasons(board: Database): Map<string, HeldReason> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(held).all()))
  return new Map(rows.map(({ ticket, ...reason }) => [ticket, reason]))
}
