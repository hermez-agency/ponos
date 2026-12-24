/**
 * One short fact, and what makes two of them the same: what a project's notes and what Ponos
 * remembers have in common — `notes.py`, `memory.py`.
 */

import { casefold, flat, head, trim, trimEnd, WORD, words } from "./text.ts"

/** One note a project keeps, in characters. */
export const NOTE_LIMIT = 300
/** One fact Ponos remembers. */
export const FACT_LIMIT = 300
/** A session proposes a few facts, not a transcript. */
export const PER_SESSION = 3

export const MEMORY_KINDS = ["person", "preference", "project", "reference"] as const
export type MemoryKind = (typeof MEMORY_KINDS)[number]

/** On one line, in single spaces, cut at the limit. */
export function cleanFact(text: string, limit = FACT_LIMIT): string {
  return trimEnd(head(flat(text), limit))
}

/** The words of a fact, whatever its case and its punctuation: what a fingerprint is taken of. */
export function sameWords(text: string): string {
  const separators = new RegExp(`(?:_|[^${WORD}])+`, "gu")
  return words(casefold(text).replace(separators, " ")).join(" ")
}

/** A `MEMORY:` line of a session's report. */
export interface ProposedMemory {
  kind: MemoryKind
  scope: "project" | "global"
  fact: string
}

/**
 * `<kind> | <project|global> | <fact>`, null for a line that holds no fact. The scope may be
 * left out, and is then the ticket's project; a kind nobody knows is a preference.
 */
export function proposedMemory(text: string): ProposedMemory | null {
  const [kind = "", ...rest] = text.split("|")
  const scope = rest.length > 1 ? (rest.shift() ?? "") : ""
  const fact = trim(rest.join("|"))
  if (!fact) return null
  return {
    kind: MEMORY_KINDS.find((known) => known === casefold(trim(kind))) ?? "preference",
    scope: casefold(trim(scope)) === "global" ? "global" : "project",
    fact,
  }
}
