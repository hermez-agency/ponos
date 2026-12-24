/** The session a ticket's next one is cut from, asked for and not yet started — `forks.py`. */

import { bare } from "@ponos/core"
import { eq } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { jot } from "./flight.ts"
import { forks } from "./schema.ts"

export interface Fork {
  ticket: string
  run: number
  position: number
  session: string
  /** The message of that session the new one is cut after. */
  anchor: string
  message: string
}

/** One per ticket: asked twice, the second replaces the first. */
export function keepFork(board: Database, given: Fork): Fork {
  const { ticket, ...row } = { ...given, ticket: bare(given.ticket), at: stamp() }
  board.write((orm) =>
    orm
      .insert(forks)
      .values({ ticket, ...row })
      .onConflictDoUpdate({ target: forks.ticket, set: row })
      .run(),
  )
  return { ...given, ticket }
}

/** Null too when the database cannot be read: the ticket then runs from its start, and does not fail. */
export function pendingFork(board: Database, ticket: string): Fork | null {
  const which = eq(forks.ticket, bare(ticket))
  const row = quietly(undefined, () => board.read((orm) => orm.select().from(forks).where(which).get()))
  if (!row) return null
  const { at: _, ...fork } = row
  return fork
}

/** Taken by the run that starts the session, or no longer wanted. */
export function forgetFork(board: Database, ticket: string): void {
  jot(board, (orm) => orm.delete(forks).where(eq(forks.ticket, bare(ticket))).run())
}
