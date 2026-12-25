/**
 * The conversations of the console, read back — the half of `web/chats.py` a terminal needs.
 *
 * Each is a row, whole: its title, its model, its project and the transcript the page draws, in
 * one JSON column searched with a `LIKE`. A database that cannot be read answers nothing
 * rather than fail, as the other notes the runner keeps for itself do.
 */

import { trim } from "@ponos/core"
import { desc, eq, or, sql, type SQLWrapper } from "drizzle-orm"

import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { chats } from "./schema.ts"

export type Chat = typeof chats.$inferSelect

/** A `LIKE` on these very words, whatever they hold of its own signs. */
const holding = (column: SQLWrapper, pattern: string) =>
  sql`${column} LIKE ${pattern} ESCAPE '\\'`
const literal = (text: string): string => text.replace(/[\\%_]/g, "\\$&")

/** Every conversation, the latest first; those whose title, project or content mention `query`. */
export function listChats(board: Database, query = "") {
  const asked = trim(query)
  const pattern = `%${literal(asked)}%`
  return quietly([], () =>
    board.read((orm) =>
      orm
        .select({ id: chats.id, title: chats.title, project: chats.project, updated: chats.updated, created: chats.created })
        .from(chats)
        .where(asked ? or(holding(chats.title, pattern), holding(chats.project, pattern), holding(chats.messages, pattern)) : undefined)
        .orderBy(desc(chats.updated), desc(sql`rowid`))
        .all(),
    ),
  ).map(({ created, updated, ...chat }) => ({ ...chat, updated: updated || created }))
}

/** Shorter, the start of an identifier would name whichever was listed first. */
const PREFIX = 4

/** The conversation an identifier names, whole or by its first digits; `several`, when they name more than one. */
export function findChat(board: Database, given: string): { chat: Chat | null; several: string[] } {
  const asked = trim(given).toLowerCase()
  const whole = quietly(undefined, () => board.read((orm) => orm.select().from(chats).where(eq(chats.id, asked)).get()))
  if (whole || Array.from(asked).length < PREFIX) return { chat: whole ?? null, several: [] }
  const found = quietly([], () =>
    board.read((orm) =>
      orm
        .select()
        .from(chats)
        .where(holding(chats.id, `${literal(asked)}%`))
        .orderBy(desc(chats.updated))
        .all(),
    ),
  )
  const [only, another] = found
  return only && !another ? { chat: only, several: [] } : { chat: null, several: found.map(({ id }) => id) }
}

const WHO: Readonly<Record<string, string>> = {
  you: "User",
  workspace: "Assistant",
  error: "Error",
  stopped: "Assistant (stopped)",
}

/** The objects of a list; none when it is no list. */
function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.filter((one): one is Record<string, unknown> => typeof one === "object" && one !== null && !Array.isArray(one))
}

/** A value of the transcript as text: a string as it is, nothing for none. */
function written(value: unknown): string {
  if (typeof value === "string") return value
  return value === undefined || value === null ? "" : JSON.stringify(value)
}

function messagesOf({ messages }: Chat): Record<string, unknown>[] {
  try {
    return records(JSON.parse(messages || "[]"))
  } catch {
    return []
  }
}

/** A conversation as text: who said what, and with `tools`, each call and what it answered in between. */
export function chatTranscript(chat: Chat, { tools = false } = {}): string {
  const { id, model, project, title, updated } = chat
  const lines = [
    `# ${title || "Untitled conversation"}`,
    `id: ${id} · project: ${project || "-"} · model: ${model || "default"} · updated: ${updated}`,
  ]
  for (const message of messagesOf(chat)) {
    const attached = records(message["attachments"]).map(({ name }) => written(name))
    const files = attached.length > 0 ? `[files: ${attached.join(", ")}]` : ""
    const text = [trim(written(message["text"])), files].filter(Boolean).join("\n")
    for (const { arguments: asked, content, name, type } of tools ? records(message["parts"]) : []) {
      if (type === "tool-call") lines.push("", `  → ${written(name) || "tool"} ${written(asked)}`)
      else if (type === "tool-result") lines.push("", `  ← ${trim(written(content))}`)
    }
    const role = written(message["role"])
    if (text) lines.push("", `## ${WHO[role] ?? role} · ${written(message["at"])}`, "", text)
  }
  return lines.join("\n")
}
