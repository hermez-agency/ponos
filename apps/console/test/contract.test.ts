/**
 * The contract: the installed console and the rewritten one, on one board, asked the same
 * things and answering the same — the status, the headers and the body.
 *
 * Two processes, as they are run, and nothing of either is replaced. What a request may
 * differ by is said once, in `alike`, beside; anything else that differs is a gap to close,
 * or one to write in notes/reecriture-typescript/parite.md.
 */

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { beginPause, keepPlaces, openDatabase, scheduling, schema } from "@ponos/db"
import { beforeAll, describe, expect, onTestFinished, test } from "vitest"

import { alike, both, called, form, from, holding, type Pair, pair, type Said, session } from "./comparing.ts"
import { type Answer, ask, type Asked, builtConsole, home, pythonConsole, seed } from "./support.ts"

const TOKEN = "a-token-somebody-chose"
const KEY = { Authorization: `Bearer ${TOKEN}` }
const HTML = { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" }

/** One field of a JSON answer. */
function token({ body }: Answer, name: string): string {
  return String((body as Record<string, unknown>)[name])
}

/** The number of an invitation just drawn. */
function drawnAs({ body }: Answer): number {
  return (body as { invitation: { id: number } }).invitation.id
}

/** The code a consent's redirect carries. */
function codeOf({ headers }: Answer): string {
  return new URL(headers["location"] ?? "").searchParams.get("code") ?? ""
}

/** An invitation taken, from an address of its own. */
function joining(code: string, email: string, password = "long enough"): Asked {
  return { headers: from(), body: { code, name: "Tom", email, password } }
}

const at = home('[web]\nurl = "https://ponos.example"\n', { PONOS_WEB_TOKEN: TOKEN })
const drawn = seed(at)
let consoles: Pair
beforeAll(async () => {
  consoles = await pair(at)
}, 60_000)

const { project, ticket, second: talked, public: publicId, workflow, run, over, entry, page_file: pageFile, files, talk, older, dropped } = drawn
const [pdf, notes, logo] = files
const NOBODY = "0".repeat(32)

describe("every reading answers what the Python answers", () => {
  test.each([
    [200, "/healthz"],
    [200, "/api/me"],
    [200, "/api/runner"],
    [200, "/api/context"],
    [200, "/api/mcp"],
    [200, "/api/machine"],
    [200, "/api/desktop"],
    [200, "/api/accounts"],
    [200, "/api/notifications"],
    [200, "/api/triggers"],
    [200, "/api/vault"],
    [200, `/api/vault/${entry}/history`],
    [404, "/api/vault/nothing/history"],
    [200, "/api/memories"],
    [200, "/api/memories?scope=global"],
    [200, `/api/memories?scope=${project}&kind=project`],
    [200, "/api/memories?status=proposed"],
    [200, "/api/memories?search=PNPM"],
    [200, "/api/activity"],
    [200, "/api/activity?per_page=3"],
    [200, "/api/activity?per_page=3&page=2"],
    [200, "/api/activity?per_page=0&page=-1"],
    [400, "/api/activity?per_page=x"],
    [200, `/api/activity?project=${project}&type=ticket.created,session.done`],
    [200, "/api/activity?type=vault.created,nonsense"],
    [200, "/api/activity?since=2026-11-03T00:00:00%2B00:00&until=2026-11-06T00:00:00%2B00:00"],
    [200, "/api/library"],
    [200, `/api/library?project=${project}`],
    [200, "/api/library?tag=été&search=NOTES".replace("été", encodeURIComponent("été"))],
    [200, `/api/library/${pdf}/file`],
    [200, `/api/library/${pdf}/file?download=1`],
    [200, `/api/library/${notes}/file`],
    [200, `/api/library/${logo}/file`],
    [404, "/api/library/999/file"],
    [400, "/api/library/x/file"],
    [200, "/api/goals"],
    [200, "/api/statistics?from=2026-11-01&to=2026-11-30"],
    [200, "/api/spending.csv?from=2026-11-01&to=2027-02-01"],
    [200, "/api/workflows"],
    [200, `/api/workflows/${workflow}`],
    [404, `/api/workflows/${NOBODY}`],
    [200, `/api/workflow-runs/${run}`],
    [200, `/api/workflow-runs/${over}`],
    [404, `/api/workflow-runs/${NOBODY}`],
    [200, `/api/tickets/${ticket}/audit`],
    [200, `/api/tickets/${publicId}/audit`],
    [200, `/api/tickets/${publicId?.toLowerCase()}/audit`],
    [200, `/api/tickets/${NOBODY}/audit`],
    [200, `/api/tickets/${ticket}/previews/accueil-1.png`],
    [404, `/api/tickets/${ticket}/previews/nothing.png`],
    [404, `/api/tickets/${ticket}/previews/..%2F..%2Fponos.db`],
    [200, `/api/tickets/${talked}`],
    [404, `/api/tickets/${NOBODY}`],
    [404, "/api/tickets/PON-999"],
    [200, `/api/tickets/${ticket}/runs`],
    [200, `/api/tickets/${talked}/runs`],
    [200, `/api/tickets/${talked}/talk`],
    [200, `/api/tickets/${NOBODY}/talk`],
    [200, "/api/runs/1/steps"],
    [200, "/api/runs/1/steps?limit=2"],
    [200, "/api/runs/1/steps?limit=2&before=4"],
    [200, "/api/runs/1/steps?after=3&limit=0"],
    [400, "/api/runs/1/steps?after=x"],
    [404, "/api/runs/999/steps"],
    [404, "/api/runs/x/steps"],
    [200, "/api/logs"],
    [200, "/api/logs?ticket=1a2b3c4d"],
    [200, "/api/logs?ticket=nobody"],
    [200, "/api/logs/20261109-100000-1a2b3c4d.jsonl"],
    [404, "/api/logs/20261101-100000-1a2b3c4d.jsonl"],
    [404, "/api/logs/x.jsonl"],
    [404, "/api/logs/ponos.log"],
    [404, "/api/logs/..%2Fponos.db"],
    [200, "/api/history"],
    [200, "/api/service-log"],
    [200, "/api/service-log?lines=2"],
    [200, "/api/service-log?lines=0"],
    [200, "/api/service-log?lines=-3"],
    [200, `/api/files/${pageFile}`],
    [404, `/api/files/${NOBODY}`],
    [200, "/api/chat"],
    [200, "/api/chat/sessions"],
    [200, `/api/chat/sessions?q=${encodeURIComponent("L’ÉTÉ")}`],
    [200, "/api/chat/sessions?q=treize"],
    [200, "/api/chat/sessions?q=co"],
    [200, "/api/chat/sessions?q=100%25"],
    [200, "/api/chat/models"],
    [200, `/api/chat/models?id=${talk}`],
    [404, "/api/chat/models?id=nobody"],
    [200, `/api/chat/${talk}`],
    [200, `/api/chat/${older}`],
    [200, "/api/chat/0123456789ab"],
    [404, "/api/chat/not-a-name"],
    [200, `/api/chat/${talk}/agui`],
    [200, `/api/chat/${older}/agui`],
    [200, "/api/chat/0123456789ab/agui"],
    [200, `/api/chat/attachments/${dropped}`],
    [404, "/api/chat/attachments/0123456789ab"],
    [404, "/api/chat/attachments/x"],
    [200, "/api/settings/folder"],
    [200, "/api/settings/folder?path=/"],
    [200, "/api/settings/folder?path=/usr/b"],
    [200, "/api/settings/folder?path=~/."],
    [200, "/api/settings/folder?path=/nowhere/at-all"],
    [200, "/.well-known/oauth-protected-resource"],
    [200, "/.well-known/oauth-protected-resource/mcp"],
    [200, "/.well-known/oauth-authorization-server"],
    [200, "/.well-known/openid-configuration"],
    [404, "/.well-known/nothing"],
    [200, "/invite?code=nothing"],
    [401, "/mcp"],
  ])("%i %s", async (status, path) => {
    // Said here too: two consoles that refuse everything answer alike.
    expect((await both(consoles, "GET", path, { headers: KEY })).built.status).toBe(status)
  })
})

/** An answer whose parts are objects, as a page reads them. */
type Parts = Record<string, Record<string, unknown>>

describe("the projects, the settings and the runner", () => {
  const board = home('[web]\nurl = "https://ponos.example"\n\n[runner]\nmodel = "opus"\nlanguage = "fr"\n\n[budget]\ndaily_usd = 20\n', {
    PONOS_WEB_TOKEN: TOKEN,
  })
  const { project: shop, notes: elsewhere, drawn: pictured, digest } = seed(board, "cards")
  let asked: Pair
  beforeAll(async () => {
    asked = await pair(board)
  }, 60_000)

  test.each([
    [200, "/api/projects"],
    [200, "/api/projects/check"],
    [200, "/api/projects/check?repository=acme/shop&path=/nowhere"],
    [200, "/api/projects/check?repository=not%20one"],
    [200, "/api/projects/check?path=relative"],
    [200, `/api/projects/${shop}`],
    [200, `/api/projects/${elsewhere}`],
    [200, `/api/projects/${"0".repeat(31)}1`],
    [404, `/api/projects/${NOBODY.replaceAll("0", "a")}`],
    [200, `/api/projects/${shop}/brief`],
    [200, `/api/projects/${elsewhere}/brief`],
    [502, `/api/projects/${NOBODY.replaceAll("0", "a")}/brief`],
    [200, `/api/projects/${shop}/notes`],
    [200, `/api/projects/${NOBODY.replaceAll("0", "a")}/notes`],
    [200, `/api/projects/${pictured}/image/icon`],
    [404, `/api/projects/${pictured}/image/cover`],
    [404, `/api/projects/${pictured}/image/x`],
    [404, `/api/projects/${NOBODY.replaceAll("0", "a")}/image/icon`],
    [200, "/api/settings"],
    [404, "/api/update"],
    [200, `/api/schedules/${digest}/activity`],
    [404, `/api/schedules/${NOBODY}/activity`],
    [200, "/api/statistics"],
    [200, "/api/statistics?from=2026-11-01&to=2026-11-30"],
    [200, "/api/statistics?from=2026-09-15&to=2026-12-31&project=Boutique"],
    [200, "/api/statistics?from=2026-11-01&to=2026-11-30&project=nobody"],
    [400, "/api/statistics?from=2026-11-30&to=2026-11-01"],
    [400, "/api/statistics?from=2020-11-30&to=2026-11-01"],
    [400, "/api/statistics?from=hier"],
    [200, "/api/spending.csv"],
    [200, "/api/spending.csv?month=2026-11"],
    [200, "/api/spending.csv?from=2020-01-01&to=2020-02-01"],
    [200, "/api/spending.csv?from=2026-11-01&to=2027-02-01&project=BOUTIQUE"],
    [200, `/api/spending.csv?from=2026-11-01&to=2027-02-01&project=${elsewhere}`],
    [404, "/api/spending.csv?project=nobody"],
    [400, "/api/spending.csv?month=2026-13"],
    [400, "/api/spending.csv?month=novembre"],
  ])("%i %s", async (status, path) => {
    expect((await both(asked, "GET", path, { headers: KEY })).built.status).toBe(status)
  })

  test("the goals, and how far their tickets have gone", async () => {
    // The Python counts the tickets of the board it last read, and reads none for this page.
    await ask(asked.python, "GET", "/api/board", { headers: KEY })
    const { built } = await both(asked, "GET", "/api/goals", { headers: KEY })
    const [goal] = (built.body as { goals: Record<string, unknown>[] }).goals
    expect(goal).toMatchObject({ name: "Vendre", projects: ["Boutique"], tickets: { ready: 1 } })
  })

  /** What both say but for `own`: what each console is the only one to know of itself, alone and without a daemon. */
  async function alikeBut(path: string, own: (body: Parts) => unknown) {
    const [python, built] = await Promise.all([asked.python, asked.built].map((address) => ask(address, "GET", path, { headers: KEY })))
    expect([python?.status, built?.status]).toEqual([200, 200])
    const bodies = [python, built].map((answer) => structuredClone(answer?.body) as Parts)
    const owned = bodies.map(own)
    expect(bodies[1]).toEqual(bodies[0])
    return owned
  }

  test("a project's settings, but for the browser that only the daemon can look for", async () => {
    for (const id of [shop, elsewhere, NOBODY]) {
      const missing = await alikeBut(`/api/projects/${id}/settings`, ({ browser }) => {
        const said = browser?.["missing"]
        delete browser?.["missing"]
        return said
      })
      expect(missing[1]).toBe("")
    }
  })

  test("the state of the runner, but for the program that is running", async () => {
    await sameState()
    // A daemon at work, played by this process: its lock, and what it says of its places.
    const daemon = scheduling(board.state)
    onTestFinished(daemon.release)
    const written = openDatabase(join(board.state, "ponos.db"))
    onTestFinished(() => written.close())
    const worked = { ticket: "1a2b3c4d", title: "Un ticket", project: "Boutique" }
    const places = {
      width: 3,
      per_project: 2,
      free: 2,
      busy: [{ ...worked, kind: "code", since: 1_794_000_000 }],
      projects: { Notes: { busy: 0, limit: 2 }, Boutique: { busy: 1, limit: 2 } },
      queue: [{ ...worked, why: "places", detail: "2" }],
    }
    keepPlaces(written, { pid: process.pid, ...places })
    expect(await sameState()).toMatchObject({ running: true, places: { ...places, projects: [{ name: "Boutique" }, { name: "Notes" }] } })
    // One that died left them there.
    keepPlaces(written, { pid: 1, ...places })
    expect(await sameState()).toMatchObject({ places: { busy: [], queue: [] } })
    written.write((orm) => orm.insert(schema.waits).values({ what: "spent", until: 4_000_000_000 }).run())
    beginPause(board.state, { mode: "drain" })
    expect(await sameState()).toMatchObject({ credits: 4_000_000_000, pause: { mode: "drain" } })
  })

  async function sameState() {
    let state: Record<string, unknown> = {}
    const [python, built] = await alikeBut("/api/state", (body) => {
      const { upgrade, version, commands } = body
      state = body
      for (const key of ["upgrade", "version", "commands"]) delete body[key]
      return { version: String(version).split("+")[1], keys: Object.keys(upgrade ?? {}), commands: Object.values(commands ?? {}) }
    })
    const { commands: all, ...same } = python as { commands: unknown[] }
    // `sync` is a command of the Python alone.
    expect(built).toEqual({ ...same, commands: all.filter((one) => one !== "sync") })
    return state
  }
})

describe("the door refuses what the Python's refuses", () => {
  test.each<[number, string, string, Record<string, string>]>([
    [401, "GET", "/", {}],
    [401, "GET", "/", { "Accept-Language": "fr-FR,fr;q=0.9" }],
    [401, "GET", "/?token=wrong", from()],
    [401, "GET", "/", { Cookie: "ponos_token=another" }],
    [401, "GET", "/nowhere", HTML],
    [401, "GET", "/api/me", {}],
    [401, "GET", "/api/inconnu", {}],
    [401, "GET", "/openapi.json", {}],
    [401, "GET", "/api/me", { Authorization: "Bearer wrong", ...from() }],
    [401, "POST", "/api/invitations", {}],
    [404, "POST", "/api/login", {}],
    [403, "POST", "/api/login", { "X-Ponos": "" }],
    [404, "POST", "/api/setup", {}],
    [200, "HEAD", "/healthz", {}],
    [200, "GET", "/healthz/", {}],
    [401, "HEAD", "/", {}],
    [303, "GET", `/?token=${TOKEN}`, {}],
    [303, "GET", `/?view=console/projects/list&token=${TOKEN}&variant=table`, { "X-Forwarded-Proto": "https" }],
    [200, "GET", "/api/me", { Cookie: `ponos_token=${TOKEN}` }],
    [200, "HEAD", "/api/setup", { Cookie: `ponos_token=${TOKEN}` }],
    [404, "GET", "/docs", { Cookie: `ponos_token=${TOKEN}` }],
    [200, "GET", "/api/me", { ...KEY, "X-Forwarded-Proto": "https" }],
    [200, "GET", "/api/me/", KEY],
    [404, "GET", "/api/inconnu", { ...KEY, ...HTML }],
    [404, "GET", "/nowhere", KEY],
    [404, "GET", "/%C3%A9t%C3%A9", KEY],
    [403, "GET", "/api/me", { ...KEY, Host: "evil.example" }],
    [403, "GET", "/healthz", { Host: "evil.example" }],
    [200, "GET", "/api/me", { ...KEY, Host: "ponos.example" }],
    [200, "GET", "/api/me", { ...KEY, Origin: "http://evil.example" }],
    [403, "POST", "/api/invitations", { ...KEY, Origin: "http://evil.example" }],
    [403, "POST", "/api/invitations", { ...KEY, Origin: "null" }],
    [403, "POST", "/api/invitations", { ...KEY, "X-Ponos": "" }],
    [303, "GET", "/objectifs", { ...KEY, ...HTML }],
    [303, "GET", "/reglages/", { ...KEY, ...HTML }],
    [303, "GET", `/tickets/${ticket}`, { ...KEY, ...HTML }],
    [303, "GET", `/tickets/${publicId}`, { ...KEY, ...HTML }],
    [303, "GET", `/tickets/${NOBODY}`, { ...KEY, ...HTML }],
  ])("%i %s %s", async (status, method, path, headers) => {
    const { built } = await both(consoles, method, path, { headers, ...(method === "POST" && { body: {} }) })
    expect(built.status).toBe(status)
  })

  test("the page's own address may write, and so may the one `web.url` names", async () => {
    for (const origin of [null, "https://ponos.example"]) {
      const said = (address: string) => ({ headers: { ...KEY, Origin: origin ?? address }, body: { role: "nobody" } })
      const { built } = await both(consoles, "POST", "/api/invitations", said)
      expect(built.status).toBe(400)
    }
  })

  test("a right token waits after a wrong one, and the console's cookie does not", async () => {
    const caller = from()
    const wrong = await both(consoles, "GET", "/api/me", { headers: { Authorization: "Bearer nope", ...caller } })
    const right = await both(consoles, "GET", "/api/me", { headers: { ...KEY, ...caller } })
    const cookie = await both(consoles, "GET", "/api/me", { headers: { Cookie: `ponos_token=${TOKEN}`, ...caller } })
    expect([wrong, right, cookie].map(({ built }) => built.status)).toEqual([401, 429, 200])
    expect(right.built.headers["retry-after"]).toBe("1")
  })
})

describe("the MCP server's keys are given as the Python gives them", () => {
  const callback = "https://claude.ai/api/mcp/auth_callback"
  const verifier = "v".repeat(50)
  const FORM = { "Content-Type": "application/x-www-form-urlencoded", "X-Ponos": "" }
  const asking = {
    response_type: "code",
    client_id: drawn["client"] ?? "",
    redirect_uri: callback,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    scope: "read write",
    state: "s-1",
  }
  test.each<[number, unknown]>([
    [201, { client_name: "Un client", redirect_uris: [callback] }],
    [201, { redirect_uris: ["http://127.0.0.1:4711/cb"], token_endpoint_auth_method: "client_secret_post" }],
    [400, { redirect_uris: ["http://evil.example/cb"] }],
    [400, { redirect_uris: [] }],
    [400, {}],
    [400, "not JSON"],
    [400, "[]"],
  ])("a registration: %i %j", async (status, body) => {
    const { built } = await both(consoles, "POST", "/oauth/register", { headers: from(), body }, true)
    expect(built.status).toBe(status)
  })

  test.each<[number, Record<string, string>, Record<string, string>]>([
    [200, {}, {}],
    [200, {}, { "Accept-Language": "fr" }],
    [200, { scope: "read" }, KEY],
    [200, { state: "" }, KEY],
    [400, { redirect_uri: "https://evil.example/cb" }, {}],
    [400, { client_id: "nobody" }, {}],
    [302, { code_challenge_method: "plain" }, {}],
    [302, { response_type: "token" }, {}],
    [302, { code_challenge: "" }, {}],
    [302, { scope: "everything" }, {}],
  ])("a consent asked: %i %j %j", async (status, given, headers) => {
    const { built } = await both(consoles, "GET", `/oauth/authorize?${form({ ...asking, ...given })}`, { headers })
    expect(built.status).toBe(status)
  })

  const decided = (fields: Record<string, string>, headers: Record<string, string> = {}): Said => (address) => ({
    headers: { ...FORM, Origin: address, ...headers },
    body: form({ ...asking, ...fields }),
  })

  test("a consent refused, forged, or without the way in", async () => {
    const answers = [
      await both(consoles, "POST", "/oauth/authorize", decided({ decision: "deny", token: TOKEN })),
      await both(consoles, "POST", "/oauth/authorize", decided({ decision: "allow", token: "nope" }, from())),
      await both(consoles, "POST", "/oauth/authorize", decided({ decision: "allow" }, from())),
      await both(
        consoles,
        "POST",
        "/oauth/authorize",
        decided({ decision: "allow", token: TOKEN }, { Origin: "http://evil.example" }),
      ),
    ]
    expect(answers.map(({ built }) => built.status)).toEqual([302, 401, 401, 403])
  })

  test("a code is good once and with its verifier, and a refresh turns over", async () => {
    const consented = async (fields: Record<string, string> = {}) => {
      const given = await both(consoles, "POST", "/oauth/authorize", decided({ decision: "allow", token: TOKEN, ...fields }), true)
      expect(given.built.status).toBe(302)
      // Each code to the other console: they are drawn on one board, and either takes it.
      return { python: codeOf(given.built), built: codeOf(given.python) }
    }
    const exchanged = (codes: { python: string; built: string }, fields: Record<string, string>) =>
      both(
        consoles,
        "POST",
        "/oauth/token",
        (address) => {
          const own = address === consoles.python ? codes.python : codes.built
          const named = fields["grant_type"] === "refresh_token" ? { refresh_token: own } : { code: own }
          return { headers: FORM, body: form({ client_id: asking.client_id, ...named, ...fields }) }
        },
        true,
      )
    const exchange = { grant_type: "authorization_code", redirect_uri: callback, code_verifier: verifier }

    const spent = await consented()
    expect((await exchanged(spent, { ...exchange, code_verifier: "w".repeat(50) })).built.status).toBe(400)
    expect((await exchanged(spent, exchange)).built.status).toBe(400)

    const kept = await exchanged(await consented({ write: "1" }), exchange)
    expect(kept.built.body).toMatchObject({ scope: "read write", token_type: "Bearer" })
    const refresh = { python: token(kept.python, "refresh_token"), built: token(kept.built, "refresh_token") }
    const turned = await exchanged(refresh, { grant_type: "refresh_token" })
    expect(turned.built.status).toBe(200)
    const used = { headers: { Authorization: `Bearer ${token(turned.python, "access_token")}` } }
    expect((await both(consoles, "GET", "/mcp", used)).built.status).toBe(405)
    // Presented twice: copied. The whole client goes with it, on both.
    const again = { python: refresh.python, built: refresh.python }
    expect((await exchanged(again, { grant_type: "refresh_token" })).built.status).toBe(400)
    expect((await both(consoles, "GET", "/mcp", used)).built.status).toBe(401)
  })

  test("a key read on both, and what a form may get wrong", async () => {
    const key = { Authorization: `Bearer ${drawn["reading"]}` }
    expect((await both(consoles, "GET", "/mcp", { headers: key })).built.status).toBe(405)
    expect((await both(consoles, "POST", "/mcp", { headers: key, body: "not JSON" })).built.status).toBe(400)
    expect((await both(consoles, "POST", "/mcp", { headers: KEY, body: {} })).built.status).toBe(401)
    const client = { client_id: asking.client_id }
    for (const [status, fields] of [
      [401, {}],
      [400, { ...client, grant_type: "password" }],
      [400, { ...client, grant_type: "refresh_token", refresh_token: "nope" }],
    ] as const) {
      const { built } = await both(consoles, "POST", "/oauth/token", { headers: FORM, body: form(fields) })
      expect(built.status).toBe(status)
    }
  })
})

describe("a console opened by an email, and shared", () => {
  const PASSWORD = "one I remember"
  const shared = home('[web]\nemail = "salva@example.com"\n', { PONOS_WEB_PASSWORD: PASSWORD })
  let signed: Pair
  beforeAll(async () => {
    signed = await pair(shared)
  }, 60_000)

  const login = (email: string, password: string, headers: Record<string, string> = from()) =>
    both(signed, "POST", "/api/login", { headers, body: { email, password } }, true)

  test("the page that asks, and what a form gets wrong", async () => {
    expect((await both(signed, "GET", "/")).built.status).toBe(401)
    expect((await both(signed, "GET", "/", { headers: { "Accept-Language": "fr" } })).built.status).toBe(401)
    expect((await login("salva@example.com", "wrong")).built.status).toBe(401)
    for (const body of ["not JSON", "[]", {}, { email: 3 }]) {
      const { built } = await both(signed, "POST", "/api/login", { headers: from(), body })
      expect([400, 401]).toContain(built.status)
    }
  })

  test("a session given by the one opens the other, over HTTPS too", async () => {
    const given = await login("Salva@Example.com", PASSWORD)
    const https = { ...from(), "X-Forwarded-Proto": "https" }
    const secure = await login("salva@example.com", PASSWORD, https)
    expect(secure.built.headers["set-cookie"]).toContain("; Secure")
    for (const cookie of [session(given.python), session(given.built)]) {
      const { built } = await both(signed, "GET", "/api/me", holding(cookie))
      expect(built.body).toMatchObject({ email: "salva@example.com", role: "admin", owner: true })
    }
    // The password typed opened the vault, on the console it was typed in.
    expect((await ask(signed.built, "GET", "/api/vault", holding(session(given.built))(signed.built))).body).toMatchObject({
      proven: true,
    })
  })

  test("an invitation makes one account, and a role is what it may do", async () => {
    const owner = session((await login("salva@example.com", PASSWORD)).python)
    const invited = async (role: string) => {
      const { python, built } = await both(signed, "POST", "/api/invitations", holding(owner, { role }), true)
      return [python, built].map(({ body }) => new URL((body as { link: string }).link).searchParams.get("code") ?? "")
    }
    const [first = "", second = ""] = await invited("reader")
    for (const code of [first, second]) {
      expect((await both(signed, "GET", `/invite?code=${code}`)).built.body).toContain("<form")
    }
    const short = await both(signed, "POST", "/api/invite", joining(first, "tom@example.com", "short"))
    expect(short.built.status).toBe(400)
    // Each console makes one: the other's link is spent on both.
    const theirs = await ask(signed.python, "POST", "/api/invite", joining(first, "tom@example.com"))
    const ours = await ask(signed.built, "POST", "/api/invite", joining(second, "lea@example.com"))
    expect([theirs.status, ours.status]).toEqual([200, 200])
    expect(alike(ours, signed.built, true).headers).toEqual(alike(theirs, signed.python, true).headers)
    for (const code of [first, second]) {
      expect((await both(signed, "POST", "/api/invite", joining(code, "x@example.com"))).built.status).toBe(403)
    }

    for (const cookie of [session(theirs), session(ours)]) {
      const { built } = await both(signed, "GET", "/api/me", holding(cookie))
      expect(built.body).toMatchObject({ role: "reader", owner: false, shared: true })
      for (const [method, path] of [
        ["GET", "/api/accounts"],
        ["GET", "/api/vault"],
        ["GET", "/api/settings/folder"],
        ["POST", "/api/invitations"],
        ["POST", "/api/tickets"],
        ["POST", "/api/settings"],
        ["GET", "/api/browser"],
        ["POST", "/api/browser/reset"],
        ["POST", "/api/browser/live/s1"],
        ["GET", "/api/setup/summary"],
        ["POST", "/api/github/connect"],
        ["POST", "/api/disk/clean"],
        ["GET", "/api/%61ccounts"],
        ["GET", "/api/accounts/"],
      ] as const) {
        const refused = await both(signed, method, path, holding(cookie, method === "POST" ? {} : undefined))
        expect(refused.built.status, `${method} ${path}`).toBe(403)
      }
      // The bell is a reader's too.
      const phone = { endpoint: "https://push.example.test/send/a", keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) }, label: "iPhone" }
      const { built: rung } = await both(signed, "POST", "/api/push/subscribe", holding(cookie, phone), true)
      expect(rung.body).toMatchObject({ devices: [{ label: "iPhone", who: cookie === session(theirs) ? "tom@example.com" : "lea@example.com" }] })
    }

    const listed = await both(signed, "GET", "/api/accounts", holding(owner))
    const { accounts } = listed.built.body as { accounts: { id: number }[] }
    const [, tom] = accounts
    const role = (given: unknown) => both(signed, "POST", `/api/accounts/${tom?.id}/role`, holding(owner, given))
    expect((await role({ role: "member" })).built.body).toMatchObject({ role: "member" })
    expect((await role({ role: "owner" })).built.status).toBe(400)
    for (const odd of [3, true, null, ["member"]]) expect((await role({ role: odd })).built.status).toBe(400)
    expect((await both(signed, "POST", "/api/accounts/999/role", holding(owner, { role: "member" }))).built.status).toBe(404)
    // A link withdrawn, each console its own; then neither has the other's.
    const links = await both(signed, "POST", "/api/invitations", holding(owner, { role: "member" }), true)
    const [one, other] = [drawnAs(links.python), drawnAs(links.built)]
    const withdraw = (address: string, id: number) =>
      ask(address, "POST", `/api/invitations/${id}/delete`, holding(owner)(address))
    const [byPython, byOurs] = [await withdraw(signed.python, one), await withdraw(signed.built, other)]
    expect(alike(byOurs, signed.built, false)).toEqual(alike(byPython, signed.python, false))
    expect(byOurs.status).toBe(200)
    expect((await both(signed, "POST", `/api/invitations/${one}/delete`, holding(owner))).built.status).toBe(404)
    // Deleted on the one, and signed out of both.
    const gone = await ask(signed.built, "POST", `/api/accounts/${tom?.id}/delete`, holding(owner)(signed.built))
    expect(gone.status).toBe(200)
    expect((await both(signed, "POST", `/api/accounts/${tom?.id}/delete`, holding(owner))).built.status).toBe(404)
    expect((await both(signed, "GET", "/api/me", holding(session(theirs)))).built.status).toBe(401)
    expect((await both(signed, "GET", "/api/me", holding(session(ours)))).built.status).toBe(200)
  })
})

describe("the first connection", () => {
  const CLAIM = { email: "me@example.com", password: "one I remember", confirm: "one I remember" }
  // A console is claimed once: a home for each.
  const [theirs, ours] = [home(""), home("")]
  let fresh: Pair
  let code = ""
  beforeAll(async () => {
    const [python, built] = await Promise.all([pythonConsole(theirs, "K7Q2-M9XD"), builtConsole(ours, (said) => {
      code = /code {2}(\S+)/.exec(said)?.[1] ?? ""
    })])
    fresh = { python, built }
  }, 60_000)

  test("is offered, and nothing else of the console is", async () => {
    // The version is the package's until the switch — see parite.md.
    const [python, built] = [await ask(fresh.python, "GET", "/api/setup"), await ask(fresh.built, "GET", "/api/setup")]
    expect({ ...(built.body as object), version: "" }).toEqual({ ...(python.body as object), version: "" })
    expect(built.body).toMatchObject({ claimed: false, signed_in: false, code: false, code_drawn: true })
    expect((await both(fresh, "GET", "/api/me")).built.status).toBe(401)
    expect((await both(fresh, "POST", "/api/login", { body: CLAIM })).built.status).toBe(404)
  })

  test("asks its code from outside this machine, and is over once it is taken", async () => {
    const claim = (given: object, headers: Record<string, string> = {}): Said => (address) => ({
      headers,
      body: { ...CLAIM, code: address === fresh.python ? "k7q2m9xd" : code.toLowerCase(), ...given },
    })
    const wrong = from()
    expect((await both(fresh, "POST", "/api/setup", claim({ code: "AAAA-BBBB" }, wrong))).built.status).toBe(403)
    expect((await both(fresh, "POST", "/api/setup", claim({}, wrong))).built.status).toBe(429)
    for (const given of [{ email: "me" }, { password: "short" }, { confirm: "another" }]) {
      expect((await both(fresh, "POST", "/api/setup", claim(given, from()))).built.status).toBe(400)
    }
    const taken = await both(fresh, "POST", "/api/setup", claim({ rules: "Réponds en français." }, from()), true)
    expect(taken.built.status).toBe(200)
    expect(taken.built.headers["set-cookie"]).toMatch(/^ponos_token_\d+=\d{10}\./)
    expect((await both(fresh, "POST", "/api/setup", claim({}, from()))).built.status).toBe(404)
    expect((await both(fresh, "GET", "/")).built.status).toBe(401)
    expect((await both(fresh, "POST", "/api/login", { body: CLAIM }, true)).built.status).toBe(200)
    expect(readFileSync(join(ours.config, "config.toml"), "utf8")).toBe(readFileSync(join(theirs.config, "config.toml"), "utf8"))
  })
})

const message = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: "a", method, ...(params !== undefined && { params }) })

const told = (name: string, args: Record<string, unknown> = {}) => called(consoles, drawn["reading"] ?? "", name, args)

describe("the MCP server says what the Python's says", () => {
  const board = home('[web]\nurl = "https://ponos.example"\nemail = "salva@example.com"\npassword = "long enough"\n\n[runner]\nmodel = "opus"\nlanguage = "fr"\n\n[budget]\ndaily_usd = 20\n', {
    PONOS_WEB_TOKEN: TOKEN,
  })
  const its = seed(board, "cards")
  const sorted = home('[runner]\nlanguage = "fr"\n', { PONOS_WEB_TOKEN: TOKEN })
  const waits = seed(sorted, "waiting")
  let asked: Pair
  let waited: Pair
  beforeAll(async () => {
    ;[asked, waited] = await Promise.all([pair(board), pair(sorted)])
  }, 60_000)

  const headers = { Authorization: `Bearer ${its["writing"]}` }
  const say = (body: unknown) => both(asked, "POST", "/mcp", { headers, body })

  const introduced = async (version: string) => {
    const said = message("initialize", { protocolVersion: version })
    const answers = await Promise.all([asked.python, asked.built].map((address) => ask(address, "POST", "/mcp", { headers, body: said })))
    const [theirs, ours] = answers.map(({ body }) => {
      const { serverInfo, ...rest } = (body as { result: { serverInfo: Record<string, unknown> } }).result
      expect(serverInfo["version"]).toMatch(/^\d+\.\d+/)
      return { ...rest, serverInfo: { ...serverInfo, version: "" } }
    })
    expect(ours).toEqual(theirs)
    return ours as { protocolVersion?: string } | undefined
  }

  test("who it is, but for the version that runs", async () => {
    expect((await introduced("2025-03-26"))?.protocolVersion).toBe("2025-03-26")
    expect((await introduced("1999-01-01"))?.protocolVersion).toBe("2025-11-25")
  })

  const listed = async (key = "") => {
    const { built } = await both(asked, "POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body: message("tools/list") })
    return (built.body as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } }).result.tools
  }

  test("its 33 tools, with their words and their fields, in their order; a reader is shown those that read", async () => {
    const [all, read] = [await listed(its["writing"]), await listed(its["reading"])]
    expect(all).toHaveLength(33)
    expect(read).toEqual(all.filter(({ annotations }) => annotations.readOnlyHint))
  })

  const status = async (body: unknown) => (await say(body)).built.status

  test("the protocol, and what it makes of what is no part of it", async () => {
    expect(await status(message("ping"))).toBe(200)
    expect(await status({ jsonrpc: "2.0", method: "notifications/initialized" })).toBe(202)
    expect(await status({ jsonrpc: "2.0", id: 4, result: {} })).toBe(202)
    expect(await status([])).toBe(202)
    for (const body of [
      [message("ping"), { jsonrpc: "2.0", method: "x" }, 3, message("nothing")],
      3,
      null,
      { id: 1, method: "ping" },
      message("nothing"),
      message("ping", "x"),
      message("ping", [1]),
      message("ping", []),
      message("tools/call"),
      message("tools/call", { name: "drop_everything" }),
      message("tools/call", { name: "whoami", arguments: [1] }),
    ]) {
      expect(await status(body), JSON.stringify(body)).toBe(200)
    }
    expect((await both(asked, "POST", "/mcp", { headers, body: "x".repeat(300_000) })).built.status).toBe(413)
  })

  test("whose console it is, but for the version", async () => {
    for (const key of ["reading", "writing"]) {
      const said = await Promise.all(
        [asked.python, asked.built].map(async (address) => {
          const call = message("tools/call", { name: "whoami" })
          const { body } = await ask(address, "POST", "/mcp", { headers: { Authorization: `Bearer ${its[key]}` }, body: call })
          const { version: _version, console: reached, ...rest } = (body as { result: { structuredContent: Record<string, unknown> } }).result.structuredContent
          expect(reached).toBe(address)
          return rest
        }),
      )
      expect(said[1]).toEqual(said[0])
      expect(said[1]).toMatchObject({ email: "salva@example.com", waiting_for_you: 2, client: key === "reading" ? "Lecteur" : "Auteur" })
    }
  })

  test.each<[string, Record<string, unknown>?]>([
    ["list_projects"],
    ["list_tasks"],
    ["list_tasks", { limit: 200 }],
    ["list_tasks", { project: "boutique", status: "done", limit: 3 }],
    ["list_tasks", { project: its["notes"] }],
    ["list_tasks", { waiting_for_you: true }],
    ["get_task", { task: its["held"] }],
    ["get_task", { task: its["review"] }],
    ["get_task", { task: its["review"]?.slice(-8) }],
    ["get_task", { task: its["held"]?.toUpperCase() }],
    ["runner_status"],
    ["runner_status", { days: 366 }],
    ["list_ideas"],
    ["list_goals"],
    ["list_schedules"],
    ["list_schedules", { project: "Boutique" }],
    ["list_schedules", { project: "Notes" }],
    ["list_memories"],
    ["list_library"],
    ["list_skills"],
    ["list_skills", { project: "Boutique" }],
  ])("%s %j", async (name, args) => {
    expect((await called(asked, its["reading"] ?? "", name, args)).isError).toBe(false)
  })

  const decided = (name: string, args: Record<string, unknown> = {}) => called(waited, waits["reading"] ?? "", name, args)

  test("the memories, the library and a ticket that talked", async () => {
    const found = async (name: string, list: string, args?: Record<string, unknown>) => {
      const { structuredContent = {} } = await told(name, args)
      return (structuredContent[list] as unknown[]).length
    }
    expect(await found("list_memories", "memories")).toBe(2)
    expect(await found("list_memories", "memories", { project: "ete & CO", kind: "project" })).toBe(1)
    expect(await found("list_memories", "memories", { status: "accepted", search: "PHRASES" })).toBe(1)
    expect(await found("list_library", "files")).toBe(3)
    expect(await found("list_library", "files", { tag: "zoo", search: "notes" })).toBe(1)
    expect(await found("list_library", "files", { project: "beta" })).toBe(2)
    await told("get_library_file", { id: pdf })
    expect((await told("get_library_file", { id: 999 })).isError).toBe(true)
    const blocked = await told("get_task", { task: publicId?.toLowerCase().replace(/\d+$/, "2") })
    expect(blocked.structuredContent).toMatchObject({ question: expect.stringContaining("Où ?"), runs: [{}, {}] })
  })

  test("what unblocks a task, and the ideas by their state", async () => {
    for (const name of ["asked", "split", "conflict", "crashed", "quiet", "review", "accepted"]) {
      expect((await decided("list_solutions", { task: waits[name] })).isError, name).toBe(false)
    }
    expect((await decided("list_solutions", { task: waits["ready"] })).isError).toBe(true)
    expect((await decided("list_ideas", { project: "boutique" })).structuredContent?.["ideas"]).toHaveLength(4)
    expect((await decided("list_ideas")).structuredContent?.["ideas"]).toHaveLength(2)
    expect((await decided("list_ideas", { status: "discarded" })).structuredContent?.["ideas"]).toEqual([])
  })

  test.each<[string, Record<string, unknown>]>([
    ["get_task", {}],
    ["get_task", { task: "" }],
    ["get_task", { task: "???" }],
    ["get_task", { task: "PON-9999" }],
    ["get_task", { task: "ffffffff" }],
    ["get_task", { task: "abc" }],
    ["list_tasks", { nothing: 1, also: 2 }],
    ["list_tasks", { project: "Nulle part" }],
    ["list_tasks", { project: 3 }],
    ["list_tasks", { status: "lost" }],
    ["list_tasks", { limit: 0 }],
    ["list_tasks", { limit: 201 }],
    ["list_tasks", { limit: "3" }],
    ["list_tasks", { limit: 1.5 }],
    ["list_tasks", { limit: true }],
    ["list_tasks", { waiting_for_you: "yes" }],
    ["set_task_goal", { tasks: ["a", 1] }],
    ["set_task_goal", { tasks: "a" }],
    ["create_task", { title: "x" }],
  ])("%s refuses %j", async (name, args) => {
    expect((await called(asked, its["reading"] ?? "", name, args)).isError).toBe(true)
  })

  test("a value of the vault is masked in one message as in a batch", async () => {
    const secret = "npm-façade-123456"
    const call = message("tools/call", { name: "get_task", arguments: { task: secret } })
    const key = { Authorization: `Bearer ${drawn["reading"]}` }
    for (const body of [call, [call]]) {
      const { built } = await both(consoles, "POST", "/mcp", { headers: key, body })
      expect(JSON.stringify(built.body)).not.toContain(secret)
    }
  })
})
