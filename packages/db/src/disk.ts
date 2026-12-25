/**
 * Writing what the runner keeps, so that neither a crash nor the umask shows — `disk.py`.
 *
 * **Half a file.** A write that truncates first leaves, when it is killed, a file that
 * reads as empty — and empty is an answer: no claims means every ticket in flight comes
 * back as work to redo. So the new content is written beside the file and renamed over
 * it, and a reader sees the old one or the new one.
 *
 * **A secret readable for a moment.** Tightened after the write, a file is for a moment
 * whatever the umask allows. Created `0600`, it never is. A folder likewise: what the
 * console keeps was once protected by nothing but the `0700` of `~/.local/state`, which
 * no longer holds when `XDG_STATE_HOME` points elsewhere.
 */

import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  fchmodSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"
import { threadId } from "node:worker_threads"

export const PRIVATE = 0o600
const PRIVATE_DIR = 0o700

/** The code of a refusal of the system, "" for any other error. */
export function errorCode(error: unknown): string {
  return error instanceof Error && "code" in error ? String(error.code) : ""
}

/**
 * A descriptor on a file nobody else could read at any point. One that already existed
 * is tightened too: `open` gives its mode to a file it creates and to no other.
 */
export function openPrivate(path: string, flags: string | number, mode = PRIVATE): number {
  const descriptor = openSync(path, flags, mode)
  try {
    fchmodSync(descriptor, mode)
  } catch {
    // Not ours to change: a file somebody else owns stays theirs.
  }
  return descriptor
}

/**
 * The folder, made if it was not there, and only this account's to enter. The parents it
 * makes on the way are private too; one that was there is not touched — it may be a home.
 */
export function privateDir(path: string): string {
  const missing: string[] = []
  for (let folder = path; !existsSync(folder); folder = dirname(folder)) missing.unshift(folder)
  for (const folder of missing) {
    try {
      mkdirSync(folder, { mode: PRIVATE_DIR })
    } catch (error) {
      if (errorCode(error) !== "EEXIST") throw error // another process made it meanwhile
    }
  }
  tighten(path)
  return path
}

/**
 * Take from group and others whatever they may do with `path`; say if it changed. A link
 * is left alone: `chmod` would follow it to whatever it points at.
 */
export function tighten(path: string): boolean {
  try {
    const found = lstatSync(path)
    if (found.isSymbolicLink() || !(found.mode & 0o077)) return false
    chmodSync(path, found.mode & 0o700)
    return true
  } catch {
    return false // not ours to change, or gone meanwhile
  }
}

/**
 * What under `root` group or others may read or enter, `root` included. `skip` names
 * folders at its top that are not walked: closed, a folder closes what it holds.
 */
export function openToOthers(root: string, skip: readonly string[] = []): string[] {
  const found: string[] = []
  const look = (folder: string, walked: (name: string) => boolean) => {
    let entries
    try {
      entries = readdirSync(folder, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(folder, entry.name)
      if (!entry.isSymbolicLink() && isOpen(path)) found.push(path)
    }
    for (const entry of entries) {
      if (entry.isDirectory() && walked(entry.name)) look(join(folder, entry.name), () => true)
    }
  }
  look(root, (name) => !skip.includes(name))
  return isOpen(root) ? [root, ...found] : found
}

function isOpen(path: string): boolean {
  try {
    return (statSync(path).mode & 0o077) !== 0
  } catch {
    return false
  }
}

/** Write in place, into a file nobody else could read at any point. */
export function writePrivate(path: string, data: string | Uint8Array, mode = PRIVATE): void {
  const descriptor = openPrivate(path, "w", mode)
  try {
    writeFileSync(descriptor, data)
  } finally {
    closeSync(descriptor)
  }
}

/** Write at most `length` bytes of the source, into a file nobody else could read at any point; how many there were. */
export async function copyPrivate(
  path: string,
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  length: number,
): Promise<number> {
  const descriptor = openPrivate(path, "w")
  let size = 0
  try {
    for await (const chunk of source) {
      const part = chunk.subarray(0, length - size)
      writeFileSync(descriptor, part)
      size += part.length
      if (size >= length) break
    }
  } finally {
    closeSync(descriptor)
  }
  return size
}

/** Beside `path`, a name no other process nor thread writes under. */
export function besideIt(path: string, why: string): string {
  return join(dirname(path), `.${basename(path)}.${process.pid}.${threadId}.${why}`)
}

/** Replace `path` in one step: the old file, or the new one. No copy is left behind. */
export function writeAtomic(path: string, data: string | Uint8Array, mode = PRIVATE): void {
  const scratch = besideIt(path, "tmp")
  try {
    const descriptor = openSync(scratch, constants.O_CREAT | constants.O_WRONLY | constants.O_TRUNC, mode)
    try {
      writeFileSync(descriptor, data)
      fsyncSync(descriptor)
    } finally {
      closeSync(descriptor)
    }
    renameSync(scratch, path)
  } finally {
    rmSync(scratch, { force: true })
  }
}
