/**
 * The ticket as `ponos.db` keeps it: a row, and its comments — `tickets.py`.
 *
 * **The three parts of a ticket are three columns.** `mission` is what you write, `result`
 * what the ticket delivers — the last version of `ticket_results` — and `journal` what
 * Ponos rewrites at the end of every session: each is rewritten without ever having to
 * read the others back.
 *
 * **The id is a UUID, dashes removed.** Every other table names a ticket that way.
 */

import { randomUUID } from "node:crypto"

import { bare, publicId, resolveProject, STATUSES, trim, trimEnd } from "@ponos/core"
import { and, asc, count, desc, eq, getTableColumns, inArray, like, max, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { isTaken } from "./errors.ts"
import { StoreError } from "./page.ts"
import { parsePublicId, takePublicId } from "./public-ids.ts"
import { ticketAfter, ticketComments, ticketMoves, ticketResults, tickets } from "./schema.ts"

type Row = typeof tickets.$inferSelect

/** A ticket read back, and the tickets it comes after. */
export type TicketRecord = Row & { after: string[] }

/**
 * A ticket as a list reads it: without its three long texts, and without their names, so that
 * nobody takes a text that was not read for an empty one and writes it back. `getTicket` has them.
 */
export type ListedTicket = Omit<TicketRecord, "mission" | "result" | "journal">

/** What a caller may write: the id, the number and the two dates are the table's own. */
export type TicketValues = Partial<Omit<TicketRecord, "id" | "prefix" | "number" | "created_at" | "edited_at">>

/** One version of a ticket's result. */
export type ResultVersion = Omit<typeof ticketResults.$inferSelect, "id" | "ticket">

export type TicketComment = Omit<typeof ticketComments.$inferSelect, "session">

/** A write the tickets refuse: a status nobody has, a loop, a ticket that is not there. */
export class TicketRefused extends StoreError {}

function withAfter(orm: Orm, row: Row): TicketRecord {
  const after = orm
    .select({ after: ticketAfter.after })
    .from(ticketAfter)
    .where(eq(ticketAfter.ticket, row.id))
    .orderBy(asc(ticketAfter.after))
    .all()
  return { ...row, after: after.map((one) => one.after) }
}

function rowOf(orm: Orm, id: string): Row | undefined {
  return orm.select().from(tickets).where(eq(tickets.id, id)).get()
}

function check({ status }: TicketValues): void {
  if (status !== undefined && !STATUSES.some((known) => known === status)) {
    throw new TicketRefused(`no such status: '${status}'`)
  }
}

/** The ids of what a ticket comes after, each once, in the order they are kept. */
function wantedOf(after: readonly string[]): string[] {
  return [...new Set(after.map(bare))].toSorted()
}

/**
 * The loop `ticket` would close by coming after `wanted` — its ids, from it back to it —
 * or nothing. The first way back found is the one said: enough to see what to undo.
 */
function loop(orm: Orm, ticket: string, wanted: readonly string[]): string[] {
  const cameFrom = new Map(wanted.map((key) => [key, ticket]))
  const stack = [...cameFrom.keys()]
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (node === ticket) {
      const path = [ticket]
      for (let step = cameFrom.get(ticket); step !== undefined && step !== ticket; step = cameFrom.get(step)) {
        path.unshift(step)
      }
      // From the ticket, through what it would wait for.
      return [ticket, ...path]
    }
    for (const { after } of orm.select().from(ticketAfter).where(eq(ticketAfter.ticket, node)).all()) {
      if (cameFrom.has(after)) continue
      cameFrom.set(after, node)
      stack.push(after)
    }
  }
  return []
}

function refuseLoop(orm: Orm, ticket: string, wanted: readonly string[]): void {
  const names = loop(orm, ticket, wanted).map((key) => {
    const row = rowOf(orm, key)
    return (row && (publicId(row) || row.title)) || key.slice(0, 8)
  })
  if (names.length === 0) return
  if (names.length === 2) throw new TicketRefused(`${names[0]} cannot wait for itself`)
  throw new TicketRefused(
    `circular dependency: ${names.join(" → ")} — ` +
      `${names[0]} would wait, through ${names.slice(1, -1).join(", ")}, for itself`,
  )
}

/** Throws when `ticket` coming after `wanted` would close a loop — before anything is written. */
export function checkAfter(board: Database, ticket: string, wanted: readonly string[]): void {
  board.read((orm) => refuseLoop(orm, bare(ticket), wantedOf(wanted)))
}

/** Write a new ticket, under `id` when it already has one somewhere else. */
export function createTicket(
  board: Database,
  title: string,
  { id = "", after = [], ...values }: TicketValues & { id?: string; created_at?: string; edited_at?: string } = {},
): TicketRecord {
  check(values)
  const ticket = bare(id) || randomUUID().replaceAll("-", "")
  // No ticket without a project: « Sans projet » is the project of those that name none.
  const project = values.project || resolveProject("", () => [])
  const now = stamp()
  return board.write((orm) => {
    const row = { created_at: now, edited_at: now, ...values, id: ticket, title, project }
    try {
      orm
        .insert(tickets)
        .values({ ...row, ...takePublicId(orm, project) })
        .run()
    } catch (error) {
      if (isTaken(error)) throw new TicketRefused(`ticket ${ticket} already exists`, { cause: error })
      throw error
    }
    writeAfter(orm, ticket, wantedOf(after))
    return readTicket(orm, ticket)
  })
}

function writeAfter(orm: Orm, ticket: string, wanted: readonly string[]): void {
  refuseLoop(orm, ticket, wanted)
  orm.delete(ticketAfter).where(eq(ticketAfter.ticket, ticket)).run()
  for (const after of wanted) orm.insert(ticketAfter).values({ ticket, after }).run()
}

function readTicket(orm: Orm, id: string): TicketRecord {
  const row = rowOf(orm, id)
  if (!row) throw new TicketRefused(`no such ticket: ${id}`)
  return withAfter(orm, row)
}

export function getTicket(board: Database, ticket: string): TicketRecord | null {
  return board.read((orm) => {
    const row = rowOf(orm, bare(ticket))
    return row ? withAfter(orm, row) : null
  })
}

/**
 * The one ticket a reference names, or null: the public id whatever its case, the id of
 * thirty-two characters with or without dashes, the eight last characters that used to
 * be the short id, and a URL ending with any of them.
 */
export function resolveTicket(board: Database, reference: string): TicketRecord | null {
  const text = trim((trimEnd(trim(reference), "/").split("/").at(-1) ?? "").split("?", 1)[0] ?? "")
  const said = parsePublicId(text)
  const id = bare(text).toLowerCase()
  return board.read((orm) => {
    const found = () => {
      const asked = orm.select().from(tickets)
      if (said) return asked.where(and(eq(tickets.prefix, said.prefix), eq(tickets.number, said.number))).all()
      if (id.length === 32) return asked.where(eq(tickets.id, id)).all()
      return /^[0-9a-f]{8,}$/.test(id) ? asked.where(like(tickets.id, `%${id}`)).all() : []
    }
    const [row, ...others] = found()
    return row && others.length === 0 ? withAfter(orm, row) : null
  })
}

const { mission: _mission, result: _result, journal: _journal, ...LISTED } = getTableColumns(tickets)

/**
 * The tickets in a status, or in one of several, and/or a project: highest priority first,
 * oldest first among equals. The long texts stay in the database: SQLite sorts in a file of its
 * own, which every one of them would be copied to, at every pass of the daemon.
 */
export function listTickets(
  board: Database,
  { status = "", project = "" }: { status?: string | readonly string[]; project?: string } = {},
): ListedTicket[] {
  return board.read((orm) => {
    const rows = orm
      .select(LISTED)
      .from(tickets)
      .where(
        and(
          status ? inArray(tickets.status, typeof status === "string" ? [status] : [...status]) : undefined,
          project ? eq(tickets.project, bare(project)) : undefined,
        ),
      )
      .orderBy(desc(tickets.priority), asc(tickets.created_at), asc(tickets.id))
      .all()
    // Asked once for them all: one query a ticket is most of what reading a board costs.
    const after = Map.groupBy(orm.select().from(ticketAfter).orderBy(asc(ticketAfter.after)).all(), (one) => one.ticket)
    return rows.map((row) => Object.assign(row, { after: (after.get(row.id) ?? []).map((one) => one.after) }))
  })
}

/** Every ticket in the same order, with its result: read apart, so that no text goes through the sort. */
export function listResults(board: Database): (ListedTicket & Pick<TicketRecord, "result">)[] {
  return board.read((orm) => {
    const { id, result } = tickets
    const written = new Map(
      orm
        .select({ id, result })
        .from(tickets)
        .where(ne(result, ""))
        .all()
        .map((row) => [row.id, row.result]),
    )
    return listTickets(board).map((ticket) => ({ ...ticket, result: written.get(ticket.id) ?? "" }))
  })
}

export function countTickets(board: Database): number {
  return board.read((orm) => orm.select({ made: count() }).from(tickets).get()?.made ?? 0)
}

/**
 * Change columns of a ticket; null when it does not exist. A change that sets nothing new
 * leaves `edited_at` as it was, and a change of status is written down in `ticket_moves`.
 */
export function updateTicket(board: Database, id: string, { after, ...values }: TicketValues): TicketRecord | null {
  check(values)
  const ticket = bare(id)
  return board.write((orm) => {
    const before = rowOf(orm, ticket)
    if (!before) return null
    const moved = Object.fromEntries(
      Object.entries(values).filter(([name, value]) => value !== undefined && before[name as keyof Row] !== value),
    ) as Partial<Row>
    const wanted = after && wantedOf(after)
    const reordered = wanted !== undefined && wanted.join() !== withAfter(orm, before).after.join()
    if (reordered) writeAfter(orm, ticket, wanted)
    if (moved.status !== undefined) {
      orm.insert(ticketMoves).values({ ticket, at: stamp(), old: before.status, new: moved.status }).run()
    }
    if (reordered || Object.keys(moved).length > 0) {
      orm
        .update(tickets)
        .set({ ...moved, edited_at: stamp() })
        .where(eq(tickets.id, ticket))
        .run()
    }
    return readTicket(orm, ticket)
  })
}

export function deleteTicket(board: Database, id: string): boolean {
  // Its results, its comments and what it comes after go with it, by their references.
  return board.write((orm) => Number(orm.delete(tickets).where(eq(tickets.id, bare(id))).run().changes) > 0)
}

/** Add a comment to a ticket; throws for a ticket that is not here. */
export function commentTicket(
  board: Database,
  id: string,
  text: string,
  { author = "", discussion = "" }: { author?: string; discussion?: string } = {},
): TicketComment {
  const ticket = bare(id)
  return board.write((orm) => {
    if (!rowOf(orm, ticket)) throw new TicketRefused(`no such ticket: ${ticket}`)
    const { session: _, ...made } = orm
      .insert(ticketComments)
      .values({ ticket, discussion, author, text, at: stamp() })
      .returning()
      .get()
    return made
  })
}

export function ticketDiscussion(board: Database, id: string): TicketComment[] {
  return board.read((orm) => {
    const { id: number, ticket, text, at, author, discussion } = ticketComments
    return orm
      .select({ id: number, ticket, text, at, author, discussion })
      .from(ticketComments)
      .where(eq(ticket, bare(id)))
      .orderBy(asc(number))
      .all()
  })
}

/**
 * Keep a new version of a ticket's result, and make it the ticket's. The earlier ones
 * stay; a text the same as the last is not kept twice — null then, and null for a ticket
 * that is not here.
 */
export function setResult(
  board: Database,
  id: string,
  given: string,
  { source = "session", author = "", note = "" }: { source?: string; author?: string; note?: string } = {},
): ResultVersion | null {
  const ticket = bare(id)
  const text = trim(given)
  return board.write((orm) => {
    const row = rowOf(orm, ticket)
    if (!row) return null
    const last = orm
      .select({ version: max(ticketResults.version) })
      .from(ticketResults)
      .where(eq(ticketResults.ticket, ticket))
      .get()?.version
    if (row.result === text && (last || !text)) return null
    const made: ResultVersion = { version: (last ?? 0) + 1, text, source, author, note, at: stamp() }
    orm
      .insert(ticketResults)
      .values({ ticket, ...made })
      .run()
    orm.update(tickets).set({ result: text, edited_at: made.at }).where(eq(tickets.id, ticket)).run()
    return made
  })
}

/** Every version of a ticket's result, the newest first. */
export function ticketResultVersions(board: Database, id: string): ResultVersion[] {
  return board.read((orm) => {
    const { version, text, source, author, note, at } = ticketResults
    return orm
      .select({ version, text, source, author, note, at })
      .from(ticketResults)
      .where(eq(ticketResults.ticket, bare(id)))
      .orderBy(desc(version))
      .all()
  })
}
