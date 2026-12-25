/** What a database that cannot be read or written throws, and how it is told from the rest. */

import { DrizzleQueryError } from "drizzle-orm/errors"

import { errorCode } from "./disk.ts"

/** SQLite's own numbers, the low byte of an extended code. */
const SQLITE_BUSY = 5
const SQLITE_CONSTRAINT = 19

/** The database cannot be opened, or cannot be brought up to date. */
export class DatabaseError extends Error {}

/** A row somebody named that is not there — the Python's `LookupError`. */
export class NotFound extends Error {}

/** What SQLite answered an error with, 0 for an error that is not its own. */
function sqliteCode(error: unknown): number {
  const cause = error instanceof DrizzleQueryError ? error.cause : error
  // Closed under whoever still had a word to write: the daemon is on its way out.
  if (errorCode(cause) === "ERR_INVALID_STATE") return -1
  if (errorCode(cause) !== "ERR_SQLITE_ERROR") return 0
  return cause instanceof Error && "errcode" in cause ? Number(cause.errcode) & 0xff : -1
}

/** Whether another process held the file. */
export function isBusy(error: unknown): boolean {
  return sqliteCode(error) === SQLITE_BUSY
}

/** Whether a read or a write of the database is what failed — `db.ERRORS`. */
export function isDatabaseFailure(error: unknown): boolean {
  return error instanceof DatabaseError || error instanceof DrizzleQueryError || sqliteCode(error) !== 0
}

/** Whether a row was refused for one already there. */
export function isTaken(error: unknown): boolean {
  return sqliteCode(error) === SQLITE_CONSTRAINT
}

/**
 * What `work` answers, or `otherwise` when the database could not be read or written. A
 * note the runner keeps for itself is never a reason to fail a run.
 */
export function quietly<T>(otherwise: T, work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (!isDatabaseFailure(error)) throw error
    return otherwise
  }
}
