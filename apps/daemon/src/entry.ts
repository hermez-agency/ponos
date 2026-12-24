/** A program of the daemon's own, as the shell line another process starts it with. */

import { extname, resolve } from "node:path"

import { quoted } from "./shell.ts"

/**
 * `path` is a module beside `entry.ts`, without its extension: `.js` once built, `.ts` when
 * this runs from its sources. Never `NODE_OPTIONS`: a project that sets it for its own
 * scripts would have them loaded in here, or stop this from starting.
 */
export function entryCommand(path: string, ...args: string[]): string {
  const module = resolve(import.meta.dirname, path + extname(import.meta.filename))
  return ["env", "-u", "NODE_OPTIONS", process.execPath, module, ...args].map(quoted).join(" ")
}
