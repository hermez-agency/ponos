/**
 * `flock`, which Node does not have, taken through `flock(1)`.
 *
 * The lock belongs to the open file, not to the process that asked for it: `flock(1)` is
 * handed our descriptor, takes the lock on it and exits, and the lock is ours until the
 * descriptor is closed — by us, or by the kernel when we die. It is the lock Python's
 * `fcntl.flock` takes, so the two exclude each other on the same file.
 */

import { spawnSync } from "node:child_process"
import { closeSync, ftruncateSync, openSync, readFileSync, writeSync } from "node:fs"
import { join } from "node:path"

import { stamp } from "./clock.ts"
import { errorCode, openPrivate, privateDir } from "./disk.ts"

/** Somebody else already holds what was asked for: the scheduler's place, or an install. */
export class Busy extends Error {}

/** Lock an open file, waiting for it or not; whether it is ours. */
export function flock(descriptor: number, { wait }: { wait: boolean }): boolean {
  const asked = [...(wait ? [] : ["--nonblock"]), "--conflict-exit-code", "75", "--exclusive", "3"]
  const done = spawnSync("flock", asked, { stdio: ["ignore", "ignore", "pipe", descriptor] })
  if (done.status === 0) return true
  if (done.status === 75) return false
  throw new Error(`flock: ${done.error?.message ?? String(done.stderr).trim()}`)
}

/** Run `work` alone with that file, among all that lock it, whatever they are written in. */
export function locked<T>(path: string, work: () => T): T {
  const descriptor = openPrivate(path, "a")
  try {
    flock(descriptor, { wait: true })
    return work()
  } finally {
    closeSync(descriptor)
  }
}

/** A place held until it is given back. */
export interface Held {
  release: () => void
}

/**
 * Hold `name` under the state directory, or throw `Busy`.
 *
 * The file is never deleted: unlinked on release, it let one process lock a file no
 * longer on disk while the next created a fresh one and locked that. And it is opened
 * without being emptied: a process turned away used to erase the PID of the one that
 * turned it away.
 */
function hold(state: string, name: string, label: string): Held {
  const path = join(privateDir(state), name)
  const descriptor = openPrivate(path, "a+")
  if (!flock(descriptor, { wait: false })) {
    closeSync(descriptor)
    throw new Busy(`${label} (${path})`)
  }
  ftruncateSync(descriptor)
  writeSync(descriptor, `${process.pid} ${stamp()}\n`)
  let held = true
  return {
    release: () => {
      if (!held) return
      held = false
      try {
        ftruncateSync(descriptor)
      } finally {
        closeSync(descriptor)
      }
    },
  }
}

export const SCHEDULER = "scheduler.lock"

/**
 * Be the one process on this machine that starts tickets. What stops two schedulers from
 * claiming the same ticket — and what a holder that dies drops at once, the kernel being
 * the one that keeps it.
 */
export function scheduling(state: string): Held {
  return hold(state, SCHEDULER, "a scheduler is already running")
}

/** Hold the installation while a version is put in place, or throw `Busy`. */
export function installing(state: string): Held {
  return hold(state, "install.lock", "an update is already being installed")
}

/**
 * Who holds the scheduler's place, null when nobody does. Asked of the lock, not of the
 * file: a scheduler killed mid-way leaves the file on disk, holding nobody.
 */
export function scheduler(state: string): { pid: number; since: string } | null {
  const path = join(state, SCHEDULER)
  let descriptor: number
  try {
    descriptor = openSync(path, "r+")
  } catch (error) {
    if (errorCode(error)) return null
    throw error
  }
  try {
    if (flock(descriptor, { wait: false })) return null
    const [pid = "", since = ""] = readFileSync(path, "utf8").trim().split(/\s+/)
    return /^\d+$/.test(pid) ? { pid: Number(pid), since } : { pid: 0, since: "" }
  } finally {
    closeSync(descriptor)
  }
}
