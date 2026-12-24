/**
 * What is asked of folders too big to walk in one go: a worktree is a checkout, its
 * `node_modules` and its build, and there are dozens. Off the event loop, unlike `files.ts`.
 */

import { existsSync } from "node:fs"
import { lstat, readdir, rm } from "node:fs/promises"
import { join } from "node:path"

import { removeWhatWeCan } from "./files.ts"

/** Every path under a folder with what it is, links not followed; what cannot be read is left out. */
async function* under(folder: string) {
  const left = [folder]
  for (let here = left.pop(); here !== undefined; here = left.pop()) {
    const names = await readdir(here).catch(() => [])
    const paths = names.map((name) => join(here, name))
    // Few enough at once for a folder of a hundred thousand logs.
    for (let start = 0; start < paths.length; start += 256) {
      const some = paths.slice(start, start + 256)
      const found = await Promise.all(some.map((path) => lstat(path).catch(() => null)))
      for (const [index, path] of some.entries()) {
        const what = found[index]
        if (!what) continue
        if (what.isDirectory()) left.push(path)
        yield what
      }
    }
  }
}

/** Bytes under a folder. */
export async function weigh(folder: string): Promise<number> {
  let total = 0
  for await (const what of under(folder)) if (!what.isDirectory()) total += what.size
  return total
}

/** Whether it, or anything in it, was written since that moment — or it cannot be looked at. */
export async function writtenSince(folder: string, moment: number): Promise<boolean> {
  const itself = await lstat(folder).catch(() => null)
  if (!itself || itself.mtimeMs >= moment) return true
  for await (const what of under(folder)) if (what.mtimeMs >= moment) return true
  return false
}

/** Delete a folder, or what may be of it; whether it is gone. */
export async function removeFolder(folder: string): Promise<boolean> {
  await rm(folder, { recursive: true, force: true }).catch(() => removeWhatWeCan(folder))
  return !existsSync(folder)
}

/** A size as a person reads it: 25 GB, 764 MB, 12 kB. */
export function human(bytes: number): string {
  let size = bytes
  for (const unit of ["B", "kB", "MB"]) {
    if (size < 1000) return written(size, unit)
    size /= 1000
  }
  return written(size, "GB")
}

function written(size: number, unit: string): string {
  return `${size.toFixed(unit === "B" || size >= 10 ? 0 : 1)} ${unit}`
}
