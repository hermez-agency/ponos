/**
 * The fix tickets a diagnostic's session wrote, read back — `diagnostic.py`.
 *
 * Four separate fields, so that none can be forgotten: what is broken, what is expected, when
 * it is done, what it must not touch. One mistake refuses the whole file: a series created up
 * to its first mistake is a series nobody can trust the order of.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { firstLine, flat, head, type Kind, said, type Subtype, SUBTYPES, trim, type Voice } from "@ponos/core"

import { isTable } from "./guards/decision.ts"

/** Beside its `ANSWER.md`. */
export const FIXES = "FIXES.json"
/** Anything but another diagnostic: a question passed on rather than answered. */
export const FIX_KINDS = ["code", "writing", "external", "publication"] as const satisfies Kind[]
const PARTS = ["title", "context", "expected", "done", "out"] as const

export interface Fix extends Record<(typeof PARTS)[number], string> {
  kind: (typeof FIX_KINDS)[number]
  subtype: Subtype | ""
  priority: number | null
  /** The fixes earlier in the series it cannot start before, by their place. */
  after: number[]
}

/** The file cannot be read, said as its question to a person will be. */
export class Unreadable extends Error {}

/** None when there is no file: a cause can be found that nothing in a repository will fix. */
export function readFixes(workdir: string): Fix[] {
  const path = join(workdir, FIXES)
  if (!existsSync(path)) return []
  let written: unknown
  try {
    written = JSON.parse(readFileSync(path, "utf8") || "[]")
  } catch (error) {
    throw new Unreadable(`${FIXES} is not JSON: ${firstLine(error)}`, { cause: error })
  }
  return fixesIn(written)
}

export function fixesIn(written: unknown): Fix[] {
  const listed = isTable(written) && Array.isArray(written["tickets"]) ? written["tickets"] : written
  if (!Array.isArray(listed)) throw new Unreadable(`${FIXES} is not an array of tickets`)
  return listed.map(fixAt)
}

function fixAt(item: unknown, index: number): Fix {
  const refused = (why: string) => new Unreadable(`ticket ${index} of ${FIXES} ${why}`)
  if (!isTable(item)) throw refused("is not an object")
  const [title, context, expected, done, out] = PARTS.map((name) => trim(said(item[name] || "")))
  const missing = PARTS.filter((name) => !trim(said(item[name] || "")))
  if (!title || !context || !expected || !done || !out) throw refused(`has no ${missing.join(", ")}`)
  const named = trim(said(item["type"] || "code")).toLowerCase()
  const kind = FIX_KINDS.find((one) => one === named)
  if (!kind) throw refused(`is of type “${named}”, not one of ${FIX_KINDS.join(", ")}`)
  const subtype = trim(said(item["subtype"] || "")).toLowerCase()
  const after: unknown = item["after"] || []
  const isEarlier = (one: unknown): one is number => Number.isInteger(one) && Number(one) >= 0 && Number(one) < index
  if (!Array.isArray(after) || !after.every(isEarlier)) {
    throw refused("comes after something other than an earlier ticket of the array")
  }
  const { priority } = item
  return {
    title: head(flat(title), 200),
    context,
    expected,
    done,
    out,
    kind,
    subtype: (kind === "code" && SUBTYPES.find((one) => one === subtype)) || "",
    priority: typeof priority === "number" ? Math.max(0, Math.min(100, Math.trunc(priority))) : null,
    after: [...new Set(after)].toSorted((one, other) => one - other),
  }
}

/** Its mission: the four parts under their headings, and the diagnostic it comes from. */
export function fixMission(voice: Voice, fix: Fix, diagnostic: string): string {
  const parts = (["context", "expected", "done", "out"] as const).map((part) => `### ${voice.say(`fix-${part}`)}\n\n${fix[part]}`)
  return [...parts, `*${voice.say("fix-from")} ${diagnostic}*`].join("\n\n")
}
