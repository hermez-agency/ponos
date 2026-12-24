/**
 * Talking to a session while it runs: a correction, or a message for after — `steering.py`.
 *
 * The CLI reads its prompt once, and its standard input is closed by then. What it does run,
 * between two of its steps, are hooks whose output it reads: so a message is not sent to the
 * session, it is left where a hook finds it (`steering/`). What a session ended without
 * reading goes back to the ticket as a comment, which is where it always went.
 */

import { existsSync, statSync } from "node:fs"
import { join } from "node:path"

import { bare, trim } from "@ponos/core"
import { type Database, followedSessions, privateDir, stateDir, writePrivate } from "@ponos/db"

import { entryCommand } from "./entry.ts"
import { handleOf, isAlive } from "./session/handle.ts"
import type { StreamEvent } from "./session/stream.ts"
import { emptied, handedOver, leave, type Message, sentPath, type SteeringMode } from "./steering/queue.ts"

export { type Message, STEERING_MODES, type SteeringMode } from "./steering/queue.ts"

/** What the CLI is given to wait for a hook, in seconds: far more than reading a file takes. */
const HOOK_TIMEOUT = 10

export function queuePath(session: string): string {
  return join(stateDir(), "steering", `${session}.queue`)
}

/** Open a session's queue, empty: its presence is what says that hooks listen to it. */
export function prepareQueue(session: string): string {
  const queue = queuePath(session)
  privateDir(join(stateDir(), "steering"))
  for (const path of [queue, sentPath(queue)]) writePrivate(path, "")
  return queue
}

/** The two moments a message can be handed over, as the `hooks` of a session's settings. */
export function steeringHooks(queue: string): Record<string, unknown> {
  const entry = (mode: SteeringMode) => [
    { hooks: [{ type: "command", command: entryCommand("steering/main", mode, queue), timeout: HOOK_TIMEOUT }] },
  ]
  return { PostToolUse: entry("steer"), Stop: entry("follow") }
}

/** Leave a message for a session's hooks; false when none listens. */
export function steer(session: string, text: string, { mode = "steer", comment = "" }: Partial<Message> = {}): boolean {
  return leave(queuePath(session), { text: trim(text), mode, comment, at: Date.now() / 1000 })
}

export function delivered(session: string, offset = 0): { messages: Message[]; offset: number } {
  return handedOver(queuePath(session), offset)
}

export function deliveredSize(session: string): number {
  return statSync(sentPath(queuePath(session)), { throwIfNoEntry: false })?.size ?? 0
}

/** What a session ended without reading, its files gone. */
export function drainQueue(session: string): Message[] {
  return emptied(queuePath(session))
}

/**
 * The session of this ticket's work that a hook listens to, or "". A reply or a classification
 * has no queue, and the comment goes the way it always went.
 */
export function steerableSession(board: Database, ticket: string): string {
  const found = followedSessions(board).find((row) => {
    if (row.ticket !== bare(ticket) || !row.job || !existsSync(queuePath(row.session))) return false
    const handle = handleOf(row.handle)
    return handle !== null && isAlive(handle)
  })
  return found?.session ?? ""
}

/** Hand a message to the ticket's running session; "" when none runs, and the caller writes its comment. */
export function routeMessage(
  board: Database,
  ticket: string,
  text: string,
  { mode = "steer", comment = "" }: Partial<Message> = {},
): SteeringMode | "" {
  const session = steerableSession(board, ticket)
  return session && steer(session, text, { mode, comment }) ? mode : ""
}

/** A delivered message as an event of the session's stream, in its place in what the agent did. */
export function messageEvent({ mode, text }: Message): StreamEvent {
  return { type: "ponos", subtype: "message", mode, text }
}
