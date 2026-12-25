/** The session logs beside `ponos.db`, and what of both is dropped with age — `state.py`. */

import { closeSync, lstatSync, openSync, readdirSync, readSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"

import { lines } from "@ponos/core"
import { and, inArray, lt, notInArray, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { privateDir } from "./disk.ts"
import { mcpCalls, runs, steps, syncJournal, transitions } from "./schema.ts"

const DAY = 86_400_000
/** What is read at most of the end of `ponos.log`. */
const TAIL_BYTES = 256_000

/**
 * Where session transcripts go, readable by this account and nobody else: a transcript is
 * everything a session read and wrote, a secret included if one was in the way.
 */
export function logsDir(state: string): string {
  return privateDir(join(state, "logs"))
}

function two(value: number): string {
  return String(value).padStart(2, "0")
}

/** One log per session, named by the moment it starts and the ticket's short id. */
export function logFile(state: string, short: string, now = new Date()): string {
  const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`
  const hour = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  return join(logsDir(state), `${day}-${hour}-${short}.jsonl`)
}

/** The short id of the ticket a log belongs to, "" for one that is nobody's. */
export function ticketOfLog(name: string): string {
  return /^\d{8}-\d{6}-([0-9a-f]{8})(?=[-.]|$)/.exec(name)?.[1] ?? ""
}

export const journalPath = (state: string): string => join(logsDir(state), "ponos.log")

/** The last lines of `ponos.log`: none when it was never written. */
export function journalTail(state: string, count = 500): string[] {
  let file: number
  try {
    file = openSync(journalPath(state), "r")
  } catch {
    return []
  }
  try {
    const { size } = statSync(journalPath(state))
    const from = Math.max(0, size - TAIL_BYTES)
    const read = Buffer.alloc(size - from)
    readSync(file, read, 0, read.length, from)
    // The first line was cut in the middle.
    return lines(read.toString("utf8")).slice(from > 0 ? 1 : 0).slice(-count)
  } finally {
    closeSync(file)
  }
}

/** Drop session logs older than `days`; how many went. Zero keeps everything. */
export function pruneLogs(state: string, days: number): number {
  if (days <= 0) return 0
  const cutoff = Date.now() - days * DAY
  const folder = logsDir(state)
  let removed = 0
  for (const name of readdirSync(folder)) {
    const path = join(folder, name)
    try {
      const found = lstatSync(path)
      if (!found.isFile() || found.mtimeMs >= cutoff) continue
      rmSync(path)
      removed += 1
    } catch {
      continue // gone meanwhile, or not ours to remove
    }
  }
  return removed
}

/**
 * Drop what the database keeps row by row past `days`; how many rows went. The steps of a
 * run copy its log, so they go when the log would, and the run itself stays: its outcome,
 * its cost and its cause are what the statistics count. A transition still to run is work,
 * and is kept whatever its age.
 */
export function pruneRecords(board: Database, days: number): number {
  if (days <= 0) return 0
  const cutoff = stamp(new Date(Date.now() - days * DAY))
  const removed = board.write((orm) => {
    const old = orm
      .select({ id: runs.id })
      .from(runs)
      .where(lt(sql`COALESCE(${runs.ended_at}, ${runs.started_at})`, cutoff))
    const over = and(
      notInArray(transitions.state, ["pending", "running"]),
      lt(sql`COALESCE(NULLIF(${transitions.ended_at}, ''), ${transitions.seen_at})`, cutoff),
    )
    return [
      orm.delete(steps).where(inArray(steps.run, old)).run(),
      orm.delete(syncJournal).where(lt(syncJournal.at, cutoff)).run(),
      orm.delete(mcpCalls).where(lt(mcpCalls.at, cutoff)).run(),
      orm.delete(transitions).where(over).run(),
    ].reduce((total, done) => total + Number(done.changes), 0)
  })
  board.compact()
  return removed
}
