/**
 * A ticket written from a phone: « /ticket <project> <what to do> » — `channels/capture.py`.
 * Only the sentence is read here: which projects exist, and where it is written, is `answers.ts`.
 */

import { casefold, trim } from "@ponos/core"

/** `/ticket`, `/ticket@my_bot` (what Telegram writes in a group) or `ticket:`; a `!` means « Ready ». */
const COMMAND = /^\s*(?:\/ticket(?:@[\p{L}\p{N}_]+)?(!?)|ticket(!?)\s*:)(?=\s|$)\s*(.*)$/isu
/** A title is a line; the rest of the message is the body. */
const TITLE = 100

export interface Command {
  ready: boolean
  text: string
}

export function readCommand(text: string): Command | null {
  const found = COMMAND.exec(text)
  return found && { ready: Boolean(found[1] || found[2]), text: trim(found[3] ?? "") }
}

/**
 * The project its first word names, and what is left. A prefix will do, unless two projects
 * start that way: the word is then part of the text rather than a guess.
 */
export function projectIn(text: string, names: readonly string[]): { project: string; rest: string } {
  // A voice message captioned « /ticket ponos » has what to do on the line below.
  const [first = ""] = text.split(/\s/, 1)
  const word = casefold(first)
  // Under two letters it is a coincidence, not an abbreviation.
  if (Array.from(word).length < 2) return { project: "", rest: text }
  const near = names.filter((name) => casefold(name).startsWith(word))
  const project = names.find((name) => casefold(name) === word) ?? (near.length === 1 ? near[0] : undefined)
  return project === undefined ? { project: "", rest: text } : { project, rest: trim(text.slice(first.length)) }
}

/** The first line, cut at a word, and the whole text when it said more. */
export function titled(text: string): { title: string; body: string } {
  const whole = trim(text)
  const line = trim(whole.split(/\r\n|[\n\r]/, 1)[0] ?? "")
  const characters = Array.from(line)
  const short = characters.slice(0, TITLE).join("")
  const cut = short.includes(" ") ? short.slice(0, short.lastIndexOf(" ")) : short
  const title = characters.length > TITLE ? `${cut.replace(/[ ,;:-]+$/, "")}…` : line
  return { title, body: title === whole ? "" : whole }
}
