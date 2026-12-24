/**
 * What the board's writes left behind: the lines of `sync_journal` — `board_journal.py`.
 *
 * The console and the runner write a ticket and can be refused, see a card drift from what
 * they held, or fail to send a change: each is one line, which the board reads back to say
 * which cards hold a refusal nobody has answered yet.
 */

import { and, asc, desc, eq, inArray, max } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import type { Page } from "./page.ts"
import { syncJournal } from "./schema.ts"

export type JournalLine = Omit<typeof syncJournal.$inferSelect, "id">
export type JournalKind = "seen" | "drift" | "console→board" | "write-failed" | "conflict"

function said(row: typeof syncJournal.$inferSelect): JournalLine {
  const { id: _, ...line } = row
  return line
}

/** Append what happened; throws when the database refuses, for the caller to say so. */
export function writeBoardJournal(
  board: Database,
  entries: readonly (Partial<JournalLine> & { what: JournalKind; collection: string; page: string })[],
): void {
  if (entries.length === 0) return
  const now = stamp()
  const rows = entries.map((entry) => ({ ...entry, at: entry.at || now }))
  board.write((orm) => orm.insert(syncJournal).values(rows).run())
}

/** The last entries, oldest first. */
export function boardJournal(board: Database, limit = 50): JournalLine[] {
  const rows = quietly([], () =>
    board.read((orm) => orm.select().from(syncJournal).orderBy(desc(syncJournal.id)).limit(limit).all()),
  )
  return rows.toReversed().map(said)
}

/**
 * The last conflict on each page of a collection, oldest first. Asked of the whole journal:
 * a refusal nobody has answered yet must not slide out of a window.
 */
export function boardConflicts(board: Database, collection: string): JournalLine[] {
  const rows = quietly([], () =>
    board.read((orm) => {
      const last = orm
        .select({ id: max(syncJournal.id) })
        .from(syncJournal)
        .where(and(eq(syncJournal.what, "conflict"), eq(syncJournal.collection, collection)))
        .groupBy(syncJournal.page)
      return orm.select().from(syncJournal).where(inArray(syncJournal.id, last)).orderBy(asc(syncJournal.id)).all()
    }),
  )
  return rows.map(said)
}

/**
 * What a page's properties say, to tell two versions of it apart when the timestamp
 * cannot: it is to the second, and one is long enough for a status to change twice.
 */
export function fingerprint({ properties }: Pick<Page, "properties">): string {
  return JSON.stringify(Object.entries(properties).toSorted(([one], [other]) => (one < other ? -1 : 1)))
}
