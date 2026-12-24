/**
 * The question a blocked ticket asks, and the lines a session writes for the runner
 * — the part of `question.py` the texts need.
 *
 * The session does not write the comment. It hands over the parts — what is done,
 * why it stops, the question, and which kind of answer it wants — and the runner
 * lays them out, the same way every time (`Voice.question`). Reading a question out
 * of a session, and an answer back from a comment, comes with the prompts (PON-875).
 */

import { z } from "zod"

import { lines, trim, trimEnd, trimStart } from "./text.ts"

/** The kinds of answer: one word, a number, or whatever the question says to give. */
export const QUESTION_MODES = ["yes-no", "choice", "free"] as const

/** What kind of thing a ticket stopped on, as the session names it. */
export const QUESTION_CATEGORIES = [
  "question",
  "access",
  "manual",
  "credits",
  "ci",
  "conflict",
  "split",
  "browser",
  "other",
] as const

/** The blocks that mean "run this yourself, then say done". */
export const QUESTION_CODES = ["access.sudo", "access.credentials"] as const

/** The fewest and the most options a choice may offer. */
const FEWEST = 2
const MOST = 4

const Parts = z.object({
  ask: z.string(),
  /** Read as free when it is none of them. */
  mode: z.enum(QUESTION_MODES).catch("free"),
  options: z.array(z.string()).default([]),
  done: z.string().default(""),
  why: z.string().default(""),
  category: z.enum(["", ...QUESTION_CATEGORIES]).catch(""),
  code: z.enum(["", ...QUESTION_CODES]).catch(""),
  commands: z.array(z.string()).default([]),
  /** A browser block's profile, and the address of the page that stopped it. */
  profile: z.string().default(""),
  url: z.string().default(""),
})

/**
 * What a blocked session asks, read as what it is: a choice of one is a yes-no that
 * does not know it and a choice without options a free question, rather than a list
 * nobody can pick from; a profile and an address only mean something of a browser;
 * and commands somebody else must run are never a yes-no — nobody can say yes to a
 * session that has no password.
 */
export const Question = Parts.transform((given) => {
  const options = given.options.filter((option) => trim(option)).slice(0, MOST)
  const choice = given.mode === "choice" && options.length >= FEWEST && !given.code
  const free = given.mode === "choice" || given.code
  const browser = given.category === "browser"
  return {
    ...given,
    mode: choice ? "choice" : free ? "free" : given.mode,
    options: choice ? options : [],
    commands: given.code ? given.commands : [],
    profile: browser ? trim(given.profile, "`").toLowerCase() : "",
    url: browser && /^https?:\/\/\S+$/.test(given.url) ? given.url : "",
  }
})
export type Question = z.infer<typeof Question>

/** A question's fields, the caveats, the lesson and what to remember. */
const FOR_THE_RUNNER =
  /^(?:DONE|WHY|CATEGORY|QUESTION|MODE|OPTION|CODE|COMMAND|PROFILE|URL|CAVEAT|LESSON|MEMORY)\s*:/i

/** A line without the Markdown a session dresses its last ones in. */
export function undressed(line: string): string {
  return trim(trimStart(trim(trim(line), "*_`"), "-#> "), "*_` ")
}

/**
 * A session's answer without the lines written for the runner at its end. The RESULT
 * line, the fields of a question, the caveats and the lesson are each said elsewhere,
 * and what is above them is the report a person reads.
 */
export function prose(answer: string | null | undefined): string {
  const kept = lines(trimEnd(answer ?? ""))
  while (kept.length > 0) {
    const line = undressed(kept.at(-1) ?? "")
    if (line && !line.toUpperCase().startsWith("RESULT") && !FOR_THE_RUNNER.test(line)) break
    kept.pop()
  }
  return trim(kept.join("\n"))
}
