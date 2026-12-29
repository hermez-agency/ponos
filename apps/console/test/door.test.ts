/**
 * `test_web_server.py` and `test_web_accounts.py`: the cases of the door that need the clock
 * moved, or an address no honest client types. The built console, in this process.
 */

import { createHash } from "node:crypto"
import { statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { Script } from "node:vm"

import { installation } from "@ponos/core/agent"
import { digest } from "@ponos/db"
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest"

import { home } from "../../../packages/db/test/support.ts"
import type { serve as Serve } from "../src/server.ts"
import { addressOf, Attempts, Quota, waitAfter } from "../src/server/attempts.ts"
import type { ServeOptions } from "../src/server/serve.ts"
import { LIFETIME } from "../src/server/sessions.ts"
import { DUNES_SCRIPT } from "../src/server/dunes.ts"
import { landing } from "../src/server/way-in.ts"
import { type Answer, ask } from "./support.ts"

const built = new URL("../dist/", import.meta.url)
const { serve } = (await import(/* @vite-ignore */ new URL("server/server.js", built).href)) as { serve: typeof Serve }

const DAY = 24 * 3600
const EMAIL = "me@example.com"
const PASSWORD = "one I remember"
const RIGHT = { body: { email: EMAIL, password: PASSWORD } }
const WRONG = { body: { email: EMAIL, password: "a guess" } }

// The clocks only: the requests keep the timers they wait on.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "performance"], now: new Date("2026-12-01T12:00:00Z") })
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (seconds: number) => vi.advanceTimersByTime(seconds * 1000)

interface Opened {
  keys?: Record<string, string>
  configuration?: string
}

const SIGN_IN: Opened = { configuration: `[web]\nemail = "${EMAIL}"\n`, keys: { PONOS_WEB_PASSWORD: digest(PASSWORD) } }
const TOKEN: Opened = { keys: { PONOS_WEB_TOKEN: "tok" } }

function tried({ keys = {}, configuration = "" }: Opened, options: Partial<ServeOptions> = {}) {
  const at = home()
  writeFileSync(join(at.config, "config.toml"), configuration)
  const said: string[] = []
  const machine = installation({ ...at.environment, ...keys })
  const assets = new URL("client", built).pathname
  const serving = serve({ assets, machine, port: 0, say: (line) => said.push(line), ...options })
  return { at, said, serving }
}

/** A console listening until the end of the case, and how it is asked. */
async function opened(asked: Opened) {
  const { at, said, serving } = tried(asked)
  const open = await serving
  if (typeof open === "number") throw new Error(said.join("\n"))
  onTestFinished(open.close)
  const { console, address } = open
  return {
    at,
    said: said.join("\n"),
    console,
    address,
    get: (path: string, headers: Record<string, string> = {}) => ask(address, "GET", path, { headers }),
    login: (given: { body: unknown }, headers: Record<string, string> = {}) =>
      ask(address, "POST", "/api/login", { ...given, headers }),
  }
}

const cookieOf = ({ headers }: Answer) => headers["set-cookie"]?.split(";")[0]?.split("=")[1] ?? ""

test("the console only listens beyond localhost when told to", async () => {
  const { said, serving } = tried({}, { host: "0.0.0.0" })
  expect(await serving).toBe(2)
  expect(said.join("\n")).toContain("bypassPermissions")
  expect(said.join("\n")).toContain("web.email")
})

test("what is printed never holds the token, at a start or on a port already taken", async () => {
  const first = await opened(TOKEN)
  expect(first.said).toContain("ponos service run --print-token")
  const { said, serving } = tried(TOKEN, { port: first.console.bound.port })
  expect(await serving).toBe(0)
  expect(said.join("\n")).toContain("already listening")
  for (const line of [first.said, ...said]) expect(line).not.toMatch(/token=tok/)
})

test("a token in the address is taken out and the destination left in", () => {
  expect(landing("?token=abc")).toBe("/")
  expect(landing("")).toBe("/")
  const kept = new URL(landing("?view=console/projects/list&token=abc&variant=table"), "http://here")
  expect(Object.fromEntries(kept.searchParams)).toEqual({ view: "console/projects/list", variant: "table" })
})

test("an address that can be read two ways is a reader's nowhere", async () => {
  const { console, address, get } = await opened(SIGN_IN)
  const { code } = console.accounts.invite("reader")
  const given = { code, name: "Tom", email: "tom@example.com", password: "long enough" }
  const Cookie = `${console.cookie}=${cookieOf(await ask(address, "POST", "/api/invite", { body: given }))}`
  expect((await get("/api/me", { Cookie })).body).toMatchObject({ role: "reader" })
  for (const path of [
    "/api/accounts",
    "/api/accounts/",
    "/api/accounts//",
    "//api/accounts",
    "/api//accounts",
    "/API/accounts",
    "/api/Accounts",
    "/api/%61ccounts",
    "/api%2Faccounts",
    "/api/accounts%2F",
    "/api/me/../accounts",
    "/api/me%2F..%2Faccounts",
    "/api/me/%2e%2e/accounts",
    "/api/%2561ccounts",
    "/api/accounts%00",
    "/api/accounts%FF",
    "/api\\accounts",
    "/api/accounts;x",
  ]) {
    const { status, body } = await get(path, { Cookie })
    // 400 is the Node server's own, for a dot segment left in the address.
    expect([400, 403, 404], path).toContain(status)
    expect(JSON.stringify(body)).not.toContain(EMAIL)
  }
})

test("one request is one line of the journal, whatever its address holds", async () => {
  const written = vi.spyOn(process.stderr, "write").mockReturnValue(true)
  onTestFinished(() => written.mockRestore())
  const { get } = await opened(TOKEN)
  await get("/api/x%0Aconsole: GET /api/me → 200%00?token=secret".replaceAll(" ", "%20").replace("→", "%E2%86%92"))
  const lines = written.mock.calls.map(([line]) => String(line))
  expect(lines).toEqual(["console: GET /api/x%0Aconsole: GET /api/me → 200%00 → 401\n"])
})

test("a file beside the built ones is not one of them, and those are kept", async () => {
  const { get } = await opened(TOKEN)
  const key = { Authorization: "Bearer tok" }
  const named = [...new Set(String((await get("/", key)).body).match(/\/static\/[\w./-]+/g))]
  expect(named.some((path) => path.endsWith(".css"))).toBe(true)
  for (const path of named) expect((await get(path, key)).status, path).toBe(200)
  const script = named.find((path) => path.endsWith(".js")) ?? ""
  const served = await get(script, key)
  expect(served.headers["content-type"]).toContain("javascript")
  expect(served.headers["cache-control"]).toContain("immutable")
  expect((await get(script)).status).toBe(401)
  const beside = ["/static/../../server/server.js", "/static/..%2F..%2Fserver%2Fserver.js", "/server/server.js", "/static/none.js"]
  for (const path of beside) {
    const { status, body } = await get(path, key)
    expect([400, 404], path).toContain(status)
    expect(String(body)).not.toContain("import")
  }
})

test("what installs the console is given to anybody, and its worker reaches the whole of it", async () => {
  const { get } = await opened(TOKEN)
  const worker = await get("/sw.js")
  expect(worker.status).toBe(200)
  expect(worker.headers["content-type"]).toContain("javascript")
  // Read again at each start: a worker kept is a console nobody can update.
  expect(worker.headers["cache-control"] ?? "").not.toContain("immutable")
  const manifest = await get("/static/manifest.webmanifest")
  expect([manifest.status, manifest.headers["content-type"]]).toEqual([200, "application/manifest+json"])
  expect((await get("/static/offline.html")).status).toBe(200)
  expect((await get("/static/pwa/apple-touch-icon.png")).status).toBe(200)
})

test("a page says who reads it, in which language, and whether the address leads anywhere", async () => {
  const { get } = await opened({ ...TOKEN, configuration: '[runner]\napp_language = "fr"\n' })
  const key = { Authorization: "Bearer tok", Accept: "text/html" }
  const told = async (path: string) => {
    const { status, body } = await get(path, key)
    return [status, /<html[^>]*>/.exec(String(body))?.[0] ?? ""] as const
  }
  const [status, console] = await told("/?view=console/projects/list")
  expect(status).toBe(200)
  expect(console).toContain('data-role="admin"')
  expect(console).toContain('data-language="fr"')
  expect(console).not.toContain("data-setup")
  expect(console).not.toContain("data-missing")
  expect(await told("/setup")).toEqual([200, expect.stringContaining('data-setup="steps"')])
  expect(await told("/nowhere")).toEqual([404, expect.stringContaining("data-missing")])
})

test("a console nobody has claimed draws its first connection, where a reload comes back to", async () => {
  const { get } = await opened({})
  for (const path of ["/", "/setup?step=access"]) {
    const { status, body } = await get(path, { Accept: "text/html" })
    expect([status, String(body)], path).toEqual([200, expect.stringContaining('data-setup="claim"')])
  }
  expect((await get("/elsewhere", { Accept: "text/html" })).headers["location"]).toBe("/")
})

test("a fresh container opens on its first steps, until they are gone through", async () => {
  const { at, get } = await opened({ keys: { ...TOKEN.keys, PONOS_CONTAINER: "1" } })
  const key = { Authorization: "Bearer tok", Accept: "text/html" }
  expect((await get("/", key)).headers["location"]).toBe("/setup")
  expect((await get("/?view=console/tickets/list", key)).status).toBe(200)
  writeFileSync(join(at.state, "first-connection"), "")
  expect((await get("/", key)).status).toBe(200)
})

test("every page runs only its own scripts, and every answer says so", async () => {
  const { get } = await opened(TOKEN)
  for (const [headers, inline] of [[{}, "script-src 'self' 'sha256-"], [{ Authorization: "Bearer tok" }, "style-src 'self' 'unsafe-inline'"]] as const) {
    const page = await get("/", headers)
    const policy = page.headers["content-security-policy"] ?? ""
    const scripts = /script-src ([^;]*)/.exec(policy)?.[1] ?? ""
    expect(policy).toContain(inline)
    expect(scripts).not.toContain("unsafe")
    expect(policy).toContain("frame-ancestors 'none'")
    expect(page.body).not.toMatch(/ on(submit|click)=/)
    const own = [...String(page.body).matchAll(/<script(?![^>]*src=)[^>]*>(.*?)<\/script>/gs)]
    expect(own.length).toBeGreaterThan(0)
    for (const [, text = ""] of own) {
      expect(scripts).toContain(`'sha256-${createHash("sha256").update(text).digest("base64")}'`)
    }
  }
  expect((await get("/api/me")).headers["strict-transport-security"]).toBeUndefined()
  expect((await get("/api/me", { "X-Forwarded-Proto": "https" })).headers["strict-transport-security"]).toMatch(/^max-age=/)
})

test("the robot and the dunes under him are drawn before the door from the page alone, and he says how it went", async () => {
  const { address, console, get } = await opened(SIGN_IN)
  const { body: client } = await ask(address, "POST", "/oauth/register", { body: { client_name: "One", redirect_uris: ["https://claude.ai/cb"] } })
  const asked = { response_type: "code", client_id: String((client as { client_id: string }).client_id), redirect_uri: "https://claude.ai/cb", code_challenge: "c".repeat(43), code_challenge_method: "S256" }
  const gate = await opened(TOKEN)
  const pages = {
    signIn: await get("/"),
    gate: await gate.get("/"),
    wrong: await gate.get("/?token=no"),
    invited: await get(`/invite?code=${console.accounts.invite("member").code}`),
    expired: await get("/invite?code=none"),
    // By Funnel, which hands over nothing but the MCP's paths.
    consent: await get(`/oauth/authorize?${new URLSearchParams(asked)}`, { "Tailscale-Funnel-Request": "?1" }),
    unknown: await get("/oauth/authorize?client_id=none"),
  }
  const states = Object.entries(pages).map(([name, { headers, body }]) => {
    const page = String(body)
    const drawing = /<script type="module">(.*?)<\/script>/s.exec(page)?.[1] ?? ""
    expect(drawing, name).toContain("customElements.define")
    expect(headers["content-security-policy"], name).toContain(createHash("sha256").update(drawing).digest("base64"))
    const dunes = /<script id="dunes-drawn">(.*?)<\/script>/s.exec(page)?.[1] ?? ""
    expect(dunes, name).toContain("getElementById('dunes')")
    expect(() => new Script(dunes), name).not.toThrow()
    expect(headers["content-security-policy"], name).toContain(createHash("sha256").update(dunes).digest("base64"))
    // Under his shadow, and measured once the card has its place.
    expect(page.indexOf('<canvas id="dunes" aria-hidden="true">'), name).toBeLessThan(page.indexOf('<div class="ponos"'))
    expect(page.indexOf(dunes), name).toBeGreaterThan(page.indexOf("</form>"))
    // Eight colours by theme, and the gradient where no script runs.
    expect(page.match(/--dunes:(#[0-9a-f]{6} ?){8};/g), name).toHaveLength(2)
    expect(page, name).toMatch(/body::before\{[^}]*var\(--sky\)/)
    // An attribute the policy refuses: the page would be drawn without it.
    expect(page, name).not.toMatch(/<[^>]+ style=/)
    return [name, /<ponos-robot state="(\w+)"[^>]* aria-hidden="true">/.exec(page)?.[1]]
  })
  expect(Object.fromEntries(states)).toEqual({
    signIn: "idle", gate: "idle", wrong: "error", invited: "idle", expired: "error", consent: "idle", unknown: "error",
  })
})

test("the dunes move only once measured, however late a tab opened behind another is shown", () => {
  const waiting: (() => void)[] = []
  const told: { sized?: () => void; changed?: () => void } = {}
  let drawn = 0
  const box = { left: 0, top: 0, bottom: 40, width: 40, height: 40 }
  const element = { getBoundingClientRect: () => box }
  const context = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => (drawn += 1),
  }
  const [, script = ""] = /<script[^>]*>(.*)<\/script>/s.exec(DUNES_SCRIPT) ?? []
  new Script(script).runInNewContext({
    document: { body: element, querySelector: () => element, getElementById: () => ({ getContext: () => context }) },
    getComputedStyle: () => ({ getPropertyValue: () => "#060913 #f2803f" }),
    matchMedia: () => ({ matches: false, addEventListener: (_: string, then: () => void) => (told.changed = then) }),
    ResizeObserver: class {
      constructor(then: () => void) {
        told.sized = then
      }
      observe() {}
    },
    devicePixelRatio: 1,
    performance,
    setTimeout: (then: () => void) => waiting.push(then),
    requestAnimationFrame: (then: (now: number) => void) => then(100),
  })
  told.changed?.()
  expect([waiting.length, drawn]).toEqual([0, 0])
  told.sized?.()
  told.sized?.()
  expect([waiting.length, drawn], "one animation, whatever the sizes told").toEqual([1, 2])
  waiting.shift()?.()
  expect([waiting.length, drawn]).toEqual([1, 3])
})

test("twenty wrong passwords sent at once are held back, not all checked", async () => {
  const { login } = await opened(SIGN_IN)
  const answers = await Promise.all(Array.from({ length: 20 }, () => login(WRONG)))
  const statuses = answers.map(({ status }) => status).toSorted()
  expect(statuses).toEqual([401, ...Array.from({ length: 19 }, () => 429)])
  expect(answers.filter(({ status }) => status === 429).every(({ headers }) => headers["retry-after"])).toBe(true)
  expect((await login(RIGHT)).status).toBe(429)
  pass(1)
  expect((await login(RIGHT)).status).toBe(200)

  for (let failures = 1; failures <= 10; failures += 1) {
    expect((await login(WRONG)).status, `failure ${failures}`).toBe(401)
    if (failures === 10) break
    pass(waitAfter(failures) - 0.5)
    expect((await login(RIGHT)).status).toBe(429)
    pass(0.5)
  }
  pass(14 * 60)
  expect((await login(RIGHT)).body).toMatchObject({ error: expect.stringContaining("try again") })
  expect((await login(RIGHT, { "X-Forwarded-For": "203.0.113.9" })).status).toBe(200)
  pass(60)
  expect((await login(RIGHT)).status).toBe(200)
})

test("a peer nobody declared a proxy does not reset its count by naming another", async () => {
  const { login } = await opened({ ...SIGN_IN, keys: { ...SIGN_IN.keys, PONOS_WEB_TRUSTED_PROXIES: "10.0.1.5" } })
  expect((await login(WRONG, { "X-Forwarded-For": "10.0.0.1" })).status).toBe(401)
  for (let i = 2; i < 12; i += 1) {
    expect((await login(WRONG, { "X-Forwarded-For": `10.0.${i}.${i}` })).status).toBe(429)
  }
})

test("an address is the peer's, unless a declared proxy says who it relays", () => {
  const here = ["127.0.0.1", "::1"]
  const relayed = "203.0.113.9"
  expect(addressOf("127.0.0.1", `198.51.100.1, ${relayed}`, here)).toBe(relayed)
  expect(addressOf("::ffff:127.0.0.1", relayed, here)).toBe(relayed)
  expect(addressOf("8.8.4.4", relayed, here)).toBe("8.8.4.4")
  for (const peer of ["172.17.0.1", "10.0.1.7", "192.168.1.20", "fd00::1"]) {
    expect(addressOf(peer, relayed, here)).not.toBe(relayed)
  }
  const traefik = ["10.0.1.5", "not an address"]
  expect(addressOf("10.0.1.5", relayed, traefik)).toBe(relayed)
  expect(addressOf("10.0.1.7", relayed, traefik)).toBe("10.0.1.7")
  expect(addressOf("127.0.0.1", relayed, traefik)).toBe("127.0.0.1")
  expect(addressOf("2001:db8::1", "", here)).toBe(addressOf("2001:db8::2", "", here))
  expect(addressOf("2001:db8::1", "", here)).not.toBe(addressOf("2001:db8:0:1::1", "", here))
  expect(addressOf("::ffff:192.0.2.7", "", here)).toBe("192.0.2.7")
})

test("what is refused unseen is not counted, and a quiet address is forgotten", () => {
  const attempts = new Attempts()
  expect(attempts.admit("a")).toBe(0)
  expect(attempts.admit("a")).toBe(1)
  expect(attempts.admit("b")).toBe(0)
  pass(1)
  expect(attempts.admit("a")).toBe(0)
  expect(attempts.waiting("a")).toBe(2)
  pass(15 * 60 + 1)
  expect(attempts.admit("a")).toBe(0)
  expect(attempts.waiting("a")).toBe(1)

  const quota = new Quota(2, 60)
  expect([quota.take("a"), quota.take("a"), quota.take("a"), quota.take("b")]).toEqual([0, 0, 60, 0])
  pass(60)
  expect(quota.take("a")).toBe(0)
})

test("a sign-in lasts thirty days from its last use, and all of them end at once", async () => {
  const { at, console, get, login } = await opened(SIGN_IN)
  const me = (cookie: string, name = console.cookie) => get("/api/me", { Cookie: `${name}=${cookie}` })
  const first = cookieOf(await login(RIGHT))
  pass(3600)
  expect((await me(first)).headers["set-cookie"], "not again within the day").toBeUndefined()
  pass(2 * DAY)
  const renewed = await me(first)
  expect(renewed.headers["set-cookie"]).toContain(`Max-Age=${LIFETIME}`)
  const given = cookieOf(renewed)
  pass(29 * DAY)
  expect((await me(first)).status).toBe(401)
  expect((await me(given)).status).toBe(200)
  // The name of before, for the session a browser holds since then: given again under the new one.
  expect((await me(given, "ponos_token")).headers["set-cookie"]).toMatch(new RegExp(`^${console.cookie}=`))
  expect((await me(`a1.${given}`)).status).toBe(401)
  expect((await me(`${given.slice(0, -1)}${given.endsWith("0") ? "1" : "0"}`)).status).toBe(401)

  // Signed out by another process, as `service run --sign-out-everywhere` does.
  writeFileSync(join(at.state, "web", "sessions"), "another-key-altogether\n")
  expect((await me(given)).status).toBe(401)
  expect((await me(console.token, "ponos_token")).status).toBe(200)
  const last = cookieOf(await login(RIGHT))
  expect((await me(last)).status).toBe(200)
  console.sessions.revoke()
  expect((await me(last)).status).toBe(401)
  expect(statSync(join(at.state, "web", "sessions")).mode & 0o077).toBe(0)
})

test("a deleted account's sessions are refused, and nobody else's", async () => {
  const { console, get } = await opened(SIGN_IN)
  const { accounts, sessions, token } = console
  const { accountProof } = await import("@ponos/db")
  const session = ({ id }: { id: number }) => {
    const account = accounts.find(id)
    if (!account) throw new Error("no such account")
    return sessions.issue(accountProof(account, token), id)
  }
  const status = async (cookie: string) => (await get("/api/me", { Cookie: `${console.cookie}=${cookie}` })).status
  const lea = { email: "lea@example.com", name: "Léa", password: "long enough" }
  const [hers, his] = [
    session(accounts.create(lea, "member")),
    session(accounts.create({ ...lea, email: "tom@example.com", name: "Tom" }, "reader")),
  ]
  expect([await status(hers), await status(his)]).toEqual([200, 200])
  expect(await status(`a2.${hers.split(".").slice(1).join(".")}`), "her session is not his").toBe(401)
  accounts.remove(1)
  expect([await status(hers), await status(his)]).toEqual([401, 200])
  const back = accounts.create(lea, "member")
  expect(await status(hers), "invited again is another account").toBe(401)
  expect(await status(session(back))).toBe(200)
})

test("the vault is open for a quarter of an hour after a password, and only to its browser", async () => {
  const { console, login, get } = await opened(SIGN_IN)
  const one = cookieOf(await login(RIGHT))
  const proven = async (cookie: string) => (await get("/api/vault", { Cookie: `${console.cookie}=${cookie}` })).body
  expect(await proven(one)).toMatchObject({ proven: true })
  // Another second, another session of the same person.
  pass(5)
  expect(await proven(console.sessions.issue(console.entry?.proof ?? ""))).toMatchObject({ proven: false })
  pass(15 * 60)
  expect(await proven(one)).toMatchObject({ proven: false })
})

test("each write carries the vault's quarter of an hour further, and a minute takes only so many", async () => {
  const { console, login, address } = await opened(SIGN_IN)
  const headers = { Cookie: `${console.cookie}=${cookieOf(await login(RIGHT))}` }
  const write = async (name: string) =>
    ask(address, "POST", "/api/vault", { headers, body: { name, value: `valeur de ${name}` } })
  for (const name of ["un", "deux", "trois"]) {
    expect((await write(name)).status).toBe(200)
    pass(10 * 60)
  }
  pass(6 * 60)
  const closed = await write("quatre")
  expect(closed).toMatchObject({ status: 403, body: { locked: true, reauthenticate: true } })
  pass(60)
  const statuses: number[] = []
  while (statuses.length < 100 && statuses.at(-1) !== 429) statuses.push((await write("cinq")).status)
  expect(statuses.at(-1)).toBe(429)
  pass(60)
  expect((await write("cinq")).status, "a minute later, it is only locked again").toBe(403)
})

test("registering is counted per address, and refused past the hour's quota", async () => {
  const { address } = await opened(TOKEN)
  const register = (caller: string) =>
    ask(address, "POST", "/oauth/register", {
      headers: { "X-Forwarded-For": caller },
      body: { redirect_uris: ["https://claude.ai/cb"] },
    })
  for (let i = 0; i < 20; i += 1) expect((await register("203.0.113.1")).status).toBe(201)
  const refused = await register("203.0.113.1")
  expect([refused.status, refused.headers["retry-after"]]).toEqual([429, "3600"])
  expect((await register("203.0.113.2")).status).toBe(201)
  pass(3600)
  expect((await register("203.0.113.1")).status).toBe(201)
})

test("two consoles on two ports of one address keep their cookies apart", async () => {
  const consoles = [await opened({ keys: { PONOS_WEB_TOKEN: "one" } }), await opened({ keys: { PONOS_WEB_TOKEN: "two" } })]
  const jar: string[] = []
  for (const [i, secret] of ["one", "two"].entries()) {
    const given = (await consoles[i]?.get(`/?token=${secret}`))?.headers["set-cookie"]?.split(";")[0] ?? ""
    expect(given).toBe(`ponos_token_${consoles[i]?.console.bound.port}=${secret}`)
    jar.push(given)
  }
  for (const one of consoles) expect((await one.get("/api/me", { Cookie: jar.join("; ") })).status).toBe(200)
  const [first] = consoles
  expect((await first?.get("/api/me", { Cookie: `ponos_token=two; ${jar[0]}` }))?.status).toBe(200)
})

test("a body larger than any of ours, or a request Funnel relays, goes nowhere", async () => {
  const { address, get } = await opened(TOKEN)
  const headers = { Authorization: "Bearer tok" }
  const large = await ask(address, "POST", "/api/invitations", { headers, body: `"${"x".repeat(2_000_000)}"` })
  expect(large.status).toBe(413)
  expect((await get("/api/me", { ...headers, "Tailscale-Funnel-Request": "?1" })).status).toBe(404)
  expect((await get("/mcp", { "Tailscale-Funnel-Request": "?1" })).status).toBe(401)
})
