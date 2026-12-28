/**
 * The contract of what looks at the machine: the installed console, which does it itself, and
 * the rewritten one, which asks its daemon — each on its own copy of one home, with the same
 * `claude` and `gh`, and one GitHub that answers both.
 */

import { createECDH, generateKeyPairSync } from "node:crypto"
import { once } from "node:events"
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { join } from "node:path"

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest"

import { type Answer, ask, type Asked, daemonBeside, type Home, home, seed, tool } from "./support.ts"
import { type Of, type Sides, Twins } from "./twins.ts"

const TOKEN = "a-token-somebody-chose"
const GOOD = "github_pat_good"

// -- a GitHub of its own ----------------------------------------------------------

type Reply = [status: number, body: unknown, headers?: Record<string, string>]
const NOT_FOUND: Reply = [404, { message: "Not Found" }]
const RIGHTS = { admin: false, push: true, pull: true }
const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
})
const APP = {
  id: 42,
  slug: "ponos-laptop",
  name: "Ponos — laptop",
  owner: { login: "hermez" },
  pem: privateKey,
  client_id: "Iv1.abc",
  client_secret: "shh-client",
  webhook_secret: "hook-secret",
  html_url: "https://github.com/apps/ponos-laptop",
}

function answerOf(method: string, path: string, bearer: string): Reply {
  if (method === "POST" && path === "/app-manifests/a-code/conversions") return [201, APP]
  if (path.startsWith("/app/installations?")) return [200, [{ id: 7, account: { login: "Hermez" }, repository_selection: "selected" }]]
  if (path === "/app/installations/7/access_tokens") return [201, { token: "ghs_1", expires_at: "2099-01-01T00:00:00Z" }]
  if (path.startsWith("/installation/repositories")) return [200, { repositories: [{ full_name: "hermez/site" }] }]
  if (path === "/user" && bearer === "github_pat_dead") return [401, { message: "Bad credentials" }]
  if (path === "/user") return [200, { login: "salva" }, bearer.startsWith("ghp_") ? { "X-OAuth-Scopes": "gist" } : {}]
  if (path.startsWith("/user/repos")) {
    if (bearer === "github_pat_narrow") return [200, []]
    return [200, [{ full_name: "acme/shop", permissions: RIGHTS }, { full_name: "acme/read", permissions: { ...RIGHTS, push: false } }]]
  }
  return path.startsWith("/repos/acme/shop/pulls") ? [200, []] : NOT_FOUND
}

const github = createServer((asked, answer) => {
  const bearer = (asked.headers.authorization ?? "").replace(/^Bearer /, "")
  const [status, body, headers = {}] = answerOf(asked.method ?? "", asked.url ?? "", bearer)
  answer.writeHead(status, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(body))
}).listen(0, "127.0.0.1")
await once(github, "listening")
afterAll(() => github.close())
const GITHUB = `http://127.0.0.1:${(github.address() as AddressInfo).port}`

// -- the two consoles ---------------------------------------------------------------

const at = home('[runner]\nlanguage = "fr"\n', {
  PONOS_WEB_TOKEN: TOKEN,
  PONOS_GITHUB_API: GITHUB,
  PONOS_GITHUB_WEB: GITHUB,
})
const seeded = seed(at)
const { project } = seeded
const HEADERS = { Authorization: `Bearer ${TOKEN}` }

const SIGNED_IN = `echo '{"loggedIn": true, "email": "salva@example.com", "subscriptionType": "max"}'`
const SIGNED_OUT = `echo '{"loggedIn": false}'`

/** One repository deep enough to be found, one too deep, one in a folder nobody looks in. */
function workspace({ environment }: Home): void {
  for (const path of ["Zed", "acme/shop", "a/b/c/deep", "node_modules/x"]) {
    mkdirSync(join(environment["HOME"] ?? "", "workspace", path, ".git"), { recursive: true })
  }
}

let twins: Twins
beforeAll(async () => {
  twins = await Twins.of(at, HEADERS, daemonBeside)
  for (const one of Object.values(twins.homes)) workspace(one)
}, 60_000)

const tools = (name: string, script: string) => {
  for (const one of Object.values(twins.homes)) tool(one, name, script)
}
beforeEach(() => {
  tools("claude", SIGNED_IN)
  tools("gh", "echo salva-gh")
})

const get = (path: string, status = 200) => twins.ask("GET", path, {}, status)
const settings = (body: Record<string, unknown>) => twins.post("/api/settings", { settings: body })
const configured = () => {
  const [python, built] = [twins.homes.python, twins.homes.built].map(({ config }) => readFileSync(join(config, "config.toml"), "utf8"))
  expect(built).toBe(python)
  return built ?? ""
}

type Side = keyof Sides<unknown>
const asked = (side: Side, method: string, path: string, more: Asked = {}) => {
  return ask(twins.address(side), method, path, { headers: HEADERS, ...more })
}

/** What both answer, once `own` has taken away what each says of itself; those two things. */
async function alikeBut<Own>(method: string, path: string, own: (body: Fields) => Own, more: Asked = {}): Promise<Sides<Own> & { body: Fields }> {
  const [python, built] = await Promise.all((["python", "built"] as const).map((side) => asked(side, method, path, more)))
  expect([python?.status, built?.status], path).toEqual([200, 200])
  const [theirs, ours] = [python, built].map((answer) => answer?.body as Fields) as [Fields, Fields]
  const owned = { python: own(theirs), built: own(ours) }
  twins.expectAlike(ours, theirs, path)
  return { ...owned, body: ours }
}
type Fields = Record<string, unknown>

/** The same request to each, and what a side's own answer says of it. */
const said = ({ body }: Answer, name: string) => String((body as Record<string, unknown>)[name])
const own = (name: string) => ({ python, built }: Sides<Answer>) => ({ python: said(python, name), built: said(built, name) })

describe("a GitHub of a token", () => {
  test.each<[number, string]>([
    [400, ""],
    [400, "two words"],
    [400, "github_pat_dead"],
    [200, "github_pat_narrow"],
    [200, "ghp_classic"],
  ])("%i for a token that is not kept: %j", async (status, token) => {
    await twins.post("/api/github/token", { token }, status)
    expect(configured()).not.toContain("github_access")
    await twins.post("/api/github/token/forget", {}, 404)
  })

  test("one a ticket can work with is kept, comes first, and is forgotten", async () => {
    await get("/api/github")
    await twins.post("/api/github/token", { token: GOOD })
    expect(configured()).toContain('mode = "token"')
    const { built } = await get("/api/github")
    expect(built.body).toMatchObject({ token: { configured: true, source: "vault", mode: "token", check: { login: "salva" } } })
    expect(JSON.stringify(built.body)).not.toContain(GOOD)
    expect((await get("/api/setup/github")).built.body).toMatchObject({ state: "ok", via: "token", account: "salva" })
    await twins.post("/api/github/token/forget")
    expect(configured()).not.toContain('mode = "token"')
    await get("/api/github")
  })
})

/** What the page posts, without the state each side drew. */
async function begun(body: Record<string, unknown>) {
  const answers = await Promise.all((["python", "built"] as const).map((side) => asked(side, "POST", "/api/github/connect", { body })))
  const [python, built] = answers.map(({ body: trip }) => trip as Record<string, string>)
  if (!python || !built) throw new Error("no trip was begun")
  const states = { python: python["state"] ?? "", built: built["state"] ?? "" }
  const plain = (trip: Record<string, string>, side: "python" | "built") => ({
    ...JSON.parse(trip["manifest"] ?? ""),
    action: trip["action"]?.replace(states[side], "STATE"),
    origin: states[side].split(".")[0],
  })
  const { port } = new URL(twins.address("built"))
  const { port: other } = new URL(twins.address("python"))
  expect(JSON.parse(JSON.stringify(plain(built, "built")).replaceAll(port, other))).toEqual(plain(python, "python"))
  return states
}

const back = (states: Sides<string>, code: string) => (of: Of) => `/api/github/manifest/callback?code=${code}&state=${of(states)}`

describe("a GitHub App", () => {
  test("made in one trip, whose way back is good once and leads where it started", async () => {
    await get("/api/github/manifest/callback?code=a-code&state=settings.nobody", 400)
    await get("/api/github/manifest/callback?code=a-code&state=setup.nobody", 400)
    await get("/api/github/manifest/callback", 400)
    await twins.ask("GET", back(await begun({}), "wrong"), {}, 502)
    await twins.ask("GET", back(await begun({ organisation: "@acme" }), "a..b"), {}, 502)
    const states = await begun({ organisation: " hermez ", origin: "setup" })
    // Neither return carries the console's cookie: they come from GitHub.
    const { built } = await twins.ask("GET", back(states, "a-code"), { headers: { Authorization: "" } }, 303)
    expect(built.headers["location"]).toBe(`${GITHUB}/apps/ponos-laptop/installations/new?state=setup`)
    await twins.ask("GET", back(states, "a-code"), {}, 400)

    // The trip last started left from the first connection: a return that says nothing goes there.
    expect((await get("/api/github/installed")).built.body).toContain("/setup?step=github&amp;github=install")
    await get("/api/github/installed?setup_action=up%26date&state=settings")
    await get("/api/github")
    expect((await get("/api/setup/github")).built.body).toMatchObject({ via: "app", account: "ponos-laptop[bot] (Hermez)" })
    await twins.post("/api/github/disconnect", { slug: "nobody" }, 404)
    await twins.post("/api/github/disconnect", { slug: "ponos-laptop" })
    await twins.post("/api/github/disconnect", { slug: "ponos-laptop" }, 404)
    await begun({})
    expect((await get("/api/github/installed")).built.body).toContain("/?view=console/settings")
  })

  test("a trip starts from one of two pages", async () => {
    await twins.post("/api/github/connect", { origin: "https://evil.example" }, 400)
    await twins.post("/api/github/connect", { organisation: ["x"] }, 400)
  })
})

/** The summary both give, but for the version that runs and the room left on the disk. */
async function summed() {
  const { body } = await alikeBut("GET", "/api/setup/summary", ({ environment, machine }) => {
    expect(environment).toMatchObject({ version: expect.stringMatching(/^\d/) })
    delete (environment as Fields)["version"]
    for (const need of (machine as { needs: Fields[] }).needs) if (need["name"] === "disk") delete need["said"]
  })
  return body
}

describe("the steps of the first connection", () => {
  test("Claude Code: signed in, signed out", async () => {
    await get("/api/setup/claude")
    tools("claude", SIGNED_OUT)
    await get("/api/setup/claude")
    expect(await summed()).toMatchObject({ provider: { state: "missing" } })
  })

  test("a provider is kept once it answers, and never by the Test button", async () => {
    await twins.post("/api/setup/provider", { provider: "nobody" }, 400)
    await twins.post("/api/setup/provider", { provider: "api_key", save: false })
    const { built } = await twins.post("/api/setup/provider", { provider: "openrouter" })
    expect(built.body).toMatchObject({ ok: false })
    expect(configured()).not.toContain("provider =")
    await twins.post("/api/setup/provider", { provider: "cli", save: false })
    expect(configured()).not.toContain("provider =")
    await twins.post("/api/setup/provider", { provider: "cli" })
    expect(configured()).toContain('provider = "cli"')
  })

  test("GitHub through `gh`: an account, none, or a token of the environment", async () => {
    expect((await get("/api/setup/github")).built.body).toMatchObject({ state: "ok", account: "salva-gh", via: "gh" })
    tools("gh", "echo 'not logged in' >&2; exit 4")
    expect((await get("/api/setup/github")).built.body).toMatchObject({ state: "missing", said: "not logged in" })
    tools("gh", "exit 4")
    await get("/api/setup/github")
  })

  test("the repositories already there, and the projects of the board", async () => {
    const { built } = await get("/api/setup/projects")
    expect((built.body as { repositories: { name: string }[] }).repositories.map(({ name }) => name)).toEqual(["shop", "Zed"])
  })

  test("the channels: nothing typed, nothing answers", async () => {
    await twins.post("/api/setup/channels", {})
  })

  test("what all of it amounts to", async () => {
    for (const provider of ["api_key", "openrouter", "cli"]) {
      await settings({ "claude.provider": provider })
      expect((await summed()).provider).toMatchObject({ provider })
    }
    await settings({ "openrouter.key": "sk-or-0123456789abcdef", "claude.provider": "openrouter", "runner.model": "opus" })
    const keyed = await summed()
    expect(keyed).toMatchObject({ provider: { key: "sk-or-…cdef" }, model: { state: "ok" } })
    expect(JSON.stringify(keyed.machine), "a key needs no sign-in").not.toContain("claude login")
    await settings({ "openrouter.key": null, "claude.provider": null, "runner.model": null })
  })

  test("a provider that answers is not left for a Claude Code nobody signed in to", async () => {
    await settings({ "openrouter.key": "sk-or-0123456789abcdef", "claude.provider": "openrouter" })
    tools("claude", SIGNED_OUT)
    const { built } = await twins.post("/api/setup/provider", { provider: "cli" })
    expect(built.body).toMatchObject({ ok: false, kept: "OpenRouter" })
    for (const provider of ["cli", null]) await twins.post("/api/settings", { settings: { "claude.provider": provider } }, 400)
    expect(configured()).toContain('provider = "openrouter"')
    tools("claude", SIGNED_IN)
    expect((await twins.post("/api/setup/provider", { provider: "cli" })).built.body).toMatchObject({ ok: true })
    expect(configured()).toContain('provider = "cli"')
    await settings({ "openrouter.key": null, "claude.provider": null })
  })

  test("the demonstration ticket is on the board, and says what became of it", async () => {
    const made = await twins.post("/api/setup/demo", { language: "fr", project })
    const id = own("id")(made)
    expect(twins.rows("tickets").built.find((row) => row["id"] === id.built)).toMatchObject({ kind: "writing", status: "ready" })
    await twins.post("/api/setup/demo", {})
    await twins.ask("GET", "/api/setup/demo?id=nothing", {}, 404)
  })

  test("the steps gone through are not offered again", async () => {
    await twins.post("/api/setup/done")
    for (const { state } of Object.values(twins.homes)) expect(existsSync(join(state, "first-connection"))).toBe(true)
  })
})

const zipped = (text: string) => Buffer.from(text).toString("base64")

describe("the skills", () => {
  const form = { name: "relire", description: "Relire un texte", body: "Relis-le deux fois." }

  test("written, scoped, given files, and taken away", async () => {
    await get("/api/skills")
    const { built } = await twins.post("/api/skills", form)
    const { id } = built.body as { id: number }
    const path = `/api/skills/${id}`
    await twins.post("/api/skills", form, 400)
    await twins.post("/api/skills", { ...form, name: "Pas Un Nom" }, 400)
    await twins.post("/api/skills", { ...form, name: "autre", scope: 3 }, 400)
    await twins.post("/api/skills", { ...form, name: "autre", scope: [project], enabled: false })
    await twins.ask("PUT", path, { body: { description: "Relire deux fois", scope: [project], enabled: false } })
    await twins.ask("PUT", path, { body: { body: 3, enabled: "oui", scope: null } })
    await twins.post(`${path}/files`, { files: [{ path: "notes/a.md", data: zipped("été") }, { path: "b.sh", data: zipped("ls") }] })
    await twins.post(`${path}/files`, { files: [{ path: "../a.md", data: zipped("x") }] }, 400)
    await twins.post(`${path}/files`, { files: [{ path: "a.md", data: "pas du base64" }] }, 400)
    await twins.post(`${path}/files`, { files: 3 }, 400)
    await get(path)
    await twins.ask("DELETE", `${path}/file?path=notes/a.md`)
    await twins.ask("DELETE", `${path}/file?path=nothing`)
    await twins.ask("DELETE", `${path}/file`, {}, 400)
    await get("/api/skills")
    await twins.ask("DELETE", path)
    await twins.ask("DELETE", path)
    await get(path, 404)
    await twins.ask("PUT", path, { body: {} }, 404)
    await get("/api/skills/x", 400)
  })

  test("imported from a folder, and refused from what is no archive", async () => {
    const text = "---\nname: importee\ndescription: Venue d'ailleurs\n---\n\nFais ainsi.\n"
    const files = [{ path: "importee/SKILL.md", data: zipped(text) }, { path: "importee/x.txt", data: zipped("x") }]
    await twins.post("/api/skills/import", { files, scope: [project] })
    await twins.post("/api/skills/import", { files: [{ path: "x.txt", data: zipped("x") }] }, 400)
    await twins.post("/api/skills/import", { archive: zipped("not a zip") }, 400)
    await twins.post("/api/skills/import", { archive: 3 }, 400)
    await get("/api/skills")
  })

  test("a repository's own are shown beside, and the clash said", async () => {
    for (const { environment } of Object.values(twins.homes)) {
      const folder = join(environment["HOME"] ?? "", "workspace", "acme", "shop", ".claude", "skills", "importee")
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, "SKILL.md"), "---\nname: importee\ndescription: Celle du dépôt\n---\n\nAutrement.\n")
    }
    await twins.post(`/api/projects/${project}`, { path: "~/workspace/acme/shop" })
    const { built } = await get("/api/skills")
    expect(built.body).toMatchObject({ repositories: [{ name: "importee", project_name: "Été & Co" }] })
  })
})

/** Each side draws the key phones know it by. */
const push = (method: string, path: string, body?: unknown) => {
  return alikeBut(method, path, (shown) => {
    const { key } = shown
    delete shown["key"]
    return String(key).length
  }, body === undefined ? {} : { body })
}

describe("the phones", () => {
  const curve = createECDH("prime256v1")
  const keys = { p256dh: curve.generateKeys("base64url"), auth: Buffer.alloc(16, 7).toString("base64url") }
  const endpoint = "https://127.0.0.1:1/push/a"
  test("one subscribes, is tried, and leaves", async () => {
    expect(await push("GET", "/api/push")).toMatchObject({ python: 87, built: 87, body: { devices: [] } })
    const subscribed = await push("POST", "/api/push/subscribe", { endpoint, keys, label: "Un téléphone" })
    expect(subscribed.body).toMatchObject({ devices: [{ endpoint, label: "Un téléphone" }] })
    await push("POST", "/api/push/subscribe", { endpoint, keys, label: "Le même" })
    for (const refused of [{ endpoint: "http://plain.example", keys }, { endpoint }, {}]) await twins.post("/api/push/subscribe", refused, 400)
    // Its push service does not answer.
    await twins.post("/api/push/test", { endpoint })
    await push("POST", "/api/push/unsubscribe", { endpoint })
    await push("POST", "/api/push/unsubscribe", { endpoint })
  })

  test("one that never subscribed is told so", async () => {
    // The Python's sentence is lost on the way: its 404 is answered as an address nobody serves.
    const [python, built] = await Promise.all((["python", "built"] as const).map((side) => asked(side, "POST", "/api/push/test", { body: { endpoint } })))
    expect([python?.status, built?.status]).toEqual([404, 404])
    expect(built?.body).toEqual({ error: "This browser is not subscribed" })
  })
})

/** What was handed to the browser that runs, line by line. */
const sent = ({ state }: Home) =>
  readFileSync(join(state, "browser", "live", "person-beta.in"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as unknown)

/** Why it cannot start, and what installs it: each speaks of its own Playwright. */
const browser = (method: string, path: string, body?: unknown) => {
  return alikeBut(method, path, (shown) => {
    const { install, missing } = shown
    delete shown["install"]
    delete shown["missing"]
    return [String(missing).startsWith("Playwright"), (install as string[]).length > 0]
  }, body === undefined ? {} : { body })
}

describe("Ponos's own browser", () => {
  test("what it keeps for each project, and those running, driven from here", async () => {
    const shot = Buffer.from("not really a picture")
    for (const { state } of Object.values(twins.homes)) {
      const [profiles, live] = ["profiles", "live"].map((name) => join(state, "browser", name)) as [string, string]
      for (const path of [profiles, live]) mkdirSync(path, { recursive: true })
      const cookies = [{ name: "a", value: "b", domain: ".example.com", path: "/", expires: -1 }]
      for (const name of ["beta", "parti"]) writeFileSync(join(profiles, `${name}.json`), JSON.stringify({ cookies, origins: [] }))
      const running = { project: "beta", ticket: "", url: "https://x", title: "Un site", at: "2026-11-09T10:00:00+00:00", pid: process.pid, person: true, waiting: "" }
      writeFileSync(join(live, "person-beta.json"), JSON.stringify(running))
      writeFileSync(join(live, "person-beta.png"), shot)
    }
    expect((await browser("GET", "/api/browser")).body).toMatchObject({ live: [{ id: "person-beta" }] })
    await twins.ask("GET", "/api/browser/live/person-beta/screen")
    await get("/api/browser/live/nobody/screen", 404)
    await twins.post("/api/browser/live/person-beta", { action: "click", x: 12, y: 30.5 })
    await twins.post("/api/browser/live/person-beta", { action: "type", text: "été" })
    await twins.post("/api/browser/live/person-beta", { action: "explode" }, 400)
    await twins.post("/api/browser/live/person-beta", { action: "click", x: "à gauche" }, 400)
    await twins.post("/api/browser/live/nobody", { action: "close" }, 404)
    expect(sent(twins.homes.built)).toEqual(sent(twins.homes.python))
    await browser("POST", "/api/browser/reset", { project: "beta" })
    await twins.post("/api/browser/reset", { project: " " }, 400)
    await twins.post("/api/browser/live", { project: "", url: "https://x" }, 400)
    // No Chromium on this machine to open one with, and each says of its own what is missing.
    const answers = await Promise.all((["python", "built"] as const).map((side) => asked(side, "POST", "/api/browser/live", { body: { project: "beta", url: "https://x" } })))
    expect(answers.map(({ status }) => status)).toEqual([409, 409])
  })
})

const disk = (method: string, path: string) => {
  return alikeBut(method, path, (shown) => {
    const free = Number(shown["free_mb"])
    delete shown["free_mb"]
    return free
  })
}

describe("the machine", () => {
  test("the room the runner takes, before and after the tidy", async () => {
    for (const { state } of Object.values(twins.homes)) appendFileSync(join(state, "logs", "20200101-100000-1a2b3c4d.jsonl"), "x".repeat(5000))
    const { python, built } = await disk("GET", "/api/disk")
    expect(Math.abs(python - built)).toBeLessThan(500)
    await disk("POST", "/api/disk/clean")
    await disk("GET", "/api/disk")
  })

  test("the screen reader: none on this machine to switch", async () => {
    await get("/api/orca")
    await twins.post("/api/orca", {}, 400)
    await twins.post("/api/orca", { on: "peut-être" }, 400)
    await twins.post("/api/orca", { on: true }, 409)
  })
})

test("a schedule launched now makes its ticket, and one nobody has makes none", async () => {
  const made = own("id")(await twins.post("/api/schedules", { name: "Le lundi", cadence: "Weekly", day: "Monday", at: "09:00", project }))
  await twins.post((of) => `/api/schedules/${of(made)}/launch`)
  await twins.ask("GET", (of) => `/api/schedules/${of(made)}/activity`)
  await twins.post(`/api/schedules/${"0".repeat(32)}/launch`, {}, 404)
})

test("the two boards hold the same rows", () => {
  twins.expectSameTables("images", "push_subscriptions")
})

/** Whether the workspace of each holds that folder. */
const cloned = (name: string) => {
  return Object.values(twins.homes).map(({ environment }) => existsSync(join(environment["HOME"] ?? "", "workspace", name)))
}

/** What the MCP tab checks, and the tools that need a clone: the cases of `test_web_mcp.py` that touch the machine. */
describe("the MCP server and the machine", () => {
  const CLONING = `if [ "$1 $2" != "repo clone" ]; then echo salva-gh; exit; fi
[ "$4" = acme/gone ] && { echo "GraphQL: not found" >&2; exit 1; }
git init -q "$5" && git -C "$5" remote add origin "https://github.com/$4.git"`
  const key = seeded["writing"] ?? ""

  test("the servers Claude Code holds, without what could be a key in them", async () => {
    tools(
      "claude",
      `[ "$1 $2" = "mcp list" ] || exit 3
echo 'Checking MCP server health...

linear: https://user:SECRET@mcp.linear.app/mcp?key=SECRET (HTTP) - ✓ Connected
github: https://api.example.com:8443 - ⚠ Needs authentication
local: npx -y @x/server --token=SECRET - ✗ Failed to connect'`,
    )
    const { built } = await get("/api/mcp/servers")
    expect(built.body).toEqual({
      available: true,
      servers: [
        { name: "linear", target: "https://mcp.linear.app/mcp", state: "ok" },
        { name: "github", target: "https://api.example.com:8443", state: "auth" },
        { name: "local", target: "npx", state: "error" },
      ],
      failed: false,
    })
    tools("claude", "exit 2")
    expect((await get("/api/mcp/servers")).built.body).toEqual({ available: true, servers: [], failed: true })
  })

  test("the address of this machine answers as a client expects, and there is no public one", async () => {
    expect((await twins.post("/api/mcp/test")).built.body).toEqual({ ok: true, code: "ok", status: 401 })
    expect((await twins.post("/api/mcp/test", { target: "public" })).built.body).toMatchObject({ ok: false, code: "no-address" })
  })

  test("a repository nobody has here is cloned, and its clone goes with a refusal", async () => {
    tools("gh", CLONING)
    const made = await twins.tool(key, "create_project", { name: "Neuf", repository: "github.com/acme/neuf" })
    expect(made.built.structuredContent).toMatchObject({ kind: "code", repository: "https://github.com/acme/neuf" })
    expect(cloned("neuf")).toEqual([true, true])
    await twins.tool(key, "create_project", { name: "Perdu", repository: "acme/gone" }, true)
    // Refused before anything is fetched: a name taken, whatever its case.
    await twins.tool(key, "create_project", { name: "neuf", repository: "acme/autre" }, true)
    expect([...cloned("gone"), ...cloned("autre")]).toEqual([false, false, false, false])
    // « Sans projet » takes no repository: the clone just made for it is taken back.
    await twins.tool(key, "update_project", { project: "Sans projet", repository: "acme/refuse" }, true)
    expect(cloned("refuse")).toEqual([false, false])
  })

  test("a project moves to a folder of this machine, or to another repository", async () => {
    tools("gh", CLONING)
    await twins.tool(key, "update_project", { project: "Neuf", repository: "acme/suite" })
    const folder = (side: Of) => join(side(twins.homes).environment["HOME"] ?? "", "workspace", "neuf")
    const moved = await twins.tool(key, "update_project", (of) => ({ project: "Neuf", path: `${folder(of)}/` }))
    expect(moved.built.structuredContent).toMatchObject({ repository: "https://github.com/acme/neuf" })
    const placed = await twins.tool(key, "create_project", (of) => ({ name: "Dossier", path: folder(of) }))
    expect(placed.built.structuredContent).toMatchObject({ kind: "code", repository: "https://github.com/acme/neuf" })
    await twins.tool(key, "list_projects")
    await twins.tool(key, "list_skills", { project: "Dossier" })
  })

  test("a task is deleted with the worktrees it left", async () => {
    const task = seeded["second"]
    const left = Object.values(twins.homes).map(({ state }) => join(state, "worktrees", `x-${task?.slice(-8)}`))
    for (const path of left) mkdirSync(path, { recursive: true })
    await twins.tool(key, "delete_task", { task, confirm: true })
    expect(left.map((path) => existsSync(path))).toEqual([false, false])
  })
})
