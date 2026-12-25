/**
 * What a route is given and what it answers: the parameters and the bodies checked, the
 * answers masked, the failures given the status the page reads them by — the first half of
 * `web/routes.py`.
 *
 * A route file names its handlers through `answered`, and validates, calls and answers,
 * nothing more. The page's errors are `{"error": …}`, whoever refused.
 */

import { Invalid, lines, trim, UnknownProject } from "@ponos/core"
import { ConfigError } from "@ponos/core/agent"
import {
  AccountRefused,
  FileRefused,
  FileTooLarge,
  InvitationSpent,
  isDatabaseFailure,
  maskedPath,
  MemoryRefused,
  NoSuchAccount,
  NoSuchClient,
  NoSuchEntry,
  NoSuchFile,
  NoSuchSkill,
  NotFound,
  resolveTicket,
  SkillRefused,
  StoreError,
  TransferError,
} from "@ponos/db"
import { z } from "zod"

import type { Asking } from "./asking.ts"
import type { PonosConsole } from "./console.ts"
import { onBehalf } from "./origin.ts"
import { pagePolicy } from "./policy.ts"

/** Bodies are small, a ticket, a message, a command: anything larger is a mistake. */
export const MAX_BODY = 256 * 1024
const TOO_LARGE =
  "this request is too large for the console: send files as attachments, not inside the message"

/** A refusal a route takes itself, with its status. */
export class Refusal extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** What is asked for is not there. */
export class NotThere extends Refusal {
  constructor(message: string) {
    super(404, message)
  }
}

// -- answering ----------------------------------------------------------------

/** The API's JSON, which no value of the vault goes through. */
export function json(console: PonosConsole, payload: unknown, status = 200): Response {
  return Response.json(console.vault.masking.masked(payload), { status })
}

export function refused(status: number, message: string): Response {
  return Response.json({ error: message }, { status })
}

/** Refused unseen: this address got the door wrong too often, too recently. */
export function tooMany(wait: number): Response {
  const seconds = waited(wait)
  const answer = refused(429, `too many attempts — try again in ${seconds} s`)
  answer.headers.set("Retry-After", String(seconds))
  return answer
}

export function waited(wait: number): number {
  return Math.max(1, Math.ceil(wait))
}

export function html(page: string, status = 200, headers: Readonly<Record<string, string>> = {}): Response {
  const policy = { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": pagePolicy(page) }
  return new Response(page, { status, headers: { ...policy, ...headers } })
}

export function redirect(status: 302 | 303, location: string, cookie = ""): Response {
  const type = { "Content-Type": "text/plain; charset=utf-8" }
  return new Response("", { status, headers: { ...type, Location: location, ...(cookie && { "Set-Cookie": cookie }) } })
}

/** What a write that opens the console answers: the cookie of the way in, beside its JSON. */
export function withCookie(answer: Response, cookie: string): Response {
  answer.headers.set("Set-Cookie", cookie)
  return answer
}

const NOT_THERE = [NotFound, NoSuchAccount, NoSuchClient, NoSuchEntry, NoSuchFile, NoSuchSkill]
const REFUSED = [Invalid, ConfigError, AccountRefused, FileRefused, MemoryRefused, SkillRefused, TransferError]

/** What a form reads under the field it is about. */
export function violation(field: string, message: string) {
  return { propertyPath: field, message }
}

/** The status of what a route threw, and what is said of it; null when nobody foresaw it. */
function statusOf(error: Error): number | null {
  if (error instanceof Refusal) return error.status
  if (NOT_THERE.some((kind) => error instanceof kind)) return 404
  if (error instanceof FileTooLarge) return 413
  if (REFUSED.some((kind) => error instanceof kind)) return 400
  if (error instanceof InvitationSpent) return 403
  // The request was understood; the project it names is nobody's.
  if (error instanceof UnknownProject || error.cause instanceof UnknownProject) return 422
  return null
}

function failure(console: PonosConsole, request: Request, thrown: unknown): Response {
  const error = thrown instanceof Error ? thrown : new Error(String(thrown))
  const status = statusOf(error)
  const field = error instanceof Invalid ? error.field : ""
  const about = field && { violations: [violation(field, error.message)] }
  if (status !== null) return json(console, { error: error.message, ...about }, status)
  const said = lines(error.message)[0] ?? ""
  if (error instanceof StoreError) return json(console, { error: `the board: ${said}` }, 502)
  // A 500 leaves its trace in the journal, which one line of JSON does not carry.
  console.journal(`${request.method} ${maskedPath(new URL(request.url).pathname)} failed`, error)
  return json(console, { error: isDatabaseFailure(error) ? "the database could not be read" : said }, 500)
}

// -- the routes ---------------------------------------------------------------

/** What the guard leaves with a request it let through. */
export interface Let {
  console: PonosConsole
  asking: Asking
}

/** One request as a handler reads it. */
export class Call {
  readonly console: PonosConsole
  readonly asking: Asking
  readonly request: Request
  readonly #params: Readonly<Record<string, string | undefined>>

  constructor({ console, asking }: Let, request: Request, params: Readonly<Record<string, string | undefined>>) {
    this.console = console
    this.asking = asking
    this.request = request
    this.#params = params
  }

  /** A segment of the path. One that is not of that shape is no route at all, rather than a bad argument. */
  param(name: string, shape = /[^/]+/): string {
    const given = this.#params[name] ?? ""
    if (!new RegExp(`^(?:${shape.source})$`, shape.flags).test(given)) throw noSuchRoute(this.request)
    return given
  }

  /**
   * A ticket as a person names it: `PON-142`, the eight last characters, or its id — handed
   * over as the id. A reference no ticket answers to is left as it was.
   */
  ticket(): string {
    const given = this.param("ticket", TICKET)
    return resolveTicket(this.console.board, given)?.id ?? given
  }

  /** A whole number of the path. */
  id(name: string): number {
    return wholeNumber(name, this.param(name))
  }

  /** The name what is written for this request is signed with: alone, it could be nobody else. */
  signed(): string {
    const { account } = this.asking
    return account && this.console.accounts.shared() ? account.name : ""
  }

  /** Write down, in the ticket's audit, what this request just did to it. */
  done(ticket: string, action: string, detail = ""): void {
    this.console.accounts.record(ticket, this.asking.account, action, detail)
  }

  /** A parameter of the query; the last one wins, as in every form. */
  query(name: string): string {
    return this.asking.url.searchParams.getAll(name).at(-1) ?? ""
  }

  /** Whether the query turns this on, as a form says it; off when it is not there. */
  flag(name: string): boolean {
    const read = flag(false).safeParse(this.query(name) || undefined)
    if (!read.success) throw new Refusal(400, `${name}: Input should be a valid boolean, unable to interpret input`)
    return read.data
  }

  /** A whole number of the query, `otherwise` when it is not there. */
  number(name: string, otherwise: number): number {
    const all = this.asking.url.searchParams.getAll(name)
    return all.length > 0 ? wholeNumber(name, this.query(name)) : otherwise
  }

  /** The body as the route reads it: JSON whatever its label, and nothing at all an empty object. */
  async body<Shape extends z.ZodType>(shape: Shape, most = MAX_BODY): Promise<z.output<Shape>> {
    const sent = await bodyOf(this.request, most)
    if (sent === null) throw new Refusal(413, TOO_LARGE)
    let given: unknown
    try {
      given = sent ? JSON.parse(sent) : {}
    } catch {
      throw new Refusal(400, "the body is not JSON")
    }
    const read = shape.safeParse(given ?? {})
    if (read.success) return read.data
    const [problem] = read.error.issues
    const where = problem?.path.join(".") ?? ""
    const said = problem?.message ?? "invalid request"
    throw new Refusal(400, where ? `${where}: ${said}` : said)
  }

  json(payload: unknown, status = 200): Response {
    return json(this.console, payload, status)
  }
}

/** A page, with or without its dashes. */
export const PAGE = /[0-9a-fA-F-]{32,36}/
const TICKET = /[0-9a-fA-F-]{32,36}|[A-Za-z][A-Za-z0-9]*-[0-9]+|[0-9a-fA-F]{8}/

/** Fields read one by one, and anything else in the body tolerated. */
export const FIELDS = z.record(z.string(), z.unknown(), "Input should be a valid dictionary")

const NO_TEXT = "Input should be a valid string"

/** A field as text, whatever it came as. */
export function text(value: unknown): string {
  if (typeof value === "string") return value
  return typeof value === "number" || typeof value === "boolean" ? String(value) : ""
}

/** The same, left alone when it is not there. */
export function optionalText() {
  return z.preprocess((value) => (typeof value === "number" ? String(value) : value), z.string(NO_TEXT).nullish())
}

/** A field declared as a list of texts. */
export const TEXTS = z.array(z.string(NO_TEXT), "Input should be a valid list")

/** The tickets another waits for: a list, or one line with commas. */
export const TICKETS = z.union([TEXTS, z.string(NO_TEXT)]).default([])

/** A field that is on or off, as JSON says it or as a form does. */
export const flag = (otherwise: boolean) => onOrOff(z.boolean(NO_BOOLEAN).default(otherwise))
/** The same, refused when it is not said. */
export const boolean = () => onOrOff(z.boolean(NO_BOOLEAN))

const NO_BOOLEAN = {
  error: ({ input }: { input?: unknown }) => {
    if (input === undefined) return "Field required"
    return `Input should be a valid boolean${typeof input === "string" ? ", unable to interpret input" : ""}`
  },
}

function onOrOff<Shape extends z.ZodType>(shape: Shape) {
  const said = new Map<unknown, boolean>([
    ...["true", "1", "on", "yes", "y", "t", 1].map((word) => [word, true] as const),
    ...["false", "0", "off", "no", "n", "f", 0].map((word) => [word, false] as const),
  ])
  return z.preprocess((value) => said.get(typeof value === "string" ? value.toLowerCase() : value) ?? value, shape)
}

/** A field declared as text: a number is one too, anything else is refused. */
export function textField(otherwise: string) {
  const written = z.string(NO_TEXT).default(otherwise)
  return z.preprocess((value) => (typeof value === "number" ? String(value) : value), written)
}

const NO_NUMBER = "Input should be a valid integer, unable to parse string as an integer"
const isWhole = (given: string) => /^[+-]?\d+$/.test(trim(given))

export function wholeNumber(name: string, given: string): number {
  if (isWhole(given)) return Number(given)
  throw new Refusal(400, `${name}: ${NO_NUMBER}`)
}

const numbered = (value: unknown) => (typeof value === "string" && trim(value) && !Number.isNaN(Number(value)) ? Number(value) : value)

/** A field declared as a number, as JSON says it or as text. */
export function decimal(otherwise: number) {
  const no = "Input should be a valid number"
  const error = ({ input }: { input?: unknown }) => (typeof input === "string" ? `${no}, unable to parse string as a number` : no)
  return z.preprocess(numbered, z.number({ error }).default(otherwise))
}

/** A field declared as a whole number, as JSON says it or as text. */
export function integer() {
  return z.union([z.int(), z.string().refine(isWhole).transform(Number)], NO_NUMBER)
}

function noSuchRoute(request: Request): NotThere {
  return new NotThere(`no such route: ${decodeURIComponent(new URL(request.url).pathname)}`)
}

/** The body of a request, null when it is larger than `most`. */
export async function bodyOf(request: Request, most = MAX_BODY): Promise<string | null> {
  const bytes = await bytesOf(request, most)
  return bytes && new TextDecoder().decode(bytes)
}

export async function bytesOf(request: Request, most = MAX_BODY): Promise<Buffer | null> {
  if (Number(request.headers.get("Content-Length") ?? 0) > most) return null
  const chunks: Uint8Array[] = []
  let size = 0
  // Counted as it comes too: a length may lie, or not be said.
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > most) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

type Handler = (call: Call) => Response | Promise<Response>
/** What any method an address does not take comes to. */
const none: Handler = ({ request }) => {
  throw noSuchRoute(request)
}
type Method = "GET" | "POST" | "PUT" | "DELETE"

/** What Start hands a server route. */
interface Served {
  request: Request
  params: unknown
  context: Let | undefined
}

/**
 * The handlers of one address: their failures answered, and any other method no route at
 * all — without it, Start would draw a page for one.
 */
export function answered(handlers: Partial<Record<Method, Handler>>) {
  const served =
    (handler: Handler) =>
    async ({ request, params, context }: Served): Promise<Response> => {
      // Only `vite dev`, which has no console behind it.
      if (!context) return refused(503, "no console is open behind this server")
      try {
        const call = new Call(context, request, { ...(params as Record<string, string>) })
        return await onBehalf(request, () => handler(call))
      } catch (error) {
        return failure(context.console, request, error)
      }
    }
  return { ANY: served(none), ...Object.fromEntries(Object.entries(handlers).map(([method, one]) => [method, served(one)])) }
}
