/**
 * Where the runner reaches you, and where you answer it from — `channels/__init__.py`.
 *
 * A run happens while you are elsewhere, so the runner also talks to a messaging app, and a
 * message you answer is an answer to the ticket. Both services are polled: no public address,
 * no webhook, nothing but a token.
 *
 * Everything fails quietly: a token that expired, a room the bot was removed from, a network
 * that is down are no reason for a ticket to fail. The comment stays the record.
 */

import { stamp } from "@ponos/db"

import { type Http, Unanswered } from "../http.ts"
import { type Ask, remember, remembered } from "./memory.ts"

/** The service refused, or could not be reached. */
export class ChannelError extends Error {}

/** What a channel sends through; what leaves carries no key of the vault. */
export interface Wire {
  http: Pick<Http, "send">
  mask: (text: string) => string
}

/** One message read from a channel, before it is known what it answers. */
export interface Incoming {
  /** The message itself, and the question it hangs under. */
  ref: string
  thread: string
  text: string
  who: string
  /** A recording that came with it, as the service names it. */
  audio: string
}

export interface Reply extends Incoming {
  /** What it answers; "" when it answers nothing. */
  ticket: string
  title: string
}

export interface Settings {
  token: string
  /** The chat, or the room. */
  where: string
  /** Who may answer, by the service's own ids; none is anybody who can write where it is read. */
  allowed: ReadonlySet<string>
  /** Where a `/ticket` that names no project goes; "" asks which. */
  defaultProject: string
}

/** How many questions are remembered: a reply arriving tomorrow still knows its ticket. */
const ASKS = 10
const TIMEOUT = 20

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

/** Send a message, remember what it was about, read what came back. Each service gives the two ends. */
export abstract class Channel {
  abstract readonly name: string
  /**
   * May a message that threads nothing and names nothing answer the last question asked? In a
   * private chat everything is addressed to the runner; in a shared room it is not.
   */
  protected abstract readonly fallback: boolean
  readonly allowed: ReadonlySet<string>
  readonly defaultProject: string
  protected readonly wire: Wire
  protected readonly token: string
  protected readonly where: string

  constructor(wire: Wire, { allowed, defaultProject, token, where }: Settings) {
    this.wire = wire
    this.token = token
    this.where = where.trim()
    this.allowed = allowed
    this.defaultProject = defaultProject
  }

  /** Post it, under a message when there is one; the reference of what was posted. */
  protected abstract post(text: string, thread?: string): Promise<string>
  /** What was written since the cursor, and the cursor of the next time. */
  protected abstract fetch(cursor: string, asks: readonly Ask[]): Promise<{ incoming: Incoming[]; cursor: string }>
  /**
   * Who the runner speaks as, and where; throws saying why not. A revoked token looks exactly
   * like a good configuration until the first question goes unanswered.
   */
  abstract check(): Promise<string>

  /** What a recording says in bytes; only one service has any to give. */
  recording(_reply: Reply): Promise<{ audio: Buffer; type: string }> {
    return Promise.reject(new ChannelError("this channel carries no recordings"))
  }

  /** The message an acknowledgement hangs off: the one that carried the answer. */
  protected threadOf({ ref }: Reply): string {
    return ref
  }

  /** Whether the service took it. */
  async send(text: string, { ask = false, ticket = "", title = "" } = {}): Promise<boolean> {
    let ref: string
    try {
      ref = await this.post(text)
    } catch (error) {
      return refusedQuietly(error)
    }
    if (ask && ticket) {
      const asks = [...remembered(this.name).asks, { ref, ticket, title, at: stamp() }]
      remember(this.name, { asks: asks.slice(-ASKS) })
    }
    return true
  }

  /** Say where an answer landed: on a phone it looks otherwise like one nobody read. */
  async acknowledge(reply: Reply, text: string): Promise<boolean> {
    try {
      await this.post(text, this.threadOf(reply))
      return true
    } catch (error) {
      return refusedQuietly(error)
    }
  }

  async collect(): Promise<Reply[]> {
    const { asks, cursor: from, listening } = remembered(this.name)
    const { cursor, incoming } = await this.fetch(from, asks)
    remember(this.name, { listening: true, ...(cursor && { cursor }) })
    // The first look only says where “now” is: what was written before is a conversation, not a
    // queue of answers. A flag of its own, since a look that finds nothing has no cursor.
    if (!listening) return []
    return incoming
      .filter(({ text }) => text.trim())
      .map((message) => {
        const { ticket, title } = this.#asked(message, asks) ?? { ticket: "", title: "" }
        return { ...message, ticket, title }
      })
  }

  /**
   * The question a message answers: the one it is a reply to, else the ticket it names, else the
   * last one asked, which is what “oui” means thirty seconds after the phone buzzed.
   */
  #asked({ text, thread }: Incoming, asks: readonly Ask[]): Ask | undefined {
    const threaded = thread ? asks.findLast(({ ref }) => ref === thread) : undefined
    if (threaded) return threaded
    const haystack = text.toLowerCase().replace(/[^a-z0-9]/g, "")
    const named = asks.findLast(({ ticket }) => {
      const id = ticket.replaceAll("-", "").toLowerCase()
      return id !== "" && haystack.includes(id.slice(-8))
    })
    return named ?? (this.fallback ? asks.at(-1) : undefined)
  }
}

function refusedQuietly(error: unknown): false {
  if (error instanceof ChannelError) return false
  throw error
}
