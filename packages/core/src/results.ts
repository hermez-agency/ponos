/**
 * A ticket's result, told apart from the account of the session — what of
 * `results.py` a ticket's page needs.
 *
 * A code ticket has no file to write its deliverable in — it would be committed with
 * the rest — so its message carries the result between two lines of their own,
 * `<result>` and `</result>`, and the rest of the message is its report.
 */

import { trim } from "./text.ts"

const BLOCK = /^[ \t]*<result>[ \t]*\n([^]*?)\n[ \t]*<\/result>[ \t]*$/gm

/**
 * The result a session wrote in its message, and the message without it. The last
 * block wins: a session that quotes the format before writing its own is not taken
 * at its quote.
 */
export function extractResult(answer: string | null | undefined): { result: string; rest: string } {
  const text = answer ?? ""
  const last = Array.from(text.matchAll(BLOCK)).at(-1)
  if (!last) return { result: "", rest: trim(text) }
  const rest = trim(text.slice(0, last.index) + text.slice(last.index + last[0].length))
  return { result: trim(last[1] ?? ""), rest: rest.replace(/\n{3,}/g, "\n\n") }
}
