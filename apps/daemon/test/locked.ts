/**
 * A file several processes read then write back, one at a time: without it, two sessions that
 * open their pull request together are both given the same number, and one of them is lost.
 */

import { readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"

/** Whoever holds it was killed: nobody else will let it go. */
function isAbandoned(lock: string): boolean {
  try {
    process.kill(Number(readlinkSync(lock)), 0)
    return false
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ESRCH"
  }
}

/** What the file holds, changed by `work` and written back; what `work` answered. */
export function changing<T, R>(file: string, work: (held: T) => R): R {
  const lock = `${file}.lock`
  for (;;) {
    try {
      // The pid in the link itself: a lock is never there without its holder's name.
      symlinkSync(String(process.pid), lock)
      break
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
      if (isAbandoned(lock)) rmSync(lock, { force: true })
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5)
    }
  }
  try {
    const held: T = JSON.parse(readFileSync(file, "utf8"))
    const answer = work(held)
    // In one step: a case reads it without the lock, and never half of it.
    writeFileSync(`${file}.part`, JSON.stringify(held))
    renameSync(`${file}.part`, file)
    return answer
  } finally {
    rmSync(lock, { force: true })
  }
}
