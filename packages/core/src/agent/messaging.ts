/**
 * One call to a messaging service, and the chats of a Telegram bot.
 *
 * Apart from the channels, which are the daemon's: the first connection of the console pairs a
 * bot while its token is still in front of you, and `ponos notify --pair` does it later.
 */

import { type Http, Unanswered } from "./http.ts"

export const TELEGRAM_API = "https://api.telegram.org"
/** In seconds. */
const TIMEOUT = 20

/** The service refused, or could not be reached. */
export class ChannelError extends Error {}

/** What a channel sends through; what leaves carries no key of the vault. */
export interface Wire {
  http: Pick<Http, "send">
  mask: (text: string) => string
}

export type Json = Record<string, unknown>
export const object = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {}
export const objects = (value: unknown): Json[] => (Array.isArray(value) ? value.map(object) : [])
/** An id is a number on one service and a word on the other. */
export const word = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value) : "")

function maskedDeep(value: unknown, mask: Wire["mask"]): unknown {
  if (typeof value === "string") return mask(value)
  if (Array.isArray(value)) return value.map((one) => maskedDeep(one, mask))
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, maskedDeep(one, mask)]))
}

/** One JSON call. A refusal says the service's own sentence, which is the whole diagnosis. */
export async function request(
  { http, mask }: Wire,
  url: string,
  { headers = {}, payload }: { headers?: Record<string, string>; payload?: Json } = {},
): Promise<Json> {
  const { body, status } = await answered(() =>
    http.send(payload ? "POST" : "GET", url, {
      headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
      ...(payload && { body: JSON.stringify(maskedDeep(payload, mask)) }),
      timeout: TIMEOUT,
    }),
  )
  const said = body.toString()
  if (status >= 400) {
    const { description } = object(parsed(said))
    throw new ChannelError(`${status} ${word(description) || said.slice(0, 400)}`)
  }
  const read = parsed(said || "{}")
  if (read === undefined) throw new ChannelError("the answer was not JSON")
  return object(read)
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export async function answered<T>(asking: () => Promise<T>): Promise<T> {
  try {
    return await asking()
  } catch (error) {
    if (error instanceof Unanswered) throw new ChannelError(error.message)
    throw error
  }
}

/**
 * Who has written to this bot lately: a chat's id is nothing anybody knows by heart. The
 * updates are not consumed, so that pairing twice still sees the message.
 */
export async function telegramChats(wire: Wire, token: string): Promise<{ id: string; name: string }[]> {
  const { description, ok, result } = await request(wire, `${TELEGRAM_API}/bot${token}/getUpdates`, { payload: { timeout: 0 } })
  if (!ok) throw new ChannelError(word(description) || "getUpdates refused")
  const found = new Map<string, string>()
  for (const { message } of objects(result)) {
    const chat = object(object(message)["chat"])
    const id = word(chat["id"])
    const person = [chat["first_name"], chat["last_name"]].map(word).filter(Boolean).join(" ")
    if (id) found.set(id, word(chat["title"]) || person || word(chat["username"]) || "chat")
  }
  return [...found].map(([id, name]) => ({ id, name })).toSorted((one, other) => (one.id < other.id ? -1 : 1))
}
