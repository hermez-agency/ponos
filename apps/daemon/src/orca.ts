/**
 * Orca, GNOME's screen reader, given back as it was found after a session that drives the
 * desktop — `orca.py`.
 *
 * Cua Driver reads applications through the accessibility bus, and a screen reader is what
 * GNOME turns on when something asks for it: a first test left it speaking at every login.
 *
 * **A lease, not a toggle.** The first session given the desktop notes what Orca was, the last
 * to end puts it back. Kept in `orca.json` under a lock rather than in memory: a daemon that
 * dies leaves its leases there, and `settleOrca` lets go of those whose process is gone, after
 * the time the next daemon needs to take the session back. The file is the Python's.
 *
 * **The user's word wins**: switched by hand while a lease is held, nothing is restored. And
 * nothing here ever stops a ticket — no GNOME, no Orca, and all of it does nothing.
 */

import { closeSync, existsSync, readFileSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"

import { flock, openPrivate, privateDir, stateDir, writeAtomic } from "@ponos/db"

import { isTable } from "./guards/decision.ts"
import { log } from "./log.ts"
import { processState } from "./session/handle.ts"
import { NOT_FOUND, run, seconds, TIMED_OUT, which } from "./shell.ts"

const SCHEMA = ["org.gnome.desktop.a11y.applications", "screen-reader-enabled"]
const UNIT = "orca.service"
/** How long a lease whose process is gone is waited on, in seconds. */
const GRACE = 120

export type OrcaState = "on" | "off" | "unavailable"

const asked = (...command: string[]) => run(command, { timeout: 15 })

/** The setting as GNOME says it, now. */
export async function orcaState(): Promise<OrcaState> {
  if (!which("gsettings") || !which("orca")) return "unavailable"
  const { ok, out } = await asked("gsettings", "get", ...SCHEMA)
  if (!ok) return "unavailable"
  return out === "true" ? "on" : out === "false" ? "off" : "unavailable"
}

async function unit(...words: string[]): Promise<string> {
  if (!which("systemctl")) return ""
  const { code, out } = await asked("systemctl", "--user", ...words, UNIT)
  return code === NOT_FOUND || code === TIMED_OUT ? "" : out
}

/** The setting, the unit, and whether it comes back at the next login. */
export async function orcaDetails(): Promise<{ state: OrcaState; service?: string; startup?: string }> {
  const state = await orcaState()
  if (state === "unavailable") return { state }
  return { state, service: (await unit("is-active")) || "unknown", startup: (await unit("is-enabled")) || "unknown" }
}

/**
 * Turn it on or off, then check it: "" when it is as asked. Off is the setting, the unit
 * stopped, and taken out of the session's start-up: still wanted there, it would be back at the
 * next login.
 */
export async function switchOrca(on: boolean): Promise<string> {
  if ((await orcaState()) === "unavailable") return "Orca is not available on this machine"
  const done = await asked("gsettings", "set", ...SCHEMA, String(on))
  if (!done.ok) return done.err || "gsettings failed"
  if (!on) {
    await unit("stop")
    if ((await unit("is-enabled")) === "enabled") await unit("disable")
    for (let looked = 0; looked < 10 && (await unit("is-active")) === "active"; looked += 1) await seconds(0.3)
    if ((await unit("is-active")) === "active") return `${UNIT} is still running`
    if ((await unit("is-enabled")) === "enabled") return `${UNIT} is still wanted by the graphical session`
  }
  return (await orcaState()) === (on ? "on" : "off") ? "" : "the setting did not change"
}

// -- the leases -----------------------------------------------------------------------------

interface Lease {
  /** The daemon that took it. */
  pid: number
  /** In seconds since the epoch. */
  at: number
  /** The session's own process, which outlives the daemon. */
  session: number | null
}

interface Leases {
  before?: boolean
  chosen?: boolean
  leases: Record<string, Lease>
}

const file = (): string => join(stateDir(), "orca.json")

function read(path: string): Leases {
  try {
    const held: unknown = JSON.parse(readFileSync(path, "utf8"))
    if (isTable(held)) return { ...held, leases: isTable(held["leases"]) ? (held["leases"] as Leases["leases"]) : {} }
  } catch {
    // None yet.
  }
  return { leases: {} }
}

/** One at a time in this process: waiting for a lock of its own would stop it for good. */
let last: Promise<unknown> = Promise.resolve()

/** What the leases are, under the lock every process takes; what `work` leaves in it is written back. */
function alone(work: (held: Leases) => Promise<void> | void): Promise<void> {
  const turn = last.then(async () => {
    const path = file()
    privateDir(dirname(path))
    const descriptor = openPrivate(path.replace(/json$/, "lock"), "a")
    try {
      while (!flock(descriptor, { wait: false })) await seconds(0.1)
      const held = read(path)
      await work(held)
      if (Object.keys(held.leases).length > 0) writeAtomic(path, JSON.stringify(held, null, 2))
      else rmSync(path, { force: true })
    } finally {
      closeSync(descriptor)
    }
  })
  last = turn.catch(() => {})
  return turn
}

const isEmpty = ({ leases }: Leases): boolean => Object.keys(leases).length === 0

/** Back as the first lease found it, unless it was on, or somebody chose. */
async function restore({ before, chosen }: Leases): Promise<void> {
  if (before !== false || chosen || (await orcaState()) !== "on") return
  const failed = await switchOrca(false)
  if (failed) log.warning(`Orca was not given back as it was: ${failed}`)
}

const isAlive = (pid: number | null): boolean => pid !== null && pid > 0 && !["", "Z"].includes(processState(pid))

/** Let go of the leases nobody holds any more; the upkeep's. */
export async function settleOrca(now = Date.now() / 1000): Promise<void> {
  if (!existsSync(file())) return
  await alone(async (held) => {
    if (isEmpty(held)) return
    for (const [key, { at, pid, session }] of Object.entries(held.leases)) {
      if (!isAlive(pid) && !isAlive(session) && now - at > GRACE) delete held.leases[key]
    }
    if (isEmpty(held)) await restore(held)
  })
}

/** The user's own switch, which wins over a restoration. */
export async function chooseOrca(on: boolean): Promise<string> {
  const failed = await switchOrca(on)
  if (!failed && existsSync(file())) {
    await alone((held) => {
      if (!isEmpty(held)) held.chosen = true
    })
  }
  return failed
}

/** Whether a session that drives the desktop is running, or died and has not been settled. */
export const isDesktopLeased = (): boolean => !isEmpty(read(file()))

/** Whether the rules a session is held against give it the desktop. */
function isDriving(rules: string): boolean {
  try {
    const held: unknown = JSON.parse(readFileSync(rules, "utf8"))
    return isTable(held) && held["computer"] === true
  } catch {
    return false
  }
}

export interface DesktopLease {
  /** The session's own process, for whoever comes after this daemon. */
  follow: (pid: number) => Promise<void>
  release: () => Promise<void>
}

const NONE: DesktopLease = { follow: () => Promise.resolve(), release: () => Promise.resolve() }

/** An accessibility setting never stops a ticket. */
async function spared(work: Promise<void>): Promise<boolean> {
  try {
    await work
    return true
  } catch (error) {
    log.warning(`Orca's lease: ${String(error)}`)
    return false
  }
}

/** Around a session whose rules are in that file: nothing at all when it was not given the desktop. */
export async function leaseDesktop(rules: string): Promise<DesktopLease> {
  if (!rules || !isDriving(rules)) return NONE
  const taken = await spared(
    alone(async (held) => {
      if (isEmpty(held)) Object.assign(held, { before: (await orcaState()) === "on", chosen: false })
      // Told already by a daemon before this one.
      const session = held.leases[rules]?.session ?? null
      held.leases[rules] = { pid: process.pid, at: Date.now() / 1000, session }
    }),
  )
  if (!taken) return NONE
  return {
    follow: async (pid) => {
      await spared(
        alone(({ leases }) => {
          const lease = leases[rules]
          if (lease) lease.session = pid
        }),
      )
    },
    release: async () => {
      await spared(
        alone(async (held) => {
          delete held.leases[rules]
          if (isEmpty(held)) await restore(held)
        }),
      )
    },
  }
}
