/**
 * The title a conversation earns once it has been going for a while — `web/titling.py`.
 *
 * The first message names a conversation for free, and for one opened by pasting an address
 * that name is the address, cut in the middle. After a couple of exchanges a light model says
 * what it is about, and says it again now and then because a conversation drifts. A title a
 * person wrote is never touched.
 */

import { flat, head, length, lines, trim } from "@ponos/core"

import type { Message } from "./message.ts"

/** The first summary comes after this many exchanges, then every `REPEAT`. */
const FIRST = 2
const REPEAT = 10
/** What the model is shown is the beginning, which names the subject: a transcript costs more than a title is worth. */
const MESSAGES = 8
const EACH = 600
/** Six to ten words; past this it was no title. */
const LONGEST = 100

/** Whether the exchange that just ended is one a title is made after. */
export function isTitleDue(turns: number): boolean {
  return turns === FIRST || (turns > FIRST && turns % REPEAT === 0)
}

export function titlePrompt(messages: readonly Pick<Message, "role" | "text">[]): string {
  const told = messages
    .filter(({ role, text }) => (role === "you" || role === "workspace") && trim(text))
    .slice(0, MESSAGES)
    .map(({ role, text }) => `${role === "you" ? "User" : "Assistant"}: ${head(flat(text), EACH)}`)
  return (
    "Give a title to the conversation below: six to ten words that say what it is " +
    "about, in the language the user writes in. No quotation marks, no final " +
    `period, no preamble — answer with the title alone.\n\n${told.join("\n")}`
  )
}

/** The title out of an answer, "" when it is not one. */
export function titleIn(answer: string): string {
  const line = lines(answer).find((one) => trim(one)) ?? ""
  const title = trim(trim(flat(trim(line).replace(/^(title|titre)\s*:\s*/i, "")), "\"'“”«»`*#. "))
  return length(title) > LONGEST ? "" : title
}
