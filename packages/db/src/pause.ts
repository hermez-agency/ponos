/**
 * Ponos told to stop working, as a whole — `pause.py`.
 *
 * A file of the state directory, so that it outlives the daemon: restarted by hand, by an
 * update or by a reboot, it reads the pause again and stays paused.
 */

import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { Invalid, localStamp, parseTimestamp, said, writtenLater } from "@ponos/core"

import { privateDir, writeAtomic } from "./disk.ts"
import { record } from "./json.ts"

/** `drain` lets the sessions in flight finish; `now` pauses each of them too. */
export const PAUSE_MODES = ["drain", "now"] as const
export type PauseMode = (typeof PAUSE_MODES)[number]

export interface Pause {
  since: string
  by: string
  /** "" for a resume by hand. */
  until: string
  mode: PauseMode
  /** The tickets it stopped in flight: those the resume puts back in Ready. */
  stopped: string[]
}

function pathOf(state: string): string {
  return join(state, "pause.json")
}

/** The pause written down, over or not; null when there is none, or none readable. */
function kept(state: string): Pause | null {
  let held: Record<string, unknown> | null
  try {
    held = record(readFileSync(pathOf(state), "utf8"))
  } catch {
    return null
  }
  if (!held?.["since"]) return null
  const stopped = Array.isArray(held["stopped"]) ? held["stopped"].map(said).filter(Boolean) : []
  const mode = held["mode"] === "now" ? "now" : "drain"
  return { since: said(held["since"]), by: said(held["by"]), until: said(held["until"]), mode, stopped }
}

/** The pause in force: null when there is none, or when its end has passed. */
export function currentPause(state: string, now = new Date()): Pause | null {
  const held = kept(state)
  const end = held?.until ? parseTimestamp(held.until) : null
  return end && end <= now ? null : held
}

/** The pause whose end has passed, still written down: the daemon's to end. */
export function expiredPause(state: string, now = new Date()): Pause | null {
  return currentPause(state, now) ? null : kept(state)
}

function keep(state: string, pause: Pause): Pause {
  writeAtomic(join(privateDir(state), "pause.json"), JSON.stringify(pause))
  return pause
}

/**
 * Pause Ponos, or change the pause in force. Pausing again an hour later is changing the
 * end, not starting another: its beginning and the tickets already stopped are kept.
 */
export function beginPause(state: string, given: { mode: string; until?: string; by?: string }, now = new Date()): Pause {
  const mode = PAUSE_MODES.find((known) => known === given.mode)
  if (!mode) throw new Invalid(`unknown mode “${given.mode}” — ${PAUSE_MODES.join(" or ")}`)
  const until = writtenLater(given.until ?? "", now)
  const held = currentPause(state, now) ?? { since: localStamp(now), by: "", stopped: [] }
  return keep(state, { since: held.since, by: given.by || held.by, until, mode, stopped: held.stopped })
}

/** Tickets the pause stopped in flight: put back in Ready by the resume. */
export function pauseStopped(state: string, tickets: readonly string[]): void {
  const held = kept(state)
  if (held && tickets.length > 0) keep(state, { ...held, stopped: [...new Set([...held.stopped, ...tickets])] })
}

/** Take the pause away; what it was, or null when there was none to take. */
export function endPause(state: string): Pause | null {
  const held = kept(state)
  rmSync(pathOf(state), { force: true })
  return held
}
