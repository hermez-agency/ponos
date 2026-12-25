/**
 * Telegram: the two-minute channel — `channels/telegram.py`.
 *
 * Reading your replies costs one call to `getUpdates`: no public address, no webhook. **Only
 * the configured chat is read**: a bot's name is public, and anybody may write to it. In a
 * group everybody writes in the configured chat, and an answer wakes a ticket whose session
 * has every permission: `allowed_users` narrows it to named people.
 */

import { answered, ChannelError, type Json, object, objects, request, TELEGRAM_API, word } from "@ponos/core/agent"

import { Channel, type Incoming, type Reply } from "./channel.ts"

/** Past 4096 characters the whole call is refused: a long question would arrive as nothing. */
const LIMIT = 3900
/** What a bot may download; a voice message that long is not a ticket. */
const MOST_AUDIO = 20 * 1024 * 1024

export class Telegram extends Channel {
  readonly name = "telegram"
  protected readonly fallback = true

  async #call(method: string, payload: Json): Promise<unknown> {
    const { description, ok, result } = await request(this.wire, `${TELEGRAM_API}/bot${this.token}/${method}`, { payload })
    if (!ok) throw new ChannelError(word(description) || `${method} refused`)
    return result
  }

  protected async post(text: string, thread = ""): Promise<string> {
    const sent = await this.#call("sendMessage", {
      chat_id: this.where,
      text: Array.from(text).slice(0, LIMIT).join(""),
      disable_web_page_preview: true,
      // What lets an answer name its ticket by itself, a week later.
      ...(thread && { reply_to_message_id: /^\d+$/.test(thread) ? Number(thread) : thread }),
    })
    return word(object(sent)["message_id"])
  }

  /**
   * Asking for update N + 1 is what tells the service we are done with N; it keeps them a day,
   * so that a runner that was off overnight still finds yesterday's answer.
   */
  protected async fetch(cursor: string): Promise<{ incoming: Incoming[]; cursor: string }> {
    const from = /^\d+$/.test(cursor) ? Number(cursor) : null
    const said = await this.#call("getUpdates", {
      timeout: 0,
      allowed_updates: ["message"],
      ...(from !== null && { offset: from }),
    })
    const updates = objects(said)
    const highest = Math.max((from ?? 0) - 1, ...updates.map(({ update_id }) => Number(update_id) || 0))
    const incoming = updates.flatMap(({ message }) => this.#read(object(message)))
    return { incoming, cursor: highest >= 0 ? String(highest + 1) : cursor }
  }

  #read(message: Json): Incoming[] {
    const author = object(message["from"])
    if (word(object(message["chat"])["id"]) !== this.where || author["is_bot"]) return []
    if (this.allowed.size > 0 && !this.allowed.has(word(author["id"]))) return []
    const recorded = object(message["voice"] ?? message["audio"])
    return [
      {
        ref: word(message["message_id"]),
        thread: word(object(message["reply_to_message"])["message_id"]),
        text: word(message["text"]) || word(message["caption"]),
        who: word(author["first_name"]) || word(author["username"]),
        audio: word(recorded["file_id"]),
      },
    ]
  }

  /** One call names the path, a second serves it. */
  override async recording({ audio }: Reply): Promise<{ audio: Buffer; type: string }> {
    const path = word(object(await this.#call("getFile", { file_id: audio }))["file_path"])
    if (!path) throw new ChannelError("getFile named no file")
    const { body, status } = await answered(() =>
      this.wire.http.send("GET", `${TELEGRAM_API}/file/bot${this.token}/${path}`, { timeout: 30, limit: MOST_AUDIO }),
    )
    if (status >= 400) throw new ChannelError(`${status} the recording could not be downloaded`)
    return { audio: body, type: /\.og[ag]$/.test(path) ? "audio/ogg" : "" }
  }

  async check(): Promise<string> {
    const me = object(await this.#call("getMe", {}))
    const chat = object(await this.#call("getChat", { chat_id: this.where }))
    const name = word(chat["title"]) || word(chat["first_name"]) || word(chat["username"]) || this.where
    return `@${word(me["username"]) || "bot"} → ${name}`
  }
}
