/**
 * The session logs' ceiling: `logs/` never holds more than `log_max_mb` — `rotation.py`.
 *
 * An age is not a size: a busy week fills a disk well inside the retention. Past the
 * ceiling the oldest go first. What is in use never does, however far over the folder is —
 * the logs of the tickets the caller protects, and the journal the service is writing —:
 * that is said, and left to a person.
 */

import { lstat, unlink } from "node:fs/promises"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { logsDir, privateDir, stateDir, writePrivate } from "@ponos/db"

import { namesIn } from "./files.ts"
import { weigh } from "./folders.ts"
import { log } from "./log.ts"

/** Down to this share of the ceiling: stopped right under it, a rotation runs again at the next session. */
const LOW_WATER = 0.9
const SERVICE = "ponos.log"

/** What a rotation found and did; kept in `logs-rotation.json`, under these names. */
export interface Rotation {
  /** In seconds since the epoch. */
  at: number
  removed: number
  /** Bytes, like `size` and `cap`. */
  freed: number
  size: number
  cap: number
  /** Still over the ceiling, and all that is left is protected. */
  blocked: boolean
}

/** The short id of the ticket a log belongs to, "" for one that is nobody's. */
export function ticketOfLog(name: string): string {
  return /^\d{8}-\d{6}-([0-9a-f]{8})(?=[-.]|$)/.exec(name)?.[1] ?? ""
}

/** Bytes under the logs folder. */
export function logsSize(): Promise<number> {
  return weigh(logsDir(stateDir()))
}

/** Remove the oldest logs once the folder is over `cap` bytes, but those of the `protectedTickets`' short ids. */
export async function rotate(cap: number, protectedTickets: ReadonlySet<string>): Promise<Rotation> {
  const folder = logsDir(stateDir())
  const found: Rotation = { at: Date.now() / 1000, removed: 0, freed: 0, size: await logsSize(), cap, blocked: false }
  if (found.size <= cap) return found
  const files: { path: string; size: number; written: number }[] = []
  for (const name of namesIn(folder)) {
    if (name === SERVICE || protectedTickets.has(ticketOfLog(name))) continue
    const path = join(folder, name)
    const what = await lstat(path).catch(() => null)
    if (what?.isFile()) files.push({ path, size: what.size, written: what.mtimeMs })
  }
  for (const { path, size } of files.toSorted((one, other) => one.written - other.written)) {
    if (found.size <= Math.trunc(cap * LOW_WATER)) break
    try {
      await unlink(path)
    } catch {
      continue
    }
    found.removed += 1
    found.freed += size
    found.size -= size
  }
  found.blocked = found.size > cap
  return found
}

function stampPath(): string {
  return join(stateDir(), "logs-rotation.json")
}

/** Write down what a rotation found, for `doctor`, which does not read the board to say it. */
export function keepRotation(found: Rotation): void {
  try {
    privateDir(stateDir())
    writePrivate(stampPath(), JSON.stringify(found))
  } catch (error) {
    log.warning(`the rotation's result could not be written: ${String(error)}`)
  }
}

/** The last rotation that ran, null when none has. */
export function lastRotation(): Rotation | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(stampPath(), "utf8"))
    return isRotation(raw) ? raw : null
  } catch {
    return null
  }
}

function isRotation(raw: unknown): raw is Rotation {
  if (typeof raw !== "object" || raw === null) return false
  const given = new Map(Object.entries(raw))
  const counts = ["at", "removed", "freed", "size", "cap"]
  return counts.every((name) => typeof given.get(name) === "number") && typeof given.get("blocked") === "boolean"
}
