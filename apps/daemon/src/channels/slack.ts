/**
 * Slack: the same conversation, where the team already is — `channels/slack.py`.
 *
 * Polled too: its other ways in want a public address or a socket held open. A question is
 * posted in the room and its **thread** is where the answer is expected, which is how two
 * tickets wait at once without their answers being confused.
 */

import { ChannelError, type Json, object, objects, request, word } from "@ponos/core/agent"
import { byCodePoint } from "@ponos/db"

import { Channel, type Incoming, type Reply } from "./channel.ts"
import { type Ask, remember, remembered } from "./memory.ts"

const API = "https://slack.com/api"
/** Anything longer is drawn as a file, which nobody opens on a phone. */
const LIMIT = 3000

const HINTS: ReadonlyMap<string, string> = new Map([
  ["not_in_channel", "the bot is not in that channel — /invite @your-bot"],
  ["channel_not_found", "no such channel id, or the bot cannot see it"],
  [
    "missing_scope",
    "the token lacks a scope — chat:write, and channels:history to read replies (channels:read to find a channel by its name)",
  ],
  ["invalid_auth", "the bot token was refused — it starts with xoxb-"],
])

export class Slack extends Channel {
  readonly name = "slack"
  /** A colleague's “ok” beside ours is not an approval of anything. */
  protected readonly fallback = false
  #id = ""

  async #call(method: string, { payload, query = {} }: { payload?: Json; query?: Record<string, string> } = {}): Promise<Json> {
    const asked = new URLSearchParams(Object.entries(query).filter(([, value]) => value))
    const headers = { Authorization: `Bearer ${this.token}` }
    const url = `${API}/${method}${asked.size > 0 ? `?${asked}` : ""}`
    const body = await request(this.wire, url, { headers, ...(payload && { payload }) })
    if (body["ok"]) return body
    const code = word(body["error"]) || "refused"
    const hint = HINTS.get(code)
    throw new ChannelError(`${code}${hint ? ` — ${hint}` : ""}`)
  }

  /**
   * The room's id, even when its name was given, which Slack would refuse as a room that does
   * not exist. Looked up once and remembered: an id outlives a renaming.
   */
  async #room(): Promise<string> {
    if (/^[CGD][A-Z0-9]+$/.test(this.where)) return this.where
    if (this.#id) return this.#id
    const name = this.where.replace(/^#+/, "").trim().toLowerCase()
    const { ids } = remembered(this.name)
    this.#id = ids[name] ?? (await this.#found(name))
    if (!ids[name]) remember(this.name, { ids: { ...ids, [name]: this.#id } })
    return this.#id
  }

  async #found(name: string): Promise<string> {
    let cursor = ""
    do {
      const query = { types: "public_channel,private_channel", exclude_archived: "true", limit: "1000", cursor }
      const { channels, response_metadata } = await this.#call("conversations.list", { query })
      const room = objects(channels).find((one) => word(one["name"]).toLowerCase() === name && one["id"])
      if (room) return word(room["id"])
      cursor = word(object(response_metadata)["next_cursor"])
    } while (cursor)
    throw new ChannelError(
      `channel_not_found — no channel named #${name} that the bot can see: put its channel ID (C…) in channel, or ` +
        "/invite the bot if it is private",
    )
  }

  /** A thread is counted from its first message, not from the last one. */
  protected override threadOf({ ref, thread }: Reply): string {
    return thread || ref
  }

  protected async post(text: string, thread = ""): Promise<string> {
    const payload = {
      channel: await this.#room(),
      text: Array.from(text).slice(0, LIMIT).join(""),
      unfurl_links: false,
      ...(thread && { thread_ts: thread }),
    }
    return word((await this.#call("chat.postMessage", { payload }))["ts"])
  }

  /**
   * What was said in the room, and under each question still open: a message in a thread only
   * shows up under its parent. A timestamp of theirs sorts, so one cursor serves both.
   */
  protected async fetch(cursor: string, asks: readonly Ask[]): Promise<{ incoming: Incoming[]; cursor: string }> {
    const query = { channel: await this.#room(), oldest: cursor, limit: "50" }
    const { messages } = await this.#call("conversations.history", { query })
    const incoming = objects(messages).flatMap((message) => this.#read(message, cursor))
    for (const { ref } of asks.filter((ask) => ask.ref)) {
      incoming.push(...(await this.#under(ref, query)).filter((found) => found.ref !== ref).map((found) => ({ ...found, thread: ref })))
    }
    incoming.sort((one, other) => byCodePoint(one.ref, other.ref))
    return { incoming, cursor: incoming.at(-1)?.ref ?? cursor }
  }

  async #under(ts: string, query: { channel: string; oldest: string; limit: string }): Promise<Incoming[]> {
    try {
      const { messages } = await this.#call("conversations.replies", { query: { ...query, ts } })
      return objects(messages).flatMap((message) => this.#read(message, query.oldest))
    } catch (error) {
      // A thread whose first message was deleted does not lose the others' answers.
      if (error instanceof ChannelError) return []
      throw error
    }
  }

  /** Nothing for our own posts, a join or a pin: a bot reading itself back is how a loop starts. */
  #read(message: Json, cursor: string): Incoming[] {
    const [user, ts, thread] = [word(message["user"]), word(message["ts"]), word(message["thread_ts"])]
    if (message["bot_id"] || message["subtype"] || !user) return []
    if (this.allowed.size > 0 && !this.allowed.has(user)) return []
    if (!ts || (cursor && ts <= cursor)) return []
    return [{ ref: ts, thread: thread === ts ? "" : thread, text: word(message["text"]), who: "", audio: "" }]
  }

  async check(): Promise<string> {
    const me = await this.#call("auth.test")
    const room = object((await this.#call("conversations.info", { query: { channel: await this.#room() } }))["channel"])
    const name = word(room["name"]) || this.where
    if (room["is_channel"] && !room["is_member"]) {
      throw new ChannelError(`not in #${name} — /invite @${word(me["user"]) || "your-bot"}`)
    }
    return `${word(me["user"]) || "bot"} on ${word(me["team"]) || "your workspace"} → #${name}`
  }
}
