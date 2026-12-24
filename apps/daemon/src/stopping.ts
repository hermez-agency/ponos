/**
 * Asking the run that holds a ticket's session to let go of it — `stopping.py`.
 *
 * The console and the daemon are two processes, and a signal sent from outside would read as a
 * kill nobody on our side sent. So the request is a file, which the run reads while its session
 * is going; it answers with a second one once the session is gone, which is what the console
 * waits for before it touches the worktree.
 */

import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"

import { bare, trim } from "@ponos/core"
import { privateDir, stateDir, writeAtomic } from "@ponos/db"

import { seconds } from "./shell.ts"

/** Older than this, in seconds, a request is a leftover: the next session must not be born stopped. */
const STALE = 300
/** How often a run looks for one, in seconds. */
const LOOK = 0.5

type Mark = "ask" | "done" | "live"

function markPath(ticket: string, mark: Mark): string {
  return join(stateDir(), "stops", `${bare(ticket)}.${mark}`)
}

function write(ticket: string, mark: Mark, text: string): void {
  privateDir(join(stateDir(), "stops"))
  writeAtomic(markPath(ticket, mark), text)
}

/** Ask for the ticket's session to end, to `pause` it or to `abandon` it. */
export function requestStop(ticket: string, action: "pause" | "abandon"): void {
  write(ticket, "ask", action)
}

/** What was asked of this ticket, "" when nothing was or it is no longer fresh. */
export function stopRequested(ticket: string): string {
  const path = markPath(ticket, "ask")
  try {
    if (Date.now() - statSync(path).mtimeMs > STALE * 1000) return ""
    return trim(readFileSync(path, "utf8"))
  } catch {
    return ""
  }
}

/** The session is gone, and the ticket's worktree is nobody's but the console's. */
export function acknowledgeStop(ticket: string): void {
  write(ticket, "done", "")
}

/** Whether the run acknowledged the request within that many seconds. */
export async function stopAcknowledged(ticket: string, within: number): Promise<boolean> {
  const until = Date.now() + within * 1000
  for (;;) {
    if (existsSync(markPath(ticket, "done"))) return true
    if (Date.now() >= until) return false
    await seconds(LOOK / 5)
  }
}

/**
 * Whether a run is on this ticket's session right now. It leaves its pid beside the session; a
 * run killed with it leaves the file, hence the look at the pid.
 */
export function isHeld(ticket: string): boolean {
  try {
    const pid = Number(trim(readFileSync(markPath(ticket, "live"), "utf8")))
    return pid > 0 && process.kill(pid, 0)
  } catch {
    return false
  }
}

/** The tickets whose session a run is on right now. */
export function heldTickets(): Set<string> {
  try {
    const names = readdirSync(join(stateDir(), "stops")).filter((name) => name.endsWith(".live"))
    return new Set(names.map((name) => name.slice(0, -".live".length)).filter(isHeld))
  } catch {
    return new Set()
  }
}

/** Forget a request and its answer: the console's to do. */
export function clearStop(ticket: string): void {
  for (const mark of ["ask", "done"] as const) rmSync(markPath(ticket, mark), { force: true })
}

export interface StopWatch {
  /** Aborted as soon as the ticket is asked to stop: the `stop` of its session. */
  asked: AbortSignal
  /** The session is over. */
  end: () => void
}

/** Watch for a request while a session goes: one made before it began ends it as it starts. */
export function watchStop(ticket: string): StopWatch {
  const asked = new AbortController()
  try {
    write(ticket, "live", String(process.pid))
  } catch {
    // Only the console's wait depends on it, and it does without.
  }
  const look = () => {
    if (!stopRequested(ticket)) return
    clearInterval(looking)
    asked.abort()
  }
  const looking = setInterval(look, LOOK * 1000)
  look()
  return {
    asked: asked.signal,
    end: () => {
      clearInterval(looking)
      rmSync(markPath(ticket, "live"), { force: true })
    },
  }
}
