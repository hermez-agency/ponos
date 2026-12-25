/** One message of a conversation: as the row keeps it, and as `useChat` draws it. */

import type { Attachment } from "@ponos/core"
import { type Chat as Row, chatMessages, stamp } from "@ponos/db"

import type { Card } from "../touches.ts"
import { isRecord, type Part } from "./agui.ts"

/** `stopped` is a turn somebody ended, with what it had said by then. */
export type Role = "you" | "workspace" | "error" | "stopped"

export interface Message {
  role: string
  text: string
  at: string
  attachments?: Attachment[]
  /** The page's own name for it, so that the one it is sent back is not drawn twice. */
  id?: string
  parts?: Part[]
  seconds?: number
  /** In dollars. */
  cost?: number
  /** What the turn created, changed or deleted on the board, one card each. */
  touches?: Card[]
}

/** What is empty is not kept. */
export function message(role: Role, text: string, given: Omit<Message, "role" | "text" | "at"> = {}): Message {
  const { attachments = [], cost, id, parts = [], seconds, touches = [] } = given
  return {
    role,
    text,
    at: stamp(),
    ...(attachments.length > 0 && { attachments }),
    ...(id && { id }),
    ...(parts.length > 0 && { parts }),
    ...(seconds !== undefined && { seconds }),
    ...(cost !== undefined && { cost }),
    ...(touches.length > 0 && { touches }),
  }
}

const said = (value: unknown): string => (typeof value === "string" ? value : "")
const objects = (value: unknown): Readonly<Record<string, unknown>>[] => (Array.isArray(value) ? value.filter(isRecord) : [])

/** The transcript of a row. A turn stopped before it said anything is still one: it says it was stopped. */
export function messagesOf(row: Row): Message[] {
  return chatMessages(row).flatMap((kept) => {
    const [role, text] = [said(kept["role"]), said(kept["text"])]
    // Written by a console, this one or the Python's: their shapes are what `message` makes.
    const attachments = objects(kept["attachments"]) as unknown as Attachment[]
    const parts = objects(kept["parts"]) as unknown as Part[]
    const touches = objects(kept["touches"]) as unknown as Card[]
    const { cost, seconds } = kept
    const holds = text || attachments.length + parts.length + touches.length > 0 || role === "stopped"
    if (!role || !holds) return []
    const given = {
      attachments,
      parts,
      touches,
      id: said(kept["id"]),
      ...(typeof seconds === "number" && { seconds }),
      ...(typeof cost === "number" && { cost }),
    }
    return [{ ...message(role as Role, text, given), at: said(kept["at"]) }]
  })
}

/**
 * The message as `useChat` holds it. What Ponos alone knows — whose words these are, the
 * files, the time, the cost — rides in `metadata.ponos`, which TanStack AI carries unread.
 */
export function shownInChat(one: Message, fallback: string) {
  const { at, attachments, cost, id, parts = [], role, seconds, text, touches } = one
  const mine = role === "you"
  const spoken = { type: "text" as const, content: text }
  // The words of an answer may be in its result alone, or older than parts. A problem's are drawn apart.
  const missing = role !== "error" && text !== "" && !parts.some(({ type }) => type === "text")
  return {
    id: id || fallback,
    role: mine ? "user" : "assistant",
    parts: mine ? (text ? [spoken] : []) : [...parts, ...(missing ? [spoken] : [])],
    createdAt: at,
    metadata: {
      ponos: {
        role,
        at,
        ...(attachments && { attachments }),
        ...(seconds !== undefined && { seconds }),
        ...(cost !== undefined && { cost }),
        ...(touches && { touches }),
        ...(role === "error" && { error: text }),
      },
    },
  }
}
