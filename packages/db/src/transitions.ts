/**
 * What a ticket's « On » prompt was run for — the console's half of `transitions.py`. The
 * daemon watches the statuses and runs the prompts.
 */

import { bare } from "@ponos/core"
import { desc, eq } from "drizzle-orm"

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
