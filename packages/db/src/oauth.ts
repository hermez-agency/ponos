/**
 * Who may talk to the MCP server, and with which of its two keys — `oauth.py`.
 *
 * The console's own way in opens everything; the MCP server gets keys of its own: one that
 * reads, one that also writes, each handed to one client and taken back from it alone.
 *
 * **OAuth 2.1, because that is what a remote connector speaks**: dynamic registration
 * (RFC 7591), the `code` grant with PKCE `S256`, and refresh tokens that turn over at each
 * use — one that comes back after it turned over takes its whole client with it, since
 * somebody else has used it.
 *
 * **Registering is open, and worth nothing on its own**: the consent page is the lock.
 *
 * **Nothing secret is stored as itself.** A code, a token or a client's secret is kept as
 * its SHA-256.
 */

import { createHash, randomBytes } from "node:crypto"

import { flat, head, length, said, words } from "@ponos/core"
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, notExists, notLike, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { jot } from "./flight.ts"
import { list, record, spelled } from "./json.ts"
import { sameSecret } from "./passwords.ts"
import { mcpCalls, mcpClients, mcpTokens } from "./schema.ts"

/** Read is every reading tool; write adds the few that write. */
export const SCOPES = ["read", "write"] as const
export type Scope = (typeof SCOPES)[number]

const CODE_SECONDS = 300
/** An access token is short, its refresh token long: a connector left alone a month still works. */
const ACCESS_SECONDS = 3600
const REFRESH_DAYS = 90
/** A code that ran out stays that long, still recognised as spent; so does a client just registered. */
const KEPT_DAYS = 1
/** What a line of the journal keeps of each argument, and of how the call ended. */
const ARGUMENT_LIMIT = 500
const OUTCOME_LIMIT = 500

/** How the clients registered over the network are told from the ones drawn on this machine. */
const LOCAL_PREFIX = "local-"
/** And those lent to one turn of a conversation. */
const CHAT_PREFIX = "chat-"
/** And those lent to a ticket's session, whose id follows: whoever takes the session back can take back its key. */
const TICKET_PREFIX = "ticket-"
/** Lent for a while, and taken back: nobody's to list. */
const LENT = [CHAT_PREFIX, TICKET_PREFIX]

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"]
/** `none` is a public client with PKCE alone; the two others carry a secret, given once. */
export const AUTH_METHODS = ["none", "client_secret_post", "client_secret_basic"] as const
const GRANTS = ["authorization_code", "refresh_token"]

/** A request the authorisation server refuses, said the way RFC 6749 says it. */
export class OAuthError extends Error {
  readonly error: string
  readonly status: number
  /** Where the refusal may be sent back, once the client and its address check out. */
  readonly redirect: string
  readonly state: string

  constructor(error: string, description: string, { status = 400, redirect = "", state = "" } = {}) {
    super(description)
    this.error = error
    this.status = status
    this.redirect = redirect
    this.state = state
  }

  body() {
    return { error: this.error, error_description: this.message }
  }
}

/** A value as the journal keeps it. */
function shortened(value: unknown): unknown {
  return typeof value === "string" && length(value) > ARGUMENT_LIMIT ? `${head(value, ARGUMENT_LIMIT)}…` : value
}

export class NoSuchClient extends Error {}

export interface McpClient {
  id: string
  name: string
  redirectUris: string[]
  /** Its digest, "" for a public client. */
  secret: string
}

/** What a bearer token is worth: a client, and the scopes it was given. */
export interface Grant {
  client: string
  name: string
  scopes: Scope[]
  /** A ticket's session: nobody is in front of it to say yes to what asks for one. */
  unattended?: true
}

/** An authorisation request, checked: what the consent page shows and posts back. */
export interface Asked {
  client: McpClient
  redirectUri: string
  challenge: string
  scopes: Scope[]
  state: string
  resource: string
}

export type Form = Readonly<Record<string, string>>

function secretDigest(secret: string): string {
  return createHash("sha256").update(secret).digest("hex")
}

function secondsFromNow(seconds: number): string {
  return stamp(new Date(Date.now() + seconds * 1000))
}

function within(scopes: readonly string[]): Scope[] {
  return SCOPES.filter((scope) => scopes.includes(scope))
}

/**
 * The scopes a request names, in our order, read always among them. A client that names none
 * is offered both: the consent page is where write is ticked or not.
 */
export function scopesOf(text: string): Scope[] {
  const asked = words(text)
  const unknown = [...new Set(asked)].filter((scope) => !SCOPES.some((known) => known === scope))
  if (unknown.length > 0) throw new OAuthError("invalid_scope", `unknown scope: ${unknown.toSorted().join(" ")}`)
  return asked.length === 0 ? [...SCOPES] : within(["read", ...asked])
}

function verified(verifier: string, challenge: string): boolean {
  return sameSecret(createHash("sha256").update(verifier).digest("base64url"), challenge)
}

function address(uri: string): URL | null {
  return URL.canParse(uri) ? new URL(uri) : null
}

/** HTTPS anywhere, plain HTTP only back to this machine — RFC 8252's loopback. */
function acceptableRedirect(uri: string): boolean {
  const parsed = address(uri)
  if (!parsed || parsed.hash || !parsed.hostname) return false
  return parsed.protocol === "https:" || (parsed.protocol === "http:" && LOOPBACK_HOSTS.includes(parsed.hostname))
}

/** The registered address, exactly — but any port for a loopback one, as RFC 8252 says. */
function sameRedirect(offered: string, registered: string): boolean {
  if (offered === registered) return true
  const [one, two] = [address(offered), address(registered)]
  return (
    one !== null &&
    two !== null &&
    acceptableRedirect(offered) &&
    one.protocol === "http:" &&
    two.protocol === "http:" &&
    one.username === two.username &&
    one.password === two.password &&
    one.hostname === two.hostname &&
    one.pathname === two.pathname &&
    one.search === two.search
  )
}

/** The client's address, carrying the code or the refusal, and its `state`. */
export function sentBack(redirect: string, values: Form): string {
  const carried = new URLSearchParams(Object.entries(values).filter(([, value]) => value))
  return `${redirect}${address(redirect)?.search ? "&" : "?"}${carried}`
}

/** Drawn on this machine: no OAuth flow is open to it. */
function isLocal(client: McpClient): boolean {
  return [LOCAL_PREFIX, ...LENT].some((prefix) => client.id.startsWith(prefix))
}

type TokenKind = "code" | "access" | "refresh" | "local"

function issue(orm: Orm, kind: TokenKind, client: string, scope: string, seconds: number | null, detail = {}): string {
  const secret = randomBytes(32).toString("base64url")
  orm
    .insert(mcpTokens)
    .values({
      hash: secretDigest(secret),
      kind,
      client,
      scope,
      detail: JSON.stringify(detail),
      created_at: stamp(),
      expires_at: seconds === null ? null : secondsFromNow(seconds),
    })
    .run()
  return secret
}

function pair(orm: Orm, client: string, scope: string) {
  return {
    access_token: issue(orm, "access", client, scope, ACCESS_SECONDS),
    token_type: "Bearer",
    expires_in: ACCESS_SECONDS,
    refresh_token: issue(orm, "refresh", client, scope, REFRESH_DAYS * 86_400),
    scope,
  }
}

export type TokenPair = ReturnType<typeof pair>

/** A code or refresh token, spent: revoked in the transaction that reads it, valid or not. */
function take(orm: Orm, secret: string, kind: "code" | "refresh", client: string) {
  const row = orm
    .select()
    .from(mcpTokens)
    .where(and(eq(mcpTokens.hash, secretDigest(secret)), eq(mcpTokens.kind, kind)))
    .get()
  if (!row) return null
  const revoke = { revoked_at: sql`COALESCE(${mcpTokens.revoked_at}, ${stamp()})` }
  orm.update(mcpTokens).set(revoke).where(eq(mcpTokens.id, row.id)).run()
  if (row.revoked_at) {
    // Used twice, so somebody else has it. A code takes what it was exchanged for with it
    // (RFC 6749, 4.1.2). A refresh token takes the whole client: which of the two holds the
    // live pair cannot be told.
    const since = kind === "code" ? gte(mcpTokens.created_at, secondsFromNow(-2 * CODE_SECONDS)) : undefined
    const theirs = and(eq(mcpTokens.client, row.client), inArray(mcpTokens.kind, ["access", "refresh"]), since)
    orm.update(mcpTokens).set(revoke).where(theirs).run()
    return null
  }
  if (row.client !== client || (row.expires_at && row.expires_at <= stamp())) return null
  return { scope: row.scope, detail: record(row.detail) ?? {} }
}

export class OAuth {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  // -- the clients ------------------------------------------------------------

  /** Dynamic registration: a name, and where to send the code — never in clear across a network. */
  register(metadata: unknown) {
    if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) {
      throw new OAuthError("invalid_client_metadata", "the registration is a JSON object")
    }
    const given: Record<string, unknown> = { ...metadata }
    const { uris, first } = redirectsOf(given["redirect_uris"])
    const method = said(given["token_endpoint_auth_method"] || "none")
    if (!AUTH_METHODS.some((known) => known === method)) {
      const known = AUTH_METHODS.join(", ")
      throw new OAuthError("invalid_client_metadata", `token_endpoint_auth_method is one of ${known}`)
    }
    const asked = given["grant_types"]
    const grants = !asked || (Array.isArray(asked) && asked.length === 0) ? GRANTS : asked
    if (!Array.isArray(grants) || !grants.every((grant) => GRANTS.includes(grant))) {
      throw new OAuthError("invalid_client_metadata", "only authorization_code and refresh_token")
    }
    const name = head(flat(said(given["client_name"] || "")), 80) || first.hostname
    const id = randomBytes(18).toString("base64url")
    const secret = method === "none" ? "" : randomBytes(32).toString("base64url")
    const issued = new Date()
    this.#insert(id, name, { uris, secret: secret && secretDigest(secret), issued })
    return {
      client_id: id,
      client_id_issued_at: Math.floor(issued.getTime() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: grants.map(String),
      response_types: ["code"],
      token_endpoint_auth_method: method,
      scope: SCOPES.join(" "),
      ...(secret && { client_secret: secret, client_secret_expires_at: 0 }),
    }
  }

  #insert(id: string, name: string, { uris = [], secret = "", issued = new Date() }: { uris?: string[]; secret?: string; issued?: Date } = {}) {
    const row = { id, name, redirect_uris: JSON.stringify(uris), secret, created_at: stamp(issued) }
    this.#board.write((orm) => orm.insert(mcpClients).values(row).run())
  }

  client(id: string): McpClient | null {
    const row = this.#board.read((orm) => orm.select().from(mcpClients).where(eq(mcpClients.id, id)).get())
    if (!row) return null
    return { id: row.id, name: row.name, redirectUris: list(row.redirect_uris).map(String), secret: row.secret }
  }

  /**
   * Whether this client was ever given a code. Its name is whatever it chose; what it cannot
   * choose is having been let in before.
   */
  consented(id: string): boolean {
    return this.#board.read((orm) => orm.select().from(mcpTokens).where(eq(mcpTokens.client, id)).limit(1).get()) !== undefined
  }

  // -- authorising ------------------------------------------------------------

  /**
   * An authorisation request, checked before anybody is asked to consent. A refusal without
   * `redirect` must not be sent anywhere: its client or its address is wrong.
   */
  asked(params: Form): Asked {
    const client = this.client(params["client_id"] ?? "")
    if (!client || isLocal(client)) {
      throw new OAuthError("invalid_client", "this client is not registered with this console")
    }
    const only = client.redirectUris.length === 1 ? client.redirectUris[0] : undefined
    const redirect = params["redirect_uri"] || only || ""
    if (!client.redirectUris.some((known) => sameRedirect(redirect, known))) {
      throw new OAuthError("invalid_request", "redirect_uri is not one this client registered")
    }
    const state = params["state"] ?? ""
    const refuse = (error: string, description: string): never => {
      throw new OAuthError(error, description, { redirect, state })
    }
    if (params["response_type"] !== "code") refuse("unsupported_response_type", "only response_type=code")
    const challenge = params["code_challenge"] ?? ""
    if (!challenge || params["code_challenge_method"] !== "S256") {
      refuse("invalid_request", "PKCE is required, with code_challenge_method=S256")
    }
    try {
      const scopes = scopesOf(params["scope"] ?? "")
      return { client, redirectUri: redirect, challenge, scopes, state, resource: params["resource"] ?? "" }
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error
      return refuse(error.error, error.message)
    }
  }

  /** The code a consent is worth, for a few minutes and one exchange. */
  code({ client, redirectUri, challenge }: Asked, scopes: readonly Scope[]): string {
    const detail = { redirect_uri: redirectUri, challenge }
    return this.#board.write((orm) => issue(orm, "code", client.id, within(scopes).join(" "), CODE_SECONDS, detail))
  }

  /** The token endpoint: a code for a pair of tokens, or a refresh for a new pair. */
  exchange(form: Form, basic: readonly [string, string] | null = null): TokenPair {
    const [id, secret] = basic ?? [form["client_id"] ?? "", form["client_secret"] ?? ""]
    const client = this.client(id)
    const known = client && !isLocal(client) && (!client.secret || (secret && sameSecret(secretDigest(secret), client.secret)))
    if (!known) throw new OAuthError("invalid_client", "unknown client, or wrong secret", { status: 401 })
    const grant = form["grant_type"] ?? ""
    if (!GRANTS.includes(grant)) {
      throw new OAuthError("unsupported_grant_type", "authorization_code or refresh_token")
    }
    // Refused by a value, not by a throw: a code that is refused is still spent, and a
    // rollback would hand it back.
    const done = this.#board.write((orm) =>
      grant === "authorization_code" ? forCode(orm, client.id, form) : forRefresh(orm, client.id, form),
    )
    if (done instanceof OAuthError) throw done
    return done
  }

  /** What a bearer token presented to `/mcp` is worth, null for nothing. */
  check(secret: string): Grant | null {
    if (!secret) return null
    const row = this.#board.read((orm) =>
      orm
        .select({ client: mcpTokens.client, name: mcpClients.name, scope: mcpTokens.scope, expires: mcpTokens.expires_at })
        .from(mcpTokens)
        .innerJoin(mcpClients, eq(mcpClients.id, mcpTokens.client))
        .where(
          and(
            eq(mcpTokens.hash, secretDigest(secret)),
            inArray(mcpTokens.kind, ["access", "local"]),
            isNull(mcpTokens.revoked_at),
          ),
        )
        .get(),
    )
    if (!row || (row.expires && row.expires <= stamp())) return null
    const unattended = row.client.startsWith(TICKET_PREFIX)
    return { client: row.client, name: row.name, scopes: within(words(row.scope)), ...(unattended && { unattended }) }
  }

  // -- this machine's own -------------------------------------------------------

  /** A token drawn here, for a client of its own: revoking it touches nothing else. */
  local(name: string, write: boolean): { client: string; token: string } {
    const client = LOCAL_PREFIX + randomBytes(4).toString("hex")
    const token = this.#board.write((orm) => {
      this.#insert(client, head(flat(name), 80) || "Claude Code")
      return issue(orm, "local", client, write ? SCOPES.join(" ") : "read", null)
    })
    return { client, token }
  }

  /** A key that may write, lent to one turn of a conversation for so many seconds: see `takeBack`. */
  lend(name: string, seconds: number): { client: string; token: string } {
    const client = CHAT_PREFIX + randomBytes(8).toString("hex")
    const token = this.#board.write((orm) => {
      this.#insert(client, name)
      return issue(orm, "local", client, SCOPES.join(" "), seconds)
    })
    return { client, token }
  }

  /** The same for a ticket's session, one key at a time: a session picked up again is given a new one. */
  lendSession(session: string, name: string, seconds: number): string {
    const client = TICKET_PREFIX + session
    return this.#board.write((orm) => {
      this.takeBack(client)
      this.#insert(client, name)
      return issue(orm, "local", client, SCOPES.join(" "), seconds)
    })
  }

  takeBackSession(session: string): void {
    this.takeBack(TICKET_PREFIX + session)
  }

  /** The turn is over: its key and its client go. The journal of its writes stays. */
  takeBack(client: string): void {
    this.#board.write((orm) => {
      orm.delete(mcpTokens).where(eq(mcpTokens.client, client)).run()
      orm.delete(mcpClients).where(eq(mcpClients.id, client)).run()
    })
  }

  /** Every client, with the scope of its live tokens; a key lent to a conversation or to a ticket is nobody's to list. */
  clients() {
    const live = sql`${mcpTokens.client} = ${mcpClients.id} AND ${mcpTokens.kind} IN ('access', 'refresh', 'local')
      AND ${mcpTokens.revoked_at} IS NULL AND (${mcpTokens.expires_at} IS NULL OR ${mcpTokens.expires_at} > ${stamp()})`
    const scopes = sql`COALESCE(GROUP_CONCAT(DISTINCT ${mcpTokens.scope}), '')`.mapWith(String)
    const rows = this.#board.read((orm) =>
      orm
        .select({ id: mcpClients.id, name: mcpClients.name, created_at: mcpClients.created_at, scopes })
        .from(mcpClients)
        .leftJoin(mcpTokens, live)
        .where(and(...LENT.map((prefix) => notLike(mcpClients.id, `${prefix}%`))))
        .groupBy(mcpClients.id)
        .orderBy(mcpClients.created_at)
        .all(),
    )
    return rows.map(({ scopes: held, ...client }) => ({ ...client, scope: within(held.split(/[ ,]/)).join(" ") }))
  }

  /**
   * One write asked for: the tool, when, by which client, and how it ended. The arguments are
   * shortened, not dropped: this is read to know who did what, not to keep a second copy. One
   * that cannot be written costs the line, never the call.
   */
  record({ client, name }: Grant, tool: string, given: Readonly<Record<string, unknown>>, outcome: string): void {
    const kept = spelled(Object.fromEntries(Object.entries(given).map(([key, value]) => [key, shortened(value)])))
    const row = { at: stamp(), client, name, tool, arguments: kept, outcome: head(outcome, OUTCOME_LIMIT) }
    jot(this.#board, (orm) => orm.insert(mcpCalls).values(row).run())
  }

  /** The last writes the clients asked for, newest first. */
  calls(limit: number) {
    const { arguments: asked, at, client, id, name, outcome, tool } = mcpCalls
    return this.#board.read((orm) =>
      orm.select({ arguments: asked, at, client, name, outcome, tool }).from(mcpCalls).orderBy(desc(id)).limit(limit).all(),
    )
  }

  /** Take back every key of one client; how many were still good. */
  revoke(id: string): number {
    return this.#board.write((orm) => {
      if (!this.client(id)) throw new NoSuchClient(`no MCP client ${id}`)
      const theirs = and(eq(mcpTokens.client, id), isNull(mcpTokens.revoked_at))
      return Number(orm.update(mcpTokens).set({ revoked_at: stamp() }).where(theirs).run().changes)
    })
  }

  /**
   * Take back the keys of every client signed in over OAuth: they went through the console's
   * sign-in, so signing out everywhere reaches them. The tokens drawn on this machine stay.
   */
  revokeConnectors(): number {
    const theirs = and(
      isNull(mcpTokens.revoked_at),
      inArray(mcpTokens.kind, ["code", "access", "refresh"]),
      notLike(mcpTokens.client, `${LOCAL_PREFIX}%`),
    )
    return this.#board.write((orm) =>
      Number(orm.update(mcpTokens).set({ revoked_at: stamp() }).where(theirs).run().changes),
    )
  }

  /**
   * Forget the keys that ran out and the clients that hold none, a day later; how many rows.
   * A revoked refresh token that has not run out stays: one coming back is what tells that
   * somebody else had it.
   */
  purge(): number {
    const kept = secondsFromNow(-KEPT_DAYS * 86_400)
    return this.#board.write((orm) => {
      const spent = and(isNotNull(mcpTokens.expires_at), lte(mcpTokens.expires_at, kept))
      const keys = orm.delete(mcpTokens).where(spent).run()
      const held = orm.select().from(mcpTokens).where(eq(mcpTokens.client, mcpClients.id))
      const idle = and(notLike(mcpClients.id, `${LOCAL_PREFIX}%`), lte(mcpClients.created_at, kept), notExists(held))
      const clients = orm.delete(mcpClients).where(idle).run()
      return Number(keys.changes) + Number(clients.changes)
    })
  }
}

function badRedirect(description: string): never {
  throw new OAuthError("invalid_redirect_uri", description)
}

function redirectsOf(given: unknown): { uris: string[]; first: URL } {
  const uris = Array.isArray(given) ? given.filter((uri) => typeof uri === "string") : []
  if (!Array.isArray(given) || uris.length < Math.max(1, given.length)) {
    badRedirect("redirect_uris is a non-empty list of addresses")
  }
  if (uris.length > 10) badRedirect("ten redirect_uris at most")
  const wrong = uris.find((uri) => !acceptableRedirect(uri))
  if (wrong !== undefined) badRedirect(`${wrong} is neither https nor a loopback address`)
  return { uris, first: new URL(uris[0] ?? "") }
}

function forCode(orm: Orm, client: string, form: Form): TokenPair | OAuthError {
  const taken = take(orm, form["code"] ?? "", "code", client)
  if (!taken) return new OAuthError("invalid_grant", "this code is unknown, expired or already used")
  const registered = said(taken.detail["redirect_uri"])
  if (!sameRedirect(form["redirect_uri"] || registered, registered)) {
    return new OAuthError("invalid_grant", "redirect_uri differs from the authorisation's")
  }
  if (!verified(form["code_verifier"] ?? "", said(taken.detail["challenge"]))) {
    return new OAuthError("invalid_grant", "code_verifier does not match the code_challenge")
  }
  return pair(orm, client, taken.scope)
}

function forRefresh(orm: Orm, client: string, form: Form): TokenPair | OAuthError {
  const taken = take(orm, form["refresh_token"] ?? "", "refresh", client)
  if (!taken) return new OAuthError("invalid_grant", "this refresh token is unknown, expired or already used")
  const held = words(taken.scope)
  // Narrower, never wider: a refresh is not a second consent.
  const narrowed = form["scope"] ? scopesOf(form["scope"]).filter((scope) => held.includes(scope)) : within(held)
  return pair(orm, client, narrowed.join(" "))
}
