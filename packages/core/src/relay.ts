/**
 * An answer that comes from elsewhere — a phone, a chat, the console — written as the comment
 * the next session reads: the pure half of `channels/__init__.py`.
 *
 * A bare “oui” means nothing to an agent reading the ticket a minute later. So what it was read
 * as is spelled out, in the runner's language, and whatever else was said is kept underneath,
 * untouched: the word is a shortcut, not a translation.
 */

import type { Question } from "./question.ts"
import { readReply } from "./question-reading.ts"
import { flat, trim, words } from "./text.ts"
import type { Voice } from "./voice.ts"

/**
 * The line that says where an answer came from: it is how the next run knows that this comment
 * is yours, though written by the runner's own hand, and so that it wakes the ticket.
 */
export function relayedFrom(voice: Voice, channel: string, who = ""): string {
  return `${voice.say("relayed", { channel })}${who && voice.say("relayed-by", { who })}.`
}

/**
 * An answer, under what it was read as. `asked` is the question it answers, when the ticket has
 * one: without it a number is only a number. “la 2, mais sans déployer” keeps its second half.
 */
export function spelledReply(text: string, voice: Voice, asked: Question | null = null): string[] {
  const { kind, label, option } = readReply(text, asked)
  const said = flat(text)
  // A yes to a list of roads takes none of them: it travels as it was said.
  const read = asked?.mode === "choice" && (kind === "yes" || kind === "no") ? "free" : kind
  const lines: string[] = []
  if (read === "option") lines.push(voice.say("relayed-option", { number: option, option: label }))
  if (read === "yes") lines.push(voice.say("relayed-yes"))
  if (read === "no") lines.push(voice.say("relayed-no"))
  if (said && (read === "free" || words(said).length > 1)) lines.push(said)
  return lines
}

/** A first word that says a message is for *after* the work under way, with or without a slash. */
const AFTER = /^\s*\/?(?:later|after|suite|apres|après)(?![\p{L}\p{N}_])\s*[:,—-]?\s*/iu

/** A message for a running session, and when to give it: a correction now, or what comes next. */
export function afterwards(text: string): { text: string; mode: "steer" | "follow" } {
  const rest = trim(text.replace(AFTER, ""))
  return AFTER.test(text) && rest ? { text: rest, mode: "follow" } : { text: trim(text), mode: "steer" }
}
