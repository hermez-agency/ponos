/**
 * A conversation, as it is kept and handed to a page — the shapes of
 * `web/answers/conversation.py` that mean something without a machine behind them.
 *
 * What a console says of its own state (the microphone, the places left, the queue it
 * holds) stays with the console: another product has its own.
 */

import { z } from "zod"

/** Who said it. `stopped`: a turn somebody ended, and what it had said by then. */
export const SPEAKERS = ["you", "workspace", "runner", "error", "command", "stopped"] as const

export const Attachment = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["image", "video", "document"]),
  /** Its media type. */
  type: z.string(),
  /** In bytes. */
  size: z.int().nonnegative(),
})
export type Attachment = z.infer<typeof Attachment>

export const Message = z.object({
  role: z.enum(SPEAKERS),
  text: z.string(),
  at: z.string().optional(),
  attachments: z.array(Attachment).optional(),
  /** The id the page gave a message it sent, or the one of a turn's answer. */
  id: z.string().optional(),
  /** What a turn streamed, as TanStack AI's `UIMessage` parts: typed by that package. */
  parts: z.array(z.record(z.string(), z.unknown())).optional(),
  seconds: z.number().optional(),
  /** In dollars. */
  cost: z.number().optional(),
})
export type Message = z.infer<typeof Message>

/** A message sent while an answer was being written: waiting for its turn. */
export const QueuedMessage = z.object({
  id: z.string(),
  text: z.string(),
  at: z.string(),
  attachments: z.array(Attachment).optional(),
})
export type QueuedMessage = z.infer<typeof QueuedMessage>

/** One row of a list of conversations. */
export const Conversation = z.object({
  id: z.string(),
  title: z.string(),
  /** The model it was given, "" for the default. */
  model: z.string(),
  project: z.string(),
  turns: z.int().nonnegative(),
  /** The last message's date, ISO. */
  updated: z.string(),
  busy: z.boolean(),
  /** A message waits for a place: every turn that may run is running. */
  waiting: z.boolean(),
  unread: z.boolean(),
})
export type Conversation = z.infer<typeof Conversation>
