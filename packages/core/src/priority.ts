/**
 * A ticket's priority: a score from 0 to 100, highest first — `priority.py`.
 *
 * **The words are still read.** A board built before the number has a select
 * column of four words, and must keep its queue in order: each word is the score
 * its migration gives it. Written the other way too — a score lands on a select
 * column as the nearest word.
 *
 * **Read leniently, taken strictly.** A cell somebody typed 150 into is a ticket
 * that wants to go first, and is read as 100; a cell that says nothing is 50, and
 * waits its turn. A score *given* to the runner — by the console, by a tool — out
 * of 0 to 100 is refused instead: the person typing it is there to be told.
 */

import { z } from "zod"

import { Invalid } from "./invalid.ts"
import { casefold, round, trim } from "./text.ts"

export const LOWEST_PRIORITY = 0
export const HIGHEST_PRIORITY = 100
export const Priority = z.int().min(LOWEST_PRIORITY).max(HIGHEST_PRIORITY)

/**
 * What an empty cell is worth: the middle, so a ticket nobody ranked goes after the
 * urgent ones and before the ones somebody said could wait.
 */
export const DEFAULT_PRIORITY = 50

/** The four words of the select it replaces, and the score each one migrates to. */
export const PRIORITY_WORDS = { Urgent: 100, High: 75, Normal: 50, Low: 25 } as const
export type PriorityWord = keyof typeof PRIORITY_WORDS

/** From this score up, a ticket is never run on the lightest model (see `models.ts`). */
export const URGENT = 75

const NUMBER = /^[+-]?(?:\d+(?:_\d+)*\.?(?:\d+(?:_\d+)*)?|\.\d+(?:_\d+)*)(?:e[+-]?\d+)?$/i
const INFINITE = /^([+-]?)inf(?:inity)?$/i

/** A number as Python's `float` reads one from text; null for what is none. */
export function numeric(text: string): number | null {
  const bare = trim(text)
  if (NUMBER.test(bare)) return Number(bare.replaceAll("_", ""))
  const infinite = INFINITE.exec(bare)
  return infinite ? (infinite[1] === "-" ? -Infinity : Infinity) : null
}

/** The number a cell or a field holds, a word turned into its score; null for none. */
function read(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "boolean") return null
  if (typeof value === "number") return Number.isNaN(value) ? null : value
  const text = trim(String(value))
  for (const [word, score] of Object.entries(PRIORITY_WORDS)) {
    if (casefold(text) === casefold(word)) return score
  }
  return numeric(text.replaceAll(",", "."))
}

/** What a board's cell is worth: clamped to 0–100, the default when it says nothing. */
export function priorityScore(value: unknown): number {
  const number = read(value)
  if (number === null) return DEFAULT_PRIORITY
  return Math.min(Math.max(round(number), LOWEST_PRIORITY), HIGHEST_PRIORITY)
}

/** A score somebody gave: the default when empty; throws outside 0–100. */
export function givenPriority(value: unknown): number {
  if (value === null || value === undefined || !trim(String(value))) return DEFAULT_PRIORITY
  const number = read(value)
  if (number === null || number < LOWEST_PRIORITY || number > HIGHEST_PRIORITY) {
    throw new Invalid(
      `a priority is a number from ${LOWEST_PRIORITY} to ${HIGHEST_PRIORITY}, not “${String(value)}”`,
    )
  }
  return round(number)
}

/** The word nearest a score, for a board whose column is still a select. */
export function priorityWord(value: number): PriorityWord {
  let nearest: PriorityWord = "Urgent"
  for (const word of Object.keys(PRIORITY_WORDS) as PriorityWord[]) {
    const distance = Math.abs(PRIORITY_WORDS[word] - value)
    if (distance < Math.abs(PRIORITY_WORDS[nearest] - value)) nearest = word
  }
  return nearest
}

/** A score as a column of that kind takes it: a word in a select, else the number. */
export function priorityCell(value: number, kind: string | null): number | PriorityWord {
  return kind === "select" ? priorityWord(value) : value
}
