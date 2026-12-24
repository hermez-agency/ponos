/** What several parts ask of a folder: how much it holds, and that it goes. */

import { lstatSync, readdirSync, rmdirSync, rmSync } from "node:fs"
import { join } from "node:path"

/** The names in a folder, sorted; none when it cannot be read. */
export function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder).toSorted()
  } catch {
    return []
  }
}

/** Whether it is a folder of its own, not a link to one. */
export function isFolder(path: string): boolean {
  try {
    return lstatSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Delete what this user may delete, and go on past what they may not. */
export function removeWhatWeCan(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    if (!isFolder(path)) return
    for (const name of namesIn(path)) removeWhatWeCan(join(path, name))
    try {
      rmdirSync(path)
    } catch {
      // Something in it stays: whoever asked looks.
    }
  }
}
