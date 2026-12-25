/**
 * Every request Ponos sends, and what it does when one goes unanswered — `http.py`.
 *
 * **What may be sent again.** A request refused before anything was done — a 429, a
 * connection that never opened — is always worth another try. One that may have been carried
 * out — a 5xx, an answer cut while it was read — only when doing it twice is doing it once: a
 * read, or a write that sets a value. What *adds* something is not replayed: the second copy
 * is a duplicate somebody deletes by hand. The method says which; a service whose reads are
 * spelt as POST says so itself, by `replayable`.
 *
 * **What comes back is an `Answer`**, whatever its status: what a 404 means is the caller's
 * business. No answer at all is `Unanswered`. Neither ever quotes a header or an address:
 * that is where the tokens are.
 */

import { setGlobalProxyFromEnv, STATUS_CODES } from "node:http"
import { setTimeout as sleep } from "node:timers/promises"
import { getCACertificates, setDefaultCACertificates } from "node:tls"

export const USER_AGENT = "ponos"
/** In seconds: how long a service may say nothing, not how long an answer may take. */
const TIMEOUT = 30
const ATTEMPTS = 4
/** Past this, a `Retry-After` is no pause: it is the service saying “not today”. */
const LONGEST_WAIT = 60
const UNAVAILABLE = [500, 502, 503, 504]

/** No answer to go by. */
export class Unanswered extends Error {
  /** The service was never reached: its name, or the connection, failed. */
  readonly offline: boolean

  constructor(message: string, { offline = false, cause }: { offline?: boolean; cause?: unknown } = {}) {
    super(message, { cause })
    this.name = "Unanswered"
    this.offline = offline
  }
}

export class Answer {
  readonly status: number
  readonly headers: Headers
  readonly body: Buffer

  constructor(status: number, headers: Headers, body: Buffer) {
    this.status = status
    this.headers = headers
    this.body = body
  }

  get reason(): string {
    return STATUS_CODES[this.status] ?? ""
  }

  /** The content type without its parameters; `text/plain` when unsaid. */
  get kind(): string {
    const [declared = ""] = (this.headers.get("content-type") || "text/plain").split(";")
    return declared.trim().toLowerCase()
  }

  /** What the body says as JSON; undefined when it says none. */
  json(): unknown {
    try {
      return JSON.parse(this.body.toString())
    } catch {
      return undefined
    }
  }
}

export interface Sending {
  headers?: Readonly<Record<string, string>>
  body?: string | Uint8Array<ArrayBuffer>
  timeout?: number
  /** Whether sending it twice is sending it once, when the method does not say. */
  replayable?: boolean
  attempts?: number
  /** Stop reading one chunk past this many bytes: the caller sees it is too long without holding it all. */
  limit?: number
}

export type Fetch = (request: Request) => Promise<Response>

let ready = false

/**
 * Node's own `fetch`, given what `urllib` had without asking: the certificates of the
 * machine, so that a company's authority installed on it opens the same doors, and its proxy.
 */
const machineFetch: Fetch = (request) => {
  if (!ready) {
    setDefaultCACertificates([...new Set([...getCACertificates("default"), ...getCACertificates("system")])])
    setGlobalProxyFromEnv()
    ready = true
  }
  return fetch(request)
}

const isIdempotent = (method: string): boolean => ["GET", "HEAD", "OPTIONS", "PUT", "DELETE"].includes(method)

/** What a refusal asks us to wait, in seconds: bounded, and 0 when unsaid. */
function retryAfter(headers: Headers): number {
  const asked = Number(headers.get("retry-after") ?? "")
  return Number.isNaN(asked) ? 0 : Math.min(asked, LONGEST_WAIT)
}

/** The service said nothing for as long as it is given. */
class Silent extends Error {
  readonly code = "ETIMEDOUT"
}

interface SystemError {
  code: string
  syscall: string
  errors: readonly unknown[]
}

function systemError(error: unknown): SystemError {
  const held = typeof error === "object" && error !== null ? error : {}
  const { code, syscall, errors } = held as Record<string, unknown>
  return {
    code: typeof code === "string" ? code : "",
    syscall: typeof syscall === "string" ? syscall : "",
    errors: Array.isArray(errors) ? errors : [],
  }
}

/** A connection that never opened: no name, nobody listening, or a certificate refused. */
function neverOpened(cause: unknown): boolean {
  const { code, syscall, errors } = systemError(cause)
  // One host, several addresses, each refused.
  if (errors.length > 0) return errors.every(neverOpened)
  return ["connect", "getaddrinfo"].includes(syscall) || /^UND_ERR_CONNECT_TIMEOUT$|CERT|^UNABLE_TO_/.test(code)
}

/** The error at the bottom: `fetch` says “fetch failed”, and keeps why in its cause. */
function bottom(error: unknown): unknown {
  return error instanceof Error && error.cause !== undefined ? bottom(error.cause) : error
}

function spoken(cause: unknown): string {
  const { code } = systemError(cause)
  const message = (cause instanceof Error ? cause.message : String(cause)).trim()
  return code && !message.includes(code) ? [code, message].filter(Boolean).join(": ") : message
}

/** What the request is, checked before it leaves: a malformed one is no more valid the second time. */
function requestOf(method: string, url: string, { headers = {}, body }: Sending): Request {
  if (!/^https?:$/.test(URL.parse(url)?.protocol ?? "")) throw new Unanswered("the address is no http(s) address")
  const asked = { method, headers: { "User-Agent": USER_AGENT, ...headers } }
  try {
    return new Request(url, { ...asked, ...(body !== undefined && { body }) })
  } catch {
    // What refused it quotes the header, or the password of the address.
    throw new Unanswered("the request is malformed: its address, a header or its body")
  }
}

/** What a test puts in the place of the network and of the time that passes. */
export interface HttpOptions {
  fetch?: Fetch
  pause?: (seconds: number) => Promise<void>
}

export class Http {
  readonly #fetch: Fetch
  readonly #pause: (seconds: number) => Promise<void>

  constructor({ fetch = machineFetch, pause = (seconds) => sleep(seconds * 1000) }: HttpOptions = {}) {
    this.#fetch = fetch
    this.#pause = pause
  }

  /** One attempt, given up on once the service has been silent for its time. */
  async #once(request: Request, { timeout = TIMEOUT, limit = Infinity }: Sending): Promise<Answer> {
    const giveUp = new AbortController()
    const late = setTimeout(() => giveUp.abort(new Silent(`no answer in ${timeout}s`)), timeout * 1000)
    try {
      const response = await this.#fetch(new Request(request, { signal: giveUp.signal }))
      late.refresh()
      const chunks: Uint8Array[] = []
      let size = 0
      for await (const chunk of response.body ?? []) {
        late.refresh()
        chunks.push(chunk)
        size += chunk.length
        if (size > limit) break
      }
      return new Answer(response.status, response.headers, Buffer.concat(chunks))
    } finally {
      clearTimeout(late)
    }
  }

  /** One request, asked again as the policy says: the last answer, or `Unanswered`. */
  async send(method: string, url: string, sending: Sending = {}): Promise<Answer> {
    const { replayable = isIdempotent(method.toUpperCase()), attempts = ATTEMPTS } = sending
    const request = requestOf(method.toUpperCase(), url, sending)
    for (let attempt = 1; ; attempt += 1) {
      let wait = 1.5 * attempt
      try {
        const answer = await this.#once(request.clone(), sending)
        const again = answer.status === 429 || (replayable && UNAVAILABLE.includes(answer.status))
        if (!again || attempt >= attempts) return answer
        if (answer.status === 429) wait = Math.max(wait, retryAfter(answer.headers))
      } catch (error) {
        const cause = bottom(error)
        const offline = neverOpened(cause)
        // A body that broke off on its way out never was a request either.
        const unsent = offline || systemError(cause).syscall === "write"
        if (!unsent && !replayable) {
          throw new Unanswered(`${spoken(cause)} — not retried, it may have been applied`, { cause })
        }
        if (attempt >= attempts) {
          throw new Unanswered(`${spoken(cause)} (gave up after ${attempts} attempts)`, { offline, cause })
        }
      }
      await this.#pause(wait)
    }
  }
}
