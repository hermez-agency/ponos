/**
 * The id a person says out loud: `PON-142` — `public_ids.py`.
 *
 * **Numbered per project, by prefix.** The counter is the *prefix's*, not the project's:
 * a ticket that moves to another project keeps its id, and a prefix that changes hands
 * goes on from where it stopped, so no number is ever given twice.
 *
 * **Stored, never computed.** The number is written with the ticket, in the transaction
 * that takes it: the write lock is what makes two tickets created at once draw two.
 *
 * **A prefix is a project's setting.** Unless somebody chose one, it is drawn from the
 * project's name the first time a ticket needs it, and written down, so that renaming
 * the project does not move it.
 */

import { ascii, bare, Invalid, isProjectless, said, trim } from "@ponos/core"
import { and, eq, sql } from "drizzle-orm"

import type { Orm } from "./database.ts"
import { boardPages, ticketCounters, ticketPrefixes } from "./schema.ts"

/** What a ticket of « Sans projet » is numbered under: `T-12`. */
export const COMMON_PREFIX = "T"

const ALPHABET = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ")

/** The prefix is another project's. */
export class PrefixTaken extends Invalid {}

/** The prefix and the number of `pon-142`, or null for anything else. */
export function parsePublicId(reference: string): { prefix: string; number: number } | null {
  const found = /^([A-Za-z][A-Za-z0-9]*)-([0-9]+)$/.exec(trim(reference))
  return found ? { prefix: (found[1] ?? "").toUpperCase(), number: Number(found[2]) } : null
}

/**
 * Two to four capital letters out of a project's name, not in `taken`: the initials of
 * several words (`Brand Assets` → `BA`), the first letters of one (`Ponos` → `PON`), and
 * at last letters walked through one after the other.
 */
export function derivePrefix(name: string, taken: ReadonlySet<string>): string {
  const parts = ascii(name).toUpperCase().match(/[A-Z]+/g) ?? []
  const letters = parts.join("")
  const initials = parts.map((word) => word.charAt(0)).join("").slice(0, 4)
  const candidates = [
    ...(initials.length >= 2 ? [initials] : []),
    ...[3, 4, 2].filter((size) => letters.length >= size).map((size) => letters.slice(0, size)),
  ]
  const stem = `${letters}XX`.slice(0, 2)
  const walked = ALPHABET.flatMap((one) => ALPHABET.map((two) => stem + one + two))
  const free = [...candidates, ...walked].find((candidate) => !taken.has(candidate))
  if (free === undefined) throw new Error("no prefix left")
  return free
}

/** The project's prefix — drawn from its name and written down if it has none yet. */
export function prefixOf(orm: Orm, project: string): string {
  if (isProjectless(project)) return COMMON_PREFIX
  const kept = orm.select().from(ticketPrefixes).where(eq(ticketPrefixes.project, project)).get()
  if (kept) return kept.prefix
  const page = orm
    .select({ title: boardPages.title })
    .from(boardPages)
    .where(and(eq(boardPages.collection, "projects"), eq(boardPages.id, project)))
    .get()
  const taken = orm.select({ prefix: ticketPrefixes.prefix }).from(ticketPrefixes).all()
  const prefix = derivePrefix(page?.title ?? "", new Set([COMMON_PREFIX, ...taken.map((row) => row.prefix)]))
  orm.insert(ticketPrefixes).values({ project, prefix }).run()
  return prefix
}

/** The next public id of a project — inside the caller's transaction. */
export function takePublicId(orm: Orm, project: string): { prefix: string; number: number } {
  const prefix = prefixOf(orm, project)
  const { number } = orm
    .insert(ticketCounters)
    .values({ prefix, last: 1 })
    .onConflictDoUpdate({ target: ticketCounters.prefix, set: { last: sql`${ticketCounters.last} + 1` } })
    .returning({ number: ticketCounters.last })
    .get()
  return { prefix, number }
}

/**
 * Give a project the prefix it is to number its next tickets under; the tickets already
 * numbered keep their ids. Throws for what is not a prefix, `PrefixTaken` for another's.
 */
export function choosePrefix(orm: Orm, project: string, prefix: string): string {
  const wanted = trim(said(prefix)).toUpperCase()
  if (isProjectless(project)) {
    throw new Invalid(`the tickets without a project are always numbered ${COMMON_PREFIX}-…`)
  }
  if (!/^[A-Z][A-Z0-9]{1,5}$/.test(wanted)) {
    throw new Invalid(`'${prefix}' is not a prefix: two to six capitals or digits, a letter first`)
  }
  const owner = orm.select().from(ticketPrefixes).where(eq(ticketPrefixes.prefix, wanted)).get()
  if (owner && owner.project !== bare(project)) throw new PrefixTaken(`${wanted} is already another project's prefix`)
  orm
    .insert(ticketPrefixes)
    .values({ project: bare(project), prefix: wanted })
    .onConflictDoUpdate({ target: ticketPrefixes.project, set: { prefix: wanted } })
    .run()
  return wanted
}
