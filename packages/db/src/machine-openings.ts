/** The journal of the machine's doors: who opened which, when and from where — `machine.record`. */

import { desc } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { machineOpenings } from "./schema.ts"

export interface Opening {
  at: string
  who: string
  door: string
  address: string
  profile: string
}

/** Write one opening down. Throws when it could not be: whoever opens says so in the log. */
export function recordOpening(board: Database, opening: Omit<Opening, "at">): void {
  board.write((orm) => orm.insert(machineOpenings).values({ at: stamp(), ...opening }).run())
}

/** The latest openings, newest first. */
export function openings(board: Database, limit = 20): Opening[] {
  return quietly([], () =>
    board.read((orm) => {
      const rows = orm.select().from(machineOpenings).orderBy(desc(machineOpenings.id)).limit(limit).all()
      return rows.map(({ id: _id, ...opening }) => opening)
    }),
  )
}
