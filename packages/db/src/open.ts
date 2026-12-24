import { existsSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"

import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-sqlite"

/** `BUSY_TIMEOUT_MS` of `db.py`: how long a writer waits for the other process. */
const BUSY_TIMEOUT_MS = 5000

/**
 * The board, read and never written: what the rewrite may do to a `ponos.db`
 * before it has the Python's migrations (PON-870).
 */
export function openReadOnly(location: string) {
  if (!existsSync(location)) throw new Error(`no database at ${location}`)
  const client = new DatabaseSync(location, { readOnly: true, timeout: BUSY_TIMEOUT_MS })
  const db = drizzle({ client })
  return {
    db,
    /** How many of `db.py`'s migrations the file went through. */
    version: () => db.get<{ user_version: number }>(sql`PRAGMA user_version`)?.user_version ?? 0,
    close: () => client.close(),
  }
}
