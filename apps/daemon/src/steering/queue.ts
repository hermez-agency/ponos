/**
 * The messages left for a session, in a file its hooks read.
 *
 * A file rather than a pipe: the session outlives the runner that started it, and whoever runs
 * next finds the same queue. What a hook claims moves to a `.sent` file, which `follow` reads
 * as it reads the log. Loads as little as it can: a hook does, after every tool.
 */

import { appendFileSync, closeSync, existsSync, openSync, readFileSync, readSync, rmSync, statSync } from "node:fs"

import { openPrivate, writePrivate } from "@ponos/db/disk"
import { locked } from "@ponos/db/lock"

/**
 * A correction is handed over after the tool call under way; a follow-up, once the agent has
 * finished what it was doing.
 */
export const STEERING_MODES = ["steer", "follow"] as const
export type SteeringMode = (typeof STEERING_MODES)[number]

export interface Message {
  text: string
  mode: SteeringMode
  /** What it becomes on the ticket's page if no hook ever takes it. */
  comment: string
  at: number
}

const beside = (queue: string, what: string): string => queue.replace(/\.queue$/, `.${what}`)
export const sentPath = (queue: string): string => beside(queue, "sent")
const lockPath = (queue: string): string => beside(queue, "lock")

export function isMode(value: unknown): value is SteeringMode {
  return STEERING_MODES.some((mode) => mode === value)
}

function messagesIn(text: string): Message[] {
  return text.split("\n").flatMap((line) => {
    try {
      const { text: said, mode, comment, at } = JSON.parse(line) as Partial<Message>
      if (typeof said !== "string" || !said.trim()) return []
      return [{ text: said, mode: isMode(mode) ? mode : "steer", comment: String(comment ?? ""), at: Number(at) || 0 }]
    } catch {
      return []
    }
  })
}

const written = (messages: readonly Message[]): string => messages.map((one) => `${JSON.stringify(one)}\n`).join("")

export function readQueue(queue: string): Message[] {
  try {
    return messagesIn(readFileSync(queue, "utf8"))
  } catch {
    return []
  }
}

function append(path: string, text: string): void {
  const descriptor = openPrivate(path, "a")
  try {
    appendFileSync(descriptor, text)
  } finally {
    closeSync(descriptor)
  }
}

/** Leave a message; false when no queue listens. */
export function leave(queue: string, message: Message): boolean {
  if (!existsSync(queue) || !message.text) return false
  try {
    locked(lockPath(queue), () => append(queue, written([message])))
    return true
  } catch {
    return false
  }
}

/**
 * Take the messages of these modes, oldest first. Written to the record in the same breath: a
 * message is in the queue or in the record, never in both and never in neither.
 */
export function claimMessages(queue: string, modes: readonly SteeringMode[]): Message[] {
  try {
    return locked(lockPath(queue), () => {
      const waiting = readQueue(queue)
      const taken = waiting.filter(({ mode }) => modes.includes(mode))
      if (taken.length === 0) return []
      writePrivate(queue, written(waiting.filter((one) => !taken.includes(one))))
      append(sentPath(queue), written(taken))
      return taken
    })
  } catch {
    return []
  }
}

/** What the hooks have handed over since `offset`, and where that ends. */
export function handedOver(queue: string, offset: number): { messages: Message[]; offset: number } {
  const path = sentPath(queue)
  const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0
  if (size <= offset) return { messages: [], offset }
  try {
    const chunk = Buffer.alloc(size - offset)
    const descriptor = openSync(path, "r")
    try {
      readSync(descriptor, chunk, 0, chunk.length, offset)
    } finally {
      closeSync(descriptor)
    }
    const whole = chunk.subarray(0, chunk.lastIndexOf(10) + 1)
    return { messages: messagesIn(whole.toString()), offset: offset + whole.length }
  } catch {
    return { messages: [], offset }
  }
}

/** What a session ended without reading, and the files that held it gone. */
export function emptied(queue: string): Message[] {
  const left = readQueue(queue)
  for (const path of [queue, sentPath(queue), lockPath(queue)]) rmSync(path, { force: true })
  return left
}
