import type { MessagePart, TextPart, ThinkingPart, ToolCallPart, ToolResultPart, UIMessage } from "@tanstack/ai"

/* The messages are TanStack AI's: what its `useChat` holds is what these
 * components draw. Types only — nothing of that package is in the build. */

export type { MessagePart, TextPart, ThinkingPart, ToolCallPart, ToolResultPart }

/** What is read of a message, whichever of TanStack AI's packages typed it. */
export interface ChatMessageData {
  id: string
  role: UIMessage["role"]
  /** A part of a type that is not drawn (an image, an activity…) is left out. */
  parts: ReadonlyArray<MessagePart | { type: string }>
  createdAt?: Date | undefined
}

/** The state a tool call is shown in. */
export type ToolStatus = "pending" | "running" | "done" | "error" | "approval" | "denied"

/** The shown state of a tool call, from its TanStack AI state and its result. */
export function toolStatus(call: ToolCallPart, result?: ToolResultPart): ToolStatus {
  if (result?.state === "error" || call.state === "error") return "error"
  if (result?.state === "complete" || call.output !== undefined) return "done"
  if (call.state === "approval-requested") return "approval"
  if (call.approval?.approved === false) return "denied"
  if (call.state === "awaiting-input") return "pending"
  return "running"
}

/** The arguments of a call as an object; empty while they stream or when they are not one. */
export function argumentsOf(call: Pick<ToolCallPart, "arguments">): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(call.arguments)
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** A file a message carries, once it is kept. */
export interface ChatFile {
  id: string
  name: string
  kind: "image" | "video" | "document"
  size: number
}
