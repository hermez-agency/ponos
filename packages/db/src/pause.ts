/**
 * Ponos told to stop working, as a whole — the reading half of `pause.py`.
 *
 * A file of the state directory, so that it outlives the daemon: restarted by hand, by an
 * update or by a reboot, it reads the pause again and stays paused.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { parseTimestamp, said } from "@ponos/core"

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

function written(state: string): Record<string, unknown> | null {
  try {
    return record(readFileSync(join(state, "pause.json"), "utf8"))
  } catch {
    return null
  }
}

/** The pause in force: null when there is none, or when its end has passed. */
export function currentPause(state: string, now = new Date()): Pause | null {
  const held = written(state)
  if (!held?.["since"]) return null
  const until = said(held["until"])
  const end = until ? parseTimestamp(until) : null
  if (end && end <= now) return null
  const stopped = Array.isArray(held["stopped"]) ? held["stopped"].map(said).filter(Boolean) : []
  return { since: said(held["since"]), by: said(held["by"]), until, mode: held["mode"] === "now" ? "now" : "drain", stopped }
}
