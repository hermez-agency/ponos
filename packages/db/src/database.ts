/**
 * `ponos.db`, opened the way the Python opens it — `db.py`.
 *
 * **One connection per process, and WAL.** The daemon and the console are two processes
 * writing one file — and until the switch, either may be the Python's. Write-ahead
 * logging lets one write while the other reads, and `busy_timeout` makes a second writer
 * wait its turn instead of failing on “database is locked”.
 *
 * **A transaction that writes says so from its first statement** (`BEGIN IMMEDIATE`): one
 * that reads and then writes cannot be refused half-way by the other process.
 *
 * Everything here is synchronous, like `node:sqlite`: a transaction holds no `await`,
 * and nothing of this process can slip a statement into another's.
 */

import { closeSync, constants, existsSync, mkdirSync, openSync, statSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite"

import { PRIVATE } from "./disk.ts"
import { DatabaseError, isBusy } from "./errors.ts"
import { migrate, MIGRATIONS, type Migration, version } from "./migrations.ts"
import { refuseInstalled } from "./state.ts"

/** `BUSY_TIMEOUT_MS` of `db.py`: how long a writer waits for the other process. */
const BUSY_TIMEOUT_MS = 5000

/** The share of the file left free past which `compact` rewrites it. */
const VACUUM_SHARE = 0.25

export type Orm = NodeSQLiteDatabase

/** Wait without giving the turn away: for what is retried before anything is served. */
function pause(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds)
}

function size(path: string): number {
  return statSync(path, { throwIfNoEntry: false })?.size ?? 0
}

export class Database {
  readonly location: string
  readonly client: DatabaseSync
  readonly #orm: Orm

  constructor(location: string, client: DatabaseSync) {
    this.location = location
    this.client = client
    this.#orm = drizzle({ client })
  }

  /** Several reads of one same moment. Waits for nobody. */
  read<T>(work: (orm: Orm) => T): T {
    return this.#within("BEGIN", work)
  }

  /** One transaction that writes: kept if `work` returns, undone if it throws. */
  write<T>(work: (orm: Orm) => T): T {
    return this.#within("BEGIN IMMEDIATE", work)
  }

  /** Inside a transaction already begun, `work` is part of it: it is kept or undone with the rest. */
  #within<T>(begin: string, work: (orm: Orm) => T): T {
    if (this.client.isTransaction) return work(this.#orm)
    this.client.exec(begin)
    try {
      const done = work(this.#orm)
      if (done instanceof Promise) throw new TypeError("a transaction holds no await")
      this.client.exec("COMMIT")
      return done
    } catch (error) {
      if (this.client.isTransaction) this.client.exec("ROLLBACK")
      throw error
    }
  }

  /** How many migrations the file went through. */
  version(): number {
    return version(this.client)
  }

  /** Bytes the database takes on disk: the file, and its `-wal` beside it. */
  sizes(): [number, number] {
    return [size(this.location), size(`${this.location}-wal`)]
  }

  /**
   * Give the disk back what deleted rows left free, and empty the `-wal`; the bytes given
   * back. The file never shrinks by itself, and VACUUM rewrites it whole: hence the wait
   * until a quarter of it is free.
   */
  compact(): number {
    const total = () => this.sizes().reduce((sum, one) => sum + one)
    const pragma = (name: string) => Number(Object.values(this.client.prepare(`PRAGMA ${name}`).get() ?? {})[0])
    const before = total()
    const pages = pragma("page_count")
    if (pages && pragma("freelist_count") / pages >= VACUUM_SHARE) this.client.exec("VACUUM")
    this.client.exec("PRAGMA wal_checkpoint(TRUNCATE)")
    return Math.max(0, before - total())
  }

  close(): void {
    if (this.client.isOpen) this.client.close()
  }
}

/**
 * Leaving the rollback journal takes the file to itself, and SQLite answers “locked” at
 * once rather than through the busy handler when a second process reads it in the old
 * mode — which is what the daemon and the console do, starting together on a new file.
 */
function switchToWal(client: DatabaseSync): void {
  const deadline = Date.now() + BUSY_TIMEOUT_MS
  for (;;) {
    try {
      client.exec("PRAGMA journal_mode = WAL")
      return
    } catch (error) {
      if (!isBusy(error) || Date.now() > deadline) throw error
      pause(10)
    }
  }
}

/**
 * The board at `location`, made or brought up to date. The file is created private before
 * SQLite opens it: SQLite gives `-wal` and `-shm` the database's own mode.
 */
export function openDatabase(location: string, migrations: readonly Migration[] = MIGRATIONS): Database {
  refuseInstalled(location)
  let client: DatabaseSync | undefined
  try {
    mkdirSync(dirname(location), { recursive: true })
    closeSync(openSync(location, constants.O_CREAT | constants.O_RDWR, PRIVATE))
    client = new DatabaseSync(location, { timeout: BUSY_TIMEOUT_MS })
    switchToWal(client)
    client.exec("PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON")
    migrate(client, migrations)
    return new Database(location, client)
  } catch (error) {
    client?.close()
    if (error instanceof DatabaseError) throw error
    throw new DatabaseError(`cannot open ${location}: ${error instanceof Error ? error.message : error}`, {
      cause: error,
    })
  }
}

/** The board, read and never written nor migrated: any file, the installation's included. */
export function openReadOnly(location: string): Database {
  if (!existsSync(location)) throw new DatabaseError(`no database at ${location}`)
  return new Database(location, new DatabaseSync(location, { readOnly: true, timeout: BUSY_TIMEOUT_MS }))
}
