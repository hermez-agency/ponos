/** The keys of the MCP server: the cases of `test_web_mcp.py` that are not asked over HTTP. */

import { createHash } from "node:crypto"

import { expect, onTestFinished, test, vi } from "vitest"

import { type Asked, NoSuchClient, OAuth, OAuthError, sentBack } from "../src/index.ts"
import { board } from "./support.ts"

const CALLBACK = "https://claude.ai/api/mcp/auth_callback"
const VERIFIER = "v".repeat(64)
const PKCE = {
  response_type: "code",
  code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
  code_challenge_method: "S256",
}

function registered(oauth: OAuth, metadata: object = {}): string {
  return oauth.register({ client_name: "claude.ai", redirect_uris: [CALLBACK], ...metadata }).client_id
}

/** A connector registered and through the consent: its id, and its first pair. */
function connected(oauth: OAuth) {
  const client_id = registered(oauth)
  const code = oauth.code(oauth.asked({ client_id, ...PKCE }), ["read", "write"])
  const exchange = { grant_type: "authorization_code", client_id, code, code_verifier: VERIFIER }
  return { client: client_id, exchange, pair: oauth.exchange(exchange) }
}

const refreshing = (client_id: string, refresh_token: string) => ({ grant_type: "refresh_token", client_id, refresh_token })

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex")

function refusal(of: () => unknown): string {
  try {
    of()
  } catch (error) {
    if (error instanceof OAuthError) return error.error
    throw error
  }
  return ""
}

test("a token drawn here is given once, kept as a digest, and taken back alone", () => {
  const on = board()
  const oauth = new OAuth(on)
  const { client, token } = oauth.local("Claude Code", false)
  expect(oauth.check(token)).toEqual({ client, name: "Claude Code", scopes: ["read"] })
  expect(JSON.stringify(on.read((orm) => orm.all("SELECT * FROM mcp_tokens")))).not.toContain(token)
  expect(oauth.clients().map(({ scope }) => scope)).toEqual(["read"])
  expect(refusal(() => oauth.asked({ client_id: client, ...PKCE })), "no OAuth flow is open to it").toBe("invalid_client")
  expect(oauth.revoke(client)).toBe(1)
  expect([oauth.check(token), oauth.check("")]).toEqual([null, null])
  expect(() => oauth.revoke("nobody")).toThrow(NoSuchClient)
})

test("a refresh token that comes back after it turned over takes its client with it", () => {
  const oauth = new OAuth(board())
  const [first, other] = [connected(oauth), connected(oauth)]
  const turned = oauth.exchange(refreshing(first.client, first.pair.refresh_token))
  expect(oauth.check(turned.access_token)?.scopes).toEqual(["read", "write"])
  expect(refusal(() => oauth.exchange(refreshing(first.client, first.pair.refresh_token)))).toBe("invalid_grant")
  expect(oauth.check(turned.access_token)).toBeNull()
  expect(refusal(() => oauth.exchange(refreshing(first.client, turned.refresh_token)))).toBe("invalid_grant")
  expect(oauth.check(other.pair.access_token), "another client is not touched").not.toBeNull()
  const scopes = new Map(oauth.clients().map(({ id, scope }) => [id, scope]))
  expect([scopes.get(first.client), scopes.get(other.client)]).toEqual(["", "read write"])
})

test("a code used twice takes the tokens it gave, and is its own client's", () => {
  const oauth = new OAuth(board())
  const { exchange, pair } = connected(oauth)
  expect(refusal(() => oauth.exchange(exchange))).toBe("invalid_grant")
  expect(oauth.check(pair.access_token)).toBeNull()

  const [mine, theirs] = [registered(oauth), registered(oauth)]
  const code = oauth.code(oauth.asked({ client_id: mine, ...PKCE }), ["read"])
  expect(refusal(() => oauth.exchange({ ...exchange, code, client_id: theirs }))).toBe("invalid_grant")
})

test("keys run out: a code in minutes, an access token in an hour", () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const oauth = new OAuth(board())
  const { client, pair } = connected(oauth)
  const code = oauth.code(oauth.asked({ client_id: client, ...PKCE }), ["read"])
  vi.advanceTimersByTime(301_000)
  const late = { grant_type: "authorization_code", client_id: client, code, code_verifier: VERIFIER }
  expect(refusal(() => oauth.exchange(late))).toBe("invalid_grant")
  expect(oauth.check(pair.access_token)).not.toBeNull()
  vi.advanceTimersByTime(3_600_000)
  expect(oauth.check(pair.access_token)).toBeNull()
  expect(oauth.exchange(refreshing(client, pair.refresh_token)).scope).toBe("read write")
})

test("a client with a secret says it, and one without cannot be made to have none", () => {
  const oauth = new OAuth(board())
  const { client_id, client_secret = "" } = oauth.register({
    redirect_uris: [CALLBACK],
    token_endpoint_auth_method: "client_secret_basic",
  })
  const form = (code: string) => ({ grant_type: "authorization_code", client_id, code, code_verifier: VERIFIER })
  const code = () => oauth.code(oauth.asked({ client_id, ...PKCE }), ["read"])
  expect(refusal(() => oauth.exchange(form(code())))).toBe("invalid_client")
  expect(refusal(() => oauth.exchange(form(code()), [client_id, "wrong"]))).toBe("invalid_client")
  expect(oauth.exchange(form(code()), [client_id, client_secret]).scope).toBe("read")
})

test("a code goes only where the client registered, over HTTPS or back to this machine", () => {
  const oauth = new OAuth(board())
  for (const uri of ["http://evil.example/cb", "ftp://x/cb", "javascript:alert(1)", "https://x.example/cb#here", "nothing"]) {
    expect(refusal(() => registered(oauth, { redirect_uris: [uri] })), uri).toBe("invalid_redirect_uri")
  }
  const local = registered(oauth, { redirect_uris: ["http://127.0.0.1:4711/cb"] })
  const to = (redirect_uri: string): Asked => oauth.asked({ client_id: local, redirect_uri, ...PKCE })
  expect(to("http://127.0.0.1:9999/cb").redirectUri, "any port of a loopback one").toBe("http://127.0.0.1:9999/cb")
  for (const uri of ["http://127.0.0.1:4711/other", "http://localhost:4711/cb", "http://127.0.0.1.evil.example/cb", "https://127.0.0.1:4711/cb"]) {
    expect(refusal(() => to(uri)), uri).toBe("invalid_request")
  }
  expect(sentBack("https://x.example/cb?a=1", { code: "c", state: "" })).toBe("https://x.example/cb?a=1&code=c")
})

test("signing out everywhere takes the connectors' keys and leaves the ones drawn here", () => {
  const oauth = new OAuth(board())
  const { client, pair } = connected(oauth)
  const local = oauth.local("Claude Code", false)
  expect(oauth.revokeConnectors()).toBe(2)
  expect(oauth.check(pair.access_token)).toBeNull()
  expect(refusal(() => oauth.exchange(refreshing(client, pair.refresh_token)))).toBe("invalid_grant")
  expect(oauth.check(local.token)).not.toBeNull()
})

test("the purge forgets expired keys, and the clients that hold none", () => {
  const on = board()
  const oauth = new OAuth(on)
  const [abandoned, fresh] = [registered(oauth), registered(oauth)]
  const { client, pair } = connected(oauth)
  const turned = oauth.exchange(refreshing(client, pair.refresh_token))
  const local = oauth.local("Claude Code", false)
  on.write((orm) => {
    for (const id of [abandoned, client, local.client]) {
      orm.run(`UPDATE mcp_clients SET created_at = '2026-01-01T00:00:00+00:00' WHERE id = '${id}'`)
    }
    orm.run(`UPDATE mcp_tokens SET expires_at = '2026-01-01T00:00:00+00:00' WHERE hash = '${hash(pair.access_token)}'`)
  })
  expect(oauth.purge()).toBe(2)
  expect(oauth.clients().map(({ id }) => id).toSorted()).toEqual([fresh, client, local.client].toSorted())
  const kept = JSON.stringify(on.read((orm) => orm.all("SELECT hash FROM mcp_tokens")))
  expect(kept).not.toContain(hash(pair.access_token))
  expect(kept, "a spent refresh token is what tells a copied one").toContain(hash(pair.refresh_token))
  expect([oauth.check(turned.access_token), oauth.check(local.token)]).not.toContain(null)
  expect(oauth.purge()).toBe(0)
})

test("a key lent to a turn writes, runs out on its own, and leaves nothing once taken back", () => {
  vi.useFakeTimers({ now: new Date("2026-11-02T09:00:00Z") })
  onTestFinished(() => void vi.useRealTimers())
  const oauth = new OAuth(board())
  const { client, token } = oauth.lend("Assistant Ponos", 60)
  expect(oauth.check(token)).toEqual({ client, name: "Assistant Ponos", scopes: ["read", "write"] })
  const forgotten = oauth.lend("Assistant Ponos", 60)
  oauth.takeBack(client)
  expect(oauth.check(token)).toBeNull()
  vi.setSystemTime(new Date("2026-11-02T09:01:01Z"))
  expect(oauth.check(forgotten.token), "one nobody took back").toBeNull()
})

test("a key lent to a ticket's session says nobody is there, and the next one replaces it", () => {
  const oauth = new OAuth(board())
  const first = oauth.lendSession("s1", "Session PON-1", 60)
  expect(oauth.check(first)).toEqual({ client: "ticket-s1", name: "Session PON-1", scopes: ["read", "write"], unattended: true })
  const second = oauth.lendSession("s1", "Session PON-1", 60)
  expect([oauth.check(first), oauth.check(second)?.client]).toEqual([null, "ticket-s1"])
  expect(oauth.clients(), "nobody's to list").toEqual([])
  expect(refusal(() => oauth.asked({ client_id: "ticket-s1", ...PKCE }))).toBe("invalid_client")
  oauth.takeBackSession("s1")
  expect(oauth.check(second)).toBeNull()
})
