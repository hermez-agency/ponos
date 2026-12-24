/** A program of the daemon's own, as another process starts it. */

import { extname, resolve } from "node:path"

import { quoted } from "./shell.ts"

/** The arguments Node is started with to run `path`, a module beside this one. */
export function entryArguments(path: string, ...args: string[]): string[] {
  return [resolve(import.meta.dirname, path + extname(import.meta.filename)), ...args]
}

/**
 * `path` is a module beside `entry.ts`, without its extension: `.js` once built, `.ts` when
 * this runs from its sources. Never `NODE_OPTIONS`: a project that sets it for its own
 * scripts would have them loaded in here, or stop this from starting.
 */
export function entryCommand(path: string, ...args: string[]): string {
  return ["env", "-u", "NODE_OPTIONS", process.execPath, ...entryArguments(path, ...args)].map(quoted).join(" ")
}
