/** A folder of this machine, for a path field to pick from — `folder` of `web/settings.py`. */

import { readdirSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { getSystemErrorMessage } from "node:util"

import { trim } from "@ponos/core"
import { expanded } from "@ponos/core/agent"

import { Refusal } from "./answers.ts"

const MOST_LISTED = 200

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function names(path: string): string[] {
  try {
    return readdirSync(path)
  } catch (error) {
    const code = error instanceof Error && "errno" in error ? Number(error.errno) : 0
    const said = code ? getSystemErrorMessage(code) : String(error)
    throw new Refusal(400, `${path}: ${said.charAt(0).toUpperCase()}${said.slice(1)}`)
  }
}

/**
 * What `ls` would give of the folder typed, or of the one that holds what was typed: a
 * browser's own picker never says a path. Hidden entries stay so unless what was typed asks
 * for one.
 */
export function folder(typed: string, home: string) {
  const asked = expanded(trim(typed) || "~", home)
  const path = [asked, dirname(asked)].find(isFolder) ?? home
  const hidden = basename(trim(typed)).startsWith(".")
  const entries = names(path)
    .filter((name) => hidden || !name.startsWith("."))
    .map((name) => ({ name, folder: isFolder(join(path, name)) }))
    .toSorted((one, other) => Number(other.folder) - Number(one.folder) || byName(one.name, other.name))
  return {
    folder: path,
    parent: dirname(path) === path ? "" : dirname(path),
    entries: entries.slice(0, MOST_LISTED),
    more: Math.max(0, entries.length - MOST_LISTED),
  }
}

/** Two names in the order Python sorts them: whatever their case, and by character, not by locale. */
export function byName(one: string, other: string): number {
  const [left, right] = [one.toLowerCase(), other.toLowerCase()]
  if (left === right) return 0
  return left < right ? -1 : 1
}
