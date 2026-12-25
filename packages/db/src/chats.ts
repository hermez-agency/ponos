/**
 * The conversations of the console, kept in `ponos.db` — `web/chats.py`.
 *
 * Each is a row, whole: its title, its model, its project, the session behind it and the
 * transcript the page draws. That one is a single JSON column searched with a `LIKE`: it is only
 * read to be drawn, and a row per message would make opening a conversation a join for nothing.
 * A database that cannot be read answers nothing rather than fail, as the other notes the
 * runner keeps for itself do: a console whose conversations cannot be listed still talks.
 */

import { flat, head, length, lines, trim, trimEnd } from "@ponos/core"
import { desc, eq, ne, or, sql, type SQLWrapper } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { list } from "./json.ts"
import { chats } from "./schema.ts"

export type Chat = typeof chats.$inferSelect

/** A `LIKE` on these very words, whatever they hold of its own signs. */
const holding = (column: SQLWrapper, pattern: string) =>
  sql`${column} LIKE ${pattern} ESCAPE '\\'`
const literal = (text: string): string => text.replace(/[\\%_]/g, "\\$&")

/** A title made of the first message is a label, not a quotation. */
const TITLE_LENGTH = 60

/** A title for a conversation, from what was first said in it. */
export function chatTitle(text: string): string {
  const line = flat(lines(text).find((one) => trim(one)) ?? "")
  return length(line) <= TITLE_LENGTH ? line : `${trimEnd(head(line, TITLE_LENGTH - 1))}…`
}

/** Write one conversation, whole; the first time creates it. */
export function saveChat(board: Database, chat: Omit<Chat, "updated" | "messages">, messages: readonly unknown[]): void {
  const { id, created, ...kept } = chat
  const said = { ...kept, updated: stamp(), messages: JSON.stringify(messages) }
  quietly(undefined, () =>
    board.write((orm) => void orm.insert(chats).values({ id, created, ...said }).onConflictDoUpdate({ target: chats.id, set: said }).run()),
  )
}

export function loadChat(board: Database, id: string): Chat | null {
  return quietly(null, () => board.read((orm) => orm.select().from(chats).where(eq(chats.id, id)).get()) ?? null)
}

/** The conversation spoken in last: the one a browser that follows none opens on. */
export function latestChat(board: Database): Chat | null {
  const latest = [desc(chats.updated), desc(sql`rowid`)]
  return quietly(null, () => board.read((orm) => orm.select().from(chats).orderBy(...latest).limit(1).get()) ?? null)
}

export function deleteChat(board: Database, id: string): void {
  quietly(undefined, () => board.write((orm) => void orm.delete(chats).where(eq(chats.id, id)).run()))
}

/** The models conversations were last run on, the latest first, each once. */
export function recentChatModels(board: Database, limit = 8): string[] {
  const models = () =>
    board.read((orm) =>
      orm
        .select({ model: chats.model })
        .from(chats)
        .where(ne(chats.model, ""))
        .groupBy(chats.model)
        .orderBy(desc(sql`MAX(${chats.updated})`))
        .limit(limit)
        .all(),
    )
  return quietly([], models).map(({ model }) => model)
}

/**
 * Every conversation, the latest first; those whose title, project or content mention `query`.
 * `matched` says where the words are: a title without them would otherwise look like a mistake.
 */
export function listChats(board: Database, query = "") {
  const asked = trim(query)
  const pattern = `%${literal(asked)}%`
  return quietly([], () =>
    board.read((orm) =>
      orm
        .select({
          id: chats.id,
          title: chats.title,
          model: chats.model,
          project: chats.project,
          turns: chats.turns,
          updated: chats.updated,
          created: chats.created,
          titled: holding(chats.title, pattern),
        })
        .from(chats)
        .where(asked ? or(holding(chats.title, pattern), holding(chats.project, pattern), holding(chats.messages, pattern)) : undefined)
        .orderBy(desc(chats.updated), desc(sql`rowid`))
        .all(),
    ),
  ).map(({ created, titled, updated, ...chat }) => ({
    ...chat,
    updated: updated || created,
    ...(asked && { matched: titled ? ("title" as const) : ("content" as const) }),
  }))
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

/** What was said in it, as it is kept; nothing when the column holds no list. */
export function chatMessages({ messages }: Pick<Chat, "messages">): Record<string, unknown>[] {
  return records(list(messages))
}

/** A conversation as text: who said what, and with `tools`, each call and what it answered in between. */
export function chatTranscript(chat: Chat, { tools = false } = {}): string {
  const { id, model, project, title, updated } = chat
  const said = [
    `# ${title || "Untitled conversation"}`,
    `id: ${id} · project: ${project || "-"} · model: ${model || "default"} · updated: ${updated}`,
  ]
  for (const message of chatMessages(chat)) {
    const attached = records(message["attachments"]).map(({ name }) => written(name))
    const files = attached.length > 0 ? `[files: ${attached.join(", ")}]` : ""
    const text = [trim(written(message["text"])), files].filter(Boolean).join("\n")
    for (const { arguments: asked, content, name, type } of tools ? records(message["parts"]) : []) {
      if (type === "tool-call") said.push("", `  → ${written(name) || "tool"} ${written(asked)}`)
      else if (type === "tool-result") said.push("", `  ← ${trim(written(content))}`)
    }
    const role = written(message["role"])
    if (text) said.push("", `## ${WHO[role] ?? role} · ${written(message["at"])}`, "", text)
  }
  return said.join("\n")
}
