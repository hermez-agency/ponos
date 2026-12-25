/**
 * The discussion on a ticket, read as a conversation and answered in the thread the runner
 * last spoke in — `talk`, `tell` and `revise` of `web/discussion.py`.
 *
 * What is said from the console says it was relayed: the console writes by the runner's hand,
 * and without that line the next run would read its own voice, and answer itself.
 */

import {
  flat,
  Invalid,
  isOurs,
  MARKS,
  MENTION,
  relayedFrom,
  relayedWords,
  spelledReply,
  STATUS,
  trim,
  trimStart,
  Voice,
  waitingOn,
} from "@ponos/core"
import { getTicket, NotFound, RUNNER_NAME, stamp } from "@ponos/db"

import type { PonosConsole } from "./console.ts"
import { threadOf } from "./decisions.ts"
import { touching } from "./touches.ts"

/** What has been said on a ticket, oldest first; `waiting` when the last word is a question a run asked. */
export function talkOf({ tickets }: PonosConsole, id: string) {
  const messages = tickets.ledger.comments(id).map((comment) => ({
    role: isOurs(comment, RUNNER_NAME) ? ("runner" as const) : ("you" as const),
    text: relayedWords(comment.text),
    at: comment.at,
  }))
  const last = messages.at(-1)
  const waiting = last?.role === "runner" && trimStart(last.text).startsWith(MARKS.blocked)
  return { id, mention: MENTION, messages, waiting }
}

interface Told {
  text: string
  /** The name of the account that typed it, once the console is shared. */
  who: string
}

/** The line that opens what is said from here. */
function opening({ config }: PonosConsole, who: string): { voice: Voice; relayed: string } {
  const voice = new Voice(config.runner.language)
  return { voice, relayed: relayedFrom(voice, voice.say("relayed-console"), flat(who)) }
}

/**
 * Say something to a ticket. A session going on it is spoken to: the message reaches the agent
 * before it closes, `steer` after the tool call under way, `follow` once it has finished.
 * Without one — or without a daemon to hand it over — it is a comment, under the question it
 * answers when there is one.
 */
export function tell(console: PonosConsole, id: string, said: Told & { mode: string }) {
  return touching(console, { kind: "ticket", action: "modified", id }, () => heard(console, id, said))
}

async function heard(console: PonosConsole, id: string, { text, who, mode }: Told & { mode: string }) {
  const { daemon, hub, tickets, vault } = console
  const said = vault.masking.mask(trim(text))
  if (!said) throw new Invalid("nothing to say")
  const { voice, relayed } = opening(console, who)
  const comments = tickets.ledger.comments(id)
  const asked = waitingOn(comments.map((comment) => comment.text))
  // “2” lands as the option it names. The message itself keeps its lines, which a phone's never had.
  const lines = asked ? spelledReply(said, voice, asked) : [said]
  if (lines.at(-1) === flat(said)) lines[lines.length - 1] = said
  const comment = [relayed, ...lines].join("\n")
  const reached = await daemon.message(id, { text: said, comment, mode }).catch(() => false)
  if (!reached) tickets.ledger.comment(id, comment, threadOf(comments))
  const message = { role: "you", text: said, at: stamp() }
  hub.publish("talk", { ticket: id, ...message })
  return message
}

/**
 * « Request a change » on what a ticket delivered: the instruction on its thread, then back to
 * work. Not while a session is on it, which would not read it.
 */
export async function revise(console: PonosConsole, id: string, { text, who }: Told) {
  const { board, hub, tickets, vault, watch } = console
  const instruction = vault.masking.mask(trim(text))
  if (!instruction) throw new Invalid("say what to change")
  const ticket = getTicket(board, id)
  if (!ticket) throw new NotFound(`no ticket with id ${id}`)
  const column = (["running", "ready"] as const).find((key) => STATUS[key] === ticket.status)
  if (column) throw new Invalid(`the ticket is ${column}: ask for the change once it is back`)
  const { voice, relayed } = opening(console, who)
  const told = voice.say("told-revise", { text: instruction })
  tickets.ledger.comment(ticket.id, [relayed, told].join("\n"), threadOf(tickets.ledger.comments(ticket.id)))
  hub.publish("talk", { ticket: ticket.id, role: "you", text: told, at: stamp() })
  const moved = await tickets.setStatus(ticket.id, "ready", ticket.status)
  watch.nudge()
  return { ...moved, column: "ready", told: [told], created: [] }
}
