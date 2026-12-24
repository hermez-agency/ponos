/**
 * A tool that calls: a ticket is born, or it already was — `web/hooks.py`.
 *
 * What a tool sends is text anybody may have written, the title of an error or the message
 * of a commit; hence the draft, unless the trigger says otherwise. An unknown key and a
 * revoked one answer the same 404, which does not say which of the two.
 */

import {
  acceptsEvent,
  claimEvent,
  eventName,
  type Hook,
  hookOf,
  purgeEvents,
  settleEvent,
  ticketOfEvent,
} from "@ponos/db"

import { bytesOf, type Call, refused, tooMany } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

/** The JSON of a call, undefined when it is not JSON; nothing at all is an empty event. */
function eventOf(raw: Buffer): unknown {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(raw).trim()
    return text ? JSON.parse(text) : {}
  } catch {
    return undefined
  }
}

function ticketFrom({ tickets }: PonosConsole, hook: Hook, event: unknown): string {
  const { title, brief } = ticketOfEvent(hook, event)
  const { project, status, priority, kind, subtype } = hook
  return tickets.create({ title, body: brief, project, ready: status === "ready", priority, kind, subtype }).id
}

function received(console: PonosConsole, hook: Hook, raw: Buffer): Response {
  const { board } = console
  const event = eventOf(raw)
  if (event === undefined) return refused(400, "the body is not JSON")
  // A `ping`, a workflow that passed: no error, or the tool would switch its hook off.
  if (!acceptsEvent(hook.preset, event)) return Response.json({ ignored: true })
  const name = eventName(hook, event, raw)
  // Claimed, made and settled without letting go: two deliveries of one event make one ticket.
  const claim = claimEvent(board, hook, name)
  if (claim.state === "duplicate") return Response.json({ duplicate: true, ticket: claim.ticket })
  if (claim.state === "limited") {
    console.journal(`hook ${hook.id}: ${hook.per_hour} tickets an hour reached`)
    const answer = refused(429, `${hook.per_hour} tickets an hour at most for this key`)
    answer.headers.set("Retry-After", String(claim.wait))
    return answer
  }
  let ticket = ""
  try {
    ticket = ticketFrom(console, hook, event)
  } finally {
    settleEvent(board, hook, name, ticket)
  }
  purgeEvents(board)
  return Response.json({ ticket, status: hook.status }, { status: 201 })
}

/**
 * The key in the address is the lock: no token, and no guard header, which a tool cannot set.
 * A wrong key counts as an attempt, so that an address is not guessed at the network's speed.
 */
export async function receive({ console, asking, request }: Call, key: string): Promise<Response> {
  const { hookAttempts, board } = console
  const knocker = asking.knocker()
  const wait = hookAttempts.waiting(knocker)
  if (wait) return tooMany(wait)
  const raw = await bytesOf(request)
  if (raw === null) return refused(413, "an event is smaller than that")
  const hook = hookOf(board, key)
  if (!hook) {
    hookAttempts.failed(knocker)
    return refused(404, "no such route")
  }
  hookAttempts.forgive(knocker)
  return received(console, hook, raw)
}
