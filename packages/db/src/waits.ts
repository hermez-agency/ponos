/**
 * What the runner has already tried for a ticket, and what holds its merge — `state.py`.
 *
 * Local notes, like the claims: it is the machine that replays a branch or sends a session
 * after a red check that has to know when to stop. **A table that cannot be read answers
 * on the side that spends nothing**: “already done” for whatever would start a session.
 */

import { bare, CI_LABELS } from "@ponos/core"
import { and, asc, eq, lt, notInArray, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { jot } from "./flight.ts"
import { list } from "./json.ts"
import {
  baseRepairs,
  baseWaits,
  billingHolds,
  billingWaits,
  ci,
  kindSwitches,
  mends,
  networkRetries,
  prReviews,
  rebases,
  reviewedHeads,
  reworks,
  waits,
  writeUps,
} from "./schema.ts"

/** Now, as the columns read by a clock rather than by a person hold it: seconds. */
function seconds(): number {
  return Date.now() / 1000
}

// -- credit ------------------------------------------------------------------

/** The moment being waited for, in seconds; 0 when nothing is, or once it has passed. */
export function waitedUntil(board: Database, what: "spent" | "reserve" | "budget", now = seconds()): number {
  const row = quietly(undefined, () => board.read((orm) => orm.select().from(waits).where(eq(waits.what, what)).get()))
  return row && row.until > now ? row.until : 0
}

// -- replays -----------------------------------------------------------------

/**
 * How many times a validated ticket's branch has been replayed to be merged: a base can
 * move faster than a replay, all afternoon.
 */
export function rebaseCount(board: Database, ticket: string): number {
  const row = quietly(undefined, () =>
    board.read((orm) => orm.select().from(rebases).where(eq(rebases.ticket, ticket)).get()),
  )
  return row?.count ?? 0
}

/** One more replay for that ticket; how many that makes. */
export function rebased(board: Database, ticket: string): number {
  // A count nobody could keep is a limit that does not hold, not a crash.
  return quietly(1, () =>
    board.write((orm) => {
      const again = { target: rebases.ticket, set: { count: sql`${rebases.count} + 1` } }
      return orm.insert(rebases).values({ ticket, count: 1 }).onConflictDoUpdate(again).returning().get().count
    }),
  )
}

/** The ticket has left the validated column: its count starts again from zero. */
export function forgetRebases(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(rebases).where(eq(rebases.ticket, ticket)).run())
}

// -- a red base --------------------------------------------------------------

export interface BaseWait {
  base: string
  url: string
  /** The checks that are red. */
  names: string[]
}

/** A validated ticket set aside because its base is red, and not it. */
export function waitForBase(board: Database, ticket: string, { base, url, names }: BaseWait): void {
  const row = { base, url, names: names.join("\n") }
  jot(board, (orm) =>
    orm
      .insert(baseWaits)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: baseWaits.ticket, set: row })
      .run(),
  )
}

export function waitingForBase(board: Database, ticket: string): BaseWait | null {
  const row = quietly(undefined, () =>
    board.read((orm) => orm.select().from(baseWaits).where(eq(baseWaits.ticket, ticket)).get()),
  )
  return row ? { base: row.base, url: row.url, names: row.names.split("\n").filter(Boolean) } : null
}

export function forgetBaseWait(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(baseWaits).where(eq(baseWaits.ticket, ticket)).run())
}

/** The ticket opened to repair that base, "" for none. */
export function repairOf(board: Database, repository: string, base: string): string {
  const which = and(eq(baseRepairs.repository, repository), eq(baseRepairs.base, base))
  return quietly("", () => board.read((orm) => orm.select().from(baseRepairs).where(which).get())?.ticket ?? "")
}

/** Was this ticket opened by the runner to repair a red base? */
export function isRepair(board: Database, ticket: string): boolean {
  const which = sql`REPLACE(${baseRepairs.ticket}, '-', '') = ${bare(ticket)}`
  return quietly(false, () => board.read((orm) => orm.select().from(baseRepairs).where(which).get()) !== undefined)
}

/** Remember the ticket that repairs that base, so that a second is never opened. */
export function repairing(board: Database, repository: string, base: string, ticket: string): void {
  jot(board, (orm) =>
    orm
      .insert(baseRepairs)
      .values({ repository, base, ticket })
      .onConflictDoUpdate({ target: [baseRepairs.repository, baseRepairs.base], set: { ticket } })
      .run(),
  )
}

// -- the billing of GitHub Actions -------------------------------------------

export type BillingHold = typeof billingHolds.$inferSelect

/**
 * An account whose billing refuses its jobs. Whether it is news: true only for the first
 * ticket to find it, the one that says it out loud.
 */
export function holdBilling(board: Database, account: string, name: string, reason: string): boolean {
  const row = { account, name, reason, since: stamp(), probed: seconds() }
  return quietly(
    false,
    () => board.write((orm) => orm.insert(billingHolds).values(row).onConflictDoNothing().run()).changes > 0,
  )
}

/** The accounts held by their billing, oldest first. */
export function heldAccounts(board: Database): BillingHold[] {
  return quietly([], () =>
    board.read((orm) => orm.select().from(billingHolds).orderBy(asc(billingHolds.since)).all()),
  )
}

export function heldAccount(board: Database, account: string): BillingHold | null {
  return heldAccounts(board).find((one) => one.account === account) ?? null
}

/** The refused jobs of that account were just asked to run again. */
export function billingProbed(board: Database, account: string, moment: number): void {
  jot(board, (orm) => orm.update(billingHolds).set({ probed: moment }).where(eq(billingHolds.account, account)).run())
}

export function liftBilling(board: Database, account: string): void {
  jot(board, (orm) => orm.delete(billingHolds).where(eq(billingHolds.account, account)).run())
}

/** A validated ticket whose merge waits on its account's billing. */
export function waitForBilling(board: Database, ticket: string, account: string): void {
  const row = { account, at: seconds() }
  jot(board, (orm) =>
    orm
      .insert(billingWaits)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: billingWaits.ticket, set: row })
      .run(),
  )
}

/** The account a ticket waits on, "" for none. */
export function waitingForBilling(board: Database, ticket: string): string {
  const which = eq(billingWaits.ticket, ticket)
  return quietly("", () => board.read((orm) => orm.select().from(billingWaits).where(which).get())?.account ?? "")
}

export function forgetBillingWait(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(billingWaits).where(eq(billingWaits.ticket, ticket)).run())
}

/**
 * Let go of the waits of tickets no longer validated, and of the holds nothing waits on. A
 * wait younger than `olderThan` is kept: its ticket is being moved as it is read.
 */
export function settleBilling(board: Database, validated: ReadonlySet<string>, olderThan: number): void {
  jot(board, (orm) => {
    for (const { ticket } of orm.select().from(billingWaits).where(lt(billingWaits.at, olderThan)).all()) {
      if (!validated.has(ticket)) orm.delete(billingWaits).where(eq(billingWaits.ticket, ticket)).run()
    }
    const waited = orm.select({ account: billingWaits.account }).from(billingWaits)
    orm.delete(billingHolds).where(notInArray(billingHolds.account, waited)).run()
  })
}

// -- what is done once -------------------------------------------------------

/** Has this ticket's session already been asked for the report it did not write? */
export function writtenUp(board: Database, ticket: string): boolean {
  const which = eq(writeUps.ticket, ticket)
  return quietly(true, () => board.read((orm) => orm.select().from(writeUps).where(which).get()) !== undefined)
}

export function wroteUp(board: Database, ticket: string): void {
  jot(board, (orm) => orm.insert(writeUps).values({ ticket, at: stamp() }).onConflictDoNothing().run())
}

/** Has this ticket already been made code by the runner, on a session's word? */
export function switchedKind(board: Database, ticket: string): boolean {
  const which = eq(kindSwitches.ticket, ticket)
  return quietly(true, () => board.read((orm) => orm.select().from(kindSwitches).where(which).get()) !== undefined)
}

export function switchKind(board: Database, ticket: string): void {
  jot(board, (orm) => orm.insert(kindSwitches).values({ ticket, at: stamp() }).onConflictDoNothing().run())
}

/** Has a session already been sent after the red checks of the ticket's branch at `head`? */
export function mended(board: Database, ticket: string, head: string): boolean {
  const which = and(eq(mends.ticket, ticket), eq(mends.head, head))
  return quietly(true, () => board.read((orm) => orm.select().from(mends).where(which).get()) !== undefined)
}

export function mending(board: Database, ticket: string, head: string): void {
  jot(board, (orm) => orm.insert(mends).values({ ticket, head, at: stamp() }).onConflictDoNothing().run())
}

/** That repair never ran (no credit left): it may be asked for again. */
export function forgetMending(board: Database, ticket: string, head: string): void {
  jot(board, (orm) =>
    orm
      .delete(mends)
      .where(and(eq(mends.ticket, ticket), eq(mends.head, head)))
      .run(),
  )
}

// -- a cut network -----------------------------------------------------------

/** How many times a cut network or API has put this ticket back in line. */
export function networkAttempts(board: Database, ticket: string): number {
  const which = eq(networkRetries.ticket, ticket)
  return quietly(0, () => board.read((orm) => orm.select().from(networkRetries).where(which).get())?.attempts ?? 0)
}

/** One more retry spent on this ticket: the count it stands at. */
export function networkRetried(board: Database, ticket: string): number {
  jot(board, (orm) => {
    const again = { target: networkRetries.ticket, set: { attempts: sql`${networkRetries.attempts} + 1` } }
    orm.insert(networkRetries).values({ ticket, attempts: 1 }).onConflictDoUpdate(again).run()
  })
  return networkAttempts(board, ticket)
}

export function forgetNetworkRetries(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(networkRetries).where(eq(networkRetries.ticket, ticket)).run())
}

// -- the pull request --------------------------------------------------------

/**
 * The commit the pull request was at when it went to review, or "": what a validation is a
 * validation *of*. Nothing recorded is no reason to refuse.
 */
export function reviewedHead(board: Database, ticket: string): string {
  const which = eq(reviewedHeads.ticket, ticket)
  return quietly("", () => board.read((orm) => orm.select().from(reviewedHeads).where(which).get())?.head ?? "")
}

export function reviewing(board: Database, ticket: string, head: string): void {
  if (!head) return
  const row = { head, at: stamp() }
  jot(board, (orm) =>
    orm
      .insert(reviewedHeads)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: reviewedHeads.ticket, set: row })
      .run(),
  )
}

/** What the runner last read of a pull request's checks. */
export type CiRow = Omit<typeof ci.$inferSelect, "ticket" | "checks"> & { checks: unknown[] }

/**
 * By ticket id without dashes, what a card is drawn with: read from here, so that opening
 * the board never asks GitHub anything.
 */
export function ciRows(board: Database): Map<string, CiRow> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(ci).all()))
  return new Map(rows.map(({ ticket, checks, ...row }) => [bare(ticket), { ...row, checks: list(checks) }]))
}

export type CiState = keyof typeof CI_LABELS

export interface CiCard {
  state: CiState
  label: string
  checks: unknown[]
  link: string
  /** How many times the CI was handed back to a session, out of `limit`. */
  retries: number
  limit: number
}

/** What a card shows of a stored row; null when there is nothing worth drawing. */
export function ciCard(row: CiRow | null | undefined, url: string, { retries = 0, limit = 0 } = {}): CiCard | null {
  const state = row?.state
  if (!row || row.url !== url || (state !== "pending" && state !== "passed" && state !== "failed")) return null
  const link = `${url.replace(/\/+$/, "")}/checks`
  return { state, label: CI_LABELS[state], checks: row.checks, link, retries, limit }
}

export function keepCi(board: Database, ticket: string, { url, head, state, checks, since, asked }: CiRow): void {
  const row = { url, head, state, checks: JSON.stringify(checks), since, asked }
  jot(board, (orm) =>
    orm
      .insert(ci)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: ci.ticket, set: row })
      .run(),
  )
}

/** Stop following those tickets: they have left review. */
export function dropCi(board: Database, tickets: Iterable<string>): void {
  jot(board, (orm) => {
    for (const ticket of tickets) orm.delete(ci).where(eq(ci.ticket, ticket)).run()
  })
}

export interface Rework {
  /** How many times its CI was handed back to a session. */
  count: number
  /** Whether a red base was said already. */
  baseSaid: boolean
}

export function reworkCounts(board: Database): Map<string, Rework> {
  const rows = quietly([], () => board.read((orm) => orm.select().from(reworks).all()))
  return new Map(rows.map((row) => [bare(row.ticket), { count: row.count, baseSaid: row.base_said }]))
}

/** Write the counter of that ticket; zero and nothing said is no row at all. */
export function keepRework(board: Database, ticket: string, { count, baseSaid }: Rework): void {
  jot(board, (orm) => {
    if (count <= 0 && !baseSaid) return orm.delete(reworks).where(eq(reworks.ticket, ticket)).run()
    const row = { count, base_said: baseSaid }
    return orm
      .insert(reworks)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: reworks.ticket, set: row })
      .run()
  })
}

/** What was read of a pull request's reviews. */
export type ReviewRow = Omit<typeof prReviews.$inferSelect, "ticket" | "pending"> & { pending: unknown[] }

/** Null before the first reading. */
export function reviewRow(board: Database, ticket: string): ReviewRow | null {
  const which = eq(prReviews.ticket, ticket)
  const found = quietly(undefined, () => board.read((orm) => orm.select().from(prReviews).where(which).get()))
  if (!found) return null
  const { ticket: _, pending, ...row } = found
  return { ...row, pending: list(pending) }
}

export function keepReview(board: Database, ticket: string, given: ReviewRow): void {
  const row = { ...given, pending: JSON.stringify(given.pending) }
  jot(board, (orm) =>
    orm
      .insert(prReviews)
      .values({ ...row, ticket })
      .onConflictDoUpdate({ target: prReviews.ticket, set: row })
      .run(),
  )
}

/** Forget that ticket's reviews: its pull request is merged. */
export function dropReview(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(prReviews).where(eq(prReviews.ticket, ticket)).run())
}
