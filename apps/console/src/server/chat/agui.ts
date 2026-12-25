/**
 * A turn of the workspace, said in AG-UI — `web/agui.py`: what a session writes, translated for
 * TanStack AI's `useChat`, and nothing else.
 *
 * Three choices, each against the obvious one:
 *
 * - **One assistant message per turn, opened when it starts.** Claude Code says a turn in
 *   several; what a person reads is one answer, made of parts in the order they came.
 * - **Every tool call is said to have run already** (`providerExecuted`): it ran in the session.
 *   Without the mark, one left without a result would be taken by the page for its own to run.
 * - **The parts are kept, not only the events**: a conversation reopened is drawn by the same
 *   components as the live one. A tool's result is shortened; the session keeps it whole.
 */

import { randomBytes } from "node:crypto"

import { head, Invalid, length, type StreamEvent, trim, trimEnd } from "@ponos/core"
import { spelled } from "@ponos/db"

/** How much of a tool's result the conversation keeps, and shows. */
const RESULT = 4000
/** What a call the turn ended on before it answered is said to have answered. */
const UNANSWERED = "Stopped before it answered."

type Fields = Readonly<Record<string, unknown>>
export type AgUiEvent = Fields & { type: string; timestamp: number }

interface TextPart {
  type: "text" | "thinking"
  content: string
}
interface CallPart {
  type: "tool-call"
  id: string
  name: string
  arguments: string
  input: Fields
  state: "input-complete"
  metadata: { providerExecuted: true }
}
interface ResultPart {
  type: "tool-result"
  toolCallId: string
  content: string
  state: "complete" | "error"
  error?: string
}
export type Part = TextPart | CallPart | ResultPart

export function newId(prefix: string): string {
  return `${prefix}-${randomBytes(8).toString("hex")}`
}

function event(type: string, fields: Fields): AgUiEvent {
  return { type, timestamp: Date.now(), ...fields }
}

export const isRecord = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value)
const word = (value: unknown): string => (typeof value === "string" ? value : value ? String(value) : "")
const shortened = (text: string): string => (length(text) <= RESULT ? text : `${trimEnd(head(text, RESULT - 1))}…`)

/** What a tool answered, as text: a string, or blocks. */
function resultText(content: unknown): string {
  if (!Array.isArray(content)) return word(content)
  return trim(content.filter(isRecord).map((block) => word(block["text"])).join("\n"))
}

/** One turn: the events it streams, and the parts it leaves behind. */
export class Turn {
  readonly thread: string
  readonly run: string
  readonly message = newId("ponos")
  readonly parts: Part[] = []
  /** Something was done since the last words: the next ones are a part of their own, under it. */
  #called = true

  constructor(thread: string, run = "") {
    this.thread = thread
    this.run = run || newId("run")
  }

  started(): AgUiEvent[] {
    return [event("RUN_STARTED", { threadId: this.thread, runId: this.run }), this.#opened()]
  }

  /** What one event of the session is worth. */
  read({ message, type }: StreamEvent): AgUiEvent[] {
    const blocks = isRecord(message) ? message["content"] : null
    if (!Array.isArray(blocks)) return []
    return blocks.filter(isRecord).flatMap((block) => {
      if (type === "user") return block["type"] === "tool_result" ? this.#result(block) : []
      if (type !== "assistant") return []
      if (block["type"] === "text") return this.#text(word(block["text"]))
      if (block["type"] === "thinking") return this.#thinking(word(block["thinking"]))
      return block["type"] === "tool_use" ? this.#call(block) : []
    })
  }

  /** The session's last word, when its stream never said it as words: only its `result` holds it. */
  concluded(answer: string): AgUiEvent[] {
    const said = trim(answer)
    const last = this.parts.findLast((part): part is TextPart => part.type === "text")
    return !said || (last && trim(last.content).endsWith(said)) ? [] : this.#text(said)
  }

  finished({ stopped = false } = {}): AgUiEvent[] {
    const over = { threadId: this.thread, runId: this.run, finishReason: stopped ? null : "stop" }
    return [...this.#unanswered(), this.#closed(), event("RUN_FINISHED", over)]
  }

  failed(message: string): AgUiEvent[] {
    return [...this.#unanswered(), this.#closed(), event("RUN_ERROR", { runId: this.run, message, error: { message } })]
  }

  /** Whether it has called an MCP tool of this name: `mcp__<server>__<tool>`. */
  called(tool: string): boolean {
    return this.parts.some((part) => part.type === "tool-call" && part.name.endsWith(`__${tool}`))
  }

  #opened(): AgUiEvent {
    return event("TEXT_MESSAGE_START", { messageId: this.message, role: "assistant" })
  }

  #closed(): AgUiEvent {
    return event("TEXT_MESSAGE_END", { messageId: this.message })
  }

  /** A call the turn ended on is said to have failed: left open, it would be drawn running for ever. */
  #unanswered(): AgUiEvent[] {
    const answered = new Set(this.parts.map((part) => (part.type === "tool-result" ? part.toolCallId : "")))
    const left = this.parts.flatMap((part) => (part.type === "tool-call" && !answered.has(part.id) ? [part.id] : []))
    return left.flatMap((id) => this.#result({ tool_use_id: id, content: UNANSWERED, is_error: true }))
  }

  #text(text: string): AgUiEvent[] {
    if (!trim(text)) return []
    const last = this.parts.at(-1)
    const follows = !this.#called && last?.type === "text"
    this.#called = false
    const said = (delta: string) => event("TEXT_MESSAGE_CONTENT", { messageId: this.message, delta })
    if (!follows) {
      this.parts.push({ type: "text", content: text })
      return [this.#opened(), said(text)]
    }
    // Two sentences with nothing done between them: one part, a paragraph apart.
    const delta = `\n\n${text}`
    last.content += delta
    return [said(delta)]
  }

  #thinking(text: string): AgUiEvent[] {
    if (!trim(text)) return []
    const messageId = newId("thinking")
    this.parts.push({ type: "thinking", content: text })
    this.#called = true
    return [
      event("REASONING_START", { messageId }),
      event("REASONING_MESSAGE_START", { messageId, role: "reasoning" }),
      event("REASONING_MESSAGE_CONTENT", { messageId, delta: text }),
      event("REASONING_MESSAGE_END", { messageId }),
      event("REASONING_END", { messageId }),
    ]
  }

  #call(block: Fields): AgUiEvent[] {
    const id = word(block["id"]) || newId("call")
    const name = word(block["name"]) || "tool"
    const input = isRecord(block["input"]) ? block["input"] : {}
    const metadata = { providerExecuted: true } as const
    const given = spelled(input)
    this.parts.push({ type: "tool-call", id, name, arguments: given, input, state: "input-complete", metadata })
    this.#called = true
    return [
      event("TOOL_CALL_START", { toolCallId: id, toolCallName: name, parentMessageId: this.message, metadata }),
      event("TOOL_CALL_ARGS", { toolCallId: id, delta: given }),
      event("TOOL_CALL_END", { toolCallId: id }),
    ]
  }

  #result(block: Fields): AgUiEvent[] {
    const toolCallId = word(block["tool_use_id"])
    // The answer to a call of a sub-agent, or of an earlier turn: nothing on the page to hang it under.
    if (!this.parts.some((part) => part.type === "tool-call" && part.id === toolCallId)) return []
    const content = shortened(resultText(block["content"]))
    const failed = Boolean(block["is_error"])
    this.parts.push({ type: "tool-result", toolCallId, content, state: failed ? "error" : "complete", ...(failed && { error: content }) })
    this.#called = true
    const said = { messageId: newId("result"), toolCallId, content, role: "tool", ...(failed && { state: "output-error" }) }
    return [event("TOOL_CALL_RESULT", said)]
  }
}

/** The whole conversation, as `useChat` holds it: what a page starts again from. */
export function snapshot(messages: readonly unknown[]): AgUiEvent {
  return event("MESSAGES_SNAPSHOT", { messages })
}

/** What a message says: TanStack AI sends `parts`, another client `content`, a string or blocks. */
export function userText({ content, parts }: Fields): string {
  const texts = (given: readonly unknown[], key: string) =>
    trim(given.filter(isRecord).filter((one) => one["type"] === "text").map((one) => word(one[key])).join("\n"))
  if (Array.isArray(parts)) return texts(parts, "content")
  return Array.isArray(content) ? texts(content, "text") : trim(word(content))
}

/** The message a run is asked to answer: the last one the user wrote. */
export function lastUser(messages: readonly unknown[]): Fields {
  const found = messages.filter(isRecord).findLast(({ role }) => role === "user")
  if (!found) throw new Invalid("a run needs a message from the user")
  return found
}
