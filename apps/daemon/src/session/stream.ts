/** The events a session writes, one JSON object a line: `claude --output-format stream-json`. */

import type { StreamEvent } from "@ponos/core"

import { isTable } from "../guards/decision.ts"

export type { StreamEvent }

/** The event of a line, null for one that holds none. */
export function eventOf(line: string): StreamEvent | null {
  try {
    const read: unknown = JSON.parse(line)
    return isTable(read) ? read : null
  } catch {
    return null
  }
}

/** The blocks of a turn. Not every event's `message` is one: a refused permission has a sentence there. */
export function blocksOf({ message }: StreamEvent): StreamEvent[] {
  const content = isTable(message) ? message["content"] : null
  return Array.isArray(content) ? content.filter(isTable) : []
}

/** A field as text, "" when it holds none. */
export function textOf(value: unknown): string {
  return typeof value === "string" ? value : value ? String(value) : ""
}

/** What a tool answered, whether it came whole or in parts. */
export function answeredText(content: unknown): string {
  if (!Array.isArray(content)) return textOf(content)
  return content
    .filter(isTable)
    .map((part) => textOf(part["text"]))
    .join(" ")
}
