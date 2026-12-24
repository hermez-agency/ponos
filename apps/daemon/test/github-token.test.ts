import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test, vi } from "vitest"

import { CREATE_URL } from "../src/github/token.ts"
import { run } from "../src/shell.ts"
import { APP, gitHubApi, installed, reaching } from "./github-api.ts"
import { executable, fake, github, type Machine, machine, write } from "./support.ts"

const TOKEN = "github_pat_mine123456"

const configure = (on: Machine, text: string) => write(join(on.root, "config", "ponos"), { "config.toml": text })
const mode = (on: Machine, one: string) => configure(on, one && `[github_access]\nmode = "${one}"\n`)

interface Account {
  repositories?: { full_name: string; permissions?: { push: boolean } }[]
  pulls?: number
  scopes?: string
}

const SITE = { full_name: "salva/site", permissions: { push: true } }

/** GitHub as it answers a token: a fine-grained one, unless it has scopes to say. */
function account({ repositories = [SITE], pulls = 200, scopes }: Account = {}) {
  const headers = scopes === undefined ? {} : { "X-OAuth-Scopes": scopes }
  return gitHubApi(({ path }) => {
    if (path === "/user") return [200, { login: "salva" }, headers]
    if (path.startsWith("/user/repos")) return [200, repositories, headers]
    return path === "/repos/salva/site/pulls?per_page=1&state=all" ? [pulls, []] : [404]
  })
}

const reached = (given?: Account, on = machine()) => reaching(on, account(given)).access

// -- the token -----------------------------------------------------------------

test("a token is kept sealed, masked wherever it is written, and never shown", async () => {
  const { access, vault } = reaching(machine(), account())
  expect([access.token(), access.source()]).toEqual(["", ""])
  access.save(` ${TOKEN}\n`)
  expect([access.token(), access.source()]).toEqual([TOKEN, "vault"])
  expect(readFileSync(vault.path, "latin1")).not.toContain(TOKEN)
  expect(vault.masking.mask(`pushed with ${TOKEN}`)).toBe("pushed with ••••")
  const shown = await access.describe()
  const check = { login: "salva", ok: true }
  expect(shown).toMatchObject({ configured: true, source: "vault", mode: "", vault: "", check })
  expect(shown.create_url).toMatch(/contents=write&pull_requests=write/)
  expect(CREATE_URL).toBe(shown.create_url)
  expect(JSON.stringify(shown)).not.toContain(TOKEN)
  expect(access.forget()).toBe(true)
  expect(await access.describe()).toMatchObject({ configured: false, source: "" })
})

test("a token of the environment is read and masked, and is not ours to drop", () => {
  const on = machine()
  vi.stubEnv("PONOS_GITHUB_TOKEN", TOKEN)
  const { access, vault } = reaching(on, account())
  expect([access.token(), access.source()]).toEqual([TOKEN, "PONOS_GITHUB_TOKEN"])
  expect(vault.masking.mask(`echo ${TOKEN}`)).toBe("echo ••••")
  expect(access.forget()).toBe(false)
  expect(access.token()).toBe(TOKEN)
})

test("a token may be the item of another vault, asked once a minute", () => {
  const on = machine()
  const pass = fake(on, "pass", [{ when: "ponos/github", out: `${TOKEN}\nnote` }])
  configure(on, '[github_access]\ntoken_item = "pass:ponos/github"\n')
  let now = 0
  const { access, vault } = reaching(on, { ...account(), now: () => now })
  expect([access.token(), access.source(), access.token()]).toEqual([TOKEN, "pass:ponos/github", TOKEN])
  expect(pass.calls()).toHaveLength(1)
  now += 61_000
  expect(access.token()).toBe(TOKEN)
  expect(pass.calls()).toHaveLength(2)
  expect(access.unavailable()).toBe("")
  expect(vault.masking.mask(TOKEN)).toBe("••••")
})

test("an item that cannot be read says why, and the token that was given answers", () => {
  const on = machine()
  configure(on, '[github_access]\ntoken_item = "pass:absent"\n')
  const { access } = reaching(on, account())
  expect(access.unavailable()).toBe("pass is not installed")
  executable(join(on.bin, "pass"), "#!/bin/sh\necho 'Error: absent is not in the password store.' >&2\nexit 1\n")
  expect([access.token(), access.unavailable()]).toEqual(["", "pass holds no item 'absent'"])
  executable(join(on.bin, "pass"), "#!/bin/sh\necho 'gpg: no key' >&2\nexit 2\n")
  expect(access.unavailable()).toContain("gpg: no key")
  access.save(TOKEN)
  expect([access.token(), access.source()]).toEqual([TOKEN, "vault"])
})

// -- checking it ---------------------------------------------------------------

test("a token with what a code ticket needs passes", async () => {
  expect(await reached().check(TOKEN)).toEqual({
    login: "salva",
    kind: "fine-grained",
    repositories: ["salva/site"],
    writable: ["salva/site"],
    missing: [],
    warnings: ["the write access to pull requests is only seen when one is opened"],
    ok: true,
  })
})

const READ_ONLY = { full_name: "salva/notes", permissions: { push: false } }

test("a token that is too narrow says what it lacks", async () => {
  const lacks = async (given: Account) => (await reached(given).check(TOKEN)).missing
  expect(await lacks({ repositories: [READ_ONLY] })).toEqual([{ permission: "Contents", level: "Read and write" }])
  expect(await lacks({ pulls: 403 })).toEqual([{ permission: "Pull requests", level: "Read and write" }])
  const none = { permission: "Repository access", level: "at least one repository" }
  expect(await lacks({ repositories: [] })).toEqual([none])
  const mixed = await reached({ repositories: [SITE, READ_ONLY] }).check(TOKEN)
  expect(mixed.warnings).toContain("read-only on salva/notes")
})

test("a classic token is judged on the scopes it says", async () => {
  const narrow = await reached({ scopes: "read:user" }).check(TOKEN)
  expect(narrow).toMatchObject({ kind: "classic", ok: false, missing: [{ permission: "repo", level: "scope" }] })
  expect(narrow.warnings).toEqual(["without the workflow scope, a ticket cannot change a file of .github/workflows"])
  expect(await reached({ scopes: "repo, workflow" }).check(TOKEN)).toMatchObject({ ok: true, warnings: [] })
})

test("what is no token is refused, and never quoted", async () => {
  const refusal = async (status: number, message: string, token = TOKEN) => {
    const { access } = reaching(machine(), gitHubApi(() => [status, { message }]))
    const error = await access.check(token).catch((thrown: unknown) => thrown)
    expect(String(error)).not.toContain(token.trim() || "nothing")
    return String(error)
  }
  expect(await refusal(401, "Bad credentials")).toContain("mistyped, expired or revoked")
  expect(await refusal(500, "")).toBe("Error: GitHub could not identify this token (500)")
  expect(await refusal(403, "rate limited")).toBe("Error: GitHub could not identify this token (403): rate limited")
  expect(await refusal(200, "", "has a space")).toContain("on one line")
  expect(await refusal(200, "", " ")).toContain("on one line")
  const refused = reaching(machine(), gitHubApi(() => [401])).access
  refused.save(TOKEN)
  expect(await refused.describe()).toMatchObject({ error: expect.stringContaining("refuses this token") })
})

// -- who answers ---------------------------------------------------------------

test.each([
  ["", "ghs_token0"],
  ["app", "ghs_token0"],
  ["token", TOKEN],
])("where both are connected, mode %j is answered by %s", async (one, expected) => {
  const on = machine()
  mode(on, one)
  const { access, apps } = reaching(on, installed())
  apps.save(APP)
  access.save(TOKEN)
  const door = github({ accounts: { hermez: "salva" }, grants: access })
  const tokens = { GH_TOKEN: expected, GITHUB_TOKEN: expected }
  expect(await door.environment("hermez/site")).toMatchObject(tokens)
  expect(await access.sessionEnvironment("hermez", on.state)).toMatchObject(tokens)
})

test("the app alone answers in its mode, and the token where the app does not reach in the others", async () => {
  const on = machine()
  const { access, apps } = reaching(on, installed())
  apps.save(APP)
  expect(await access.forOwner("else")).toBe("")
  expect(await access.sessionEnvironment("else", on.state)).toEqual({})
  mode(on, "token")
  expect(await access.forOwner("hermez"), "no token yet: the app").toBe("ghs_token0")
  access.save(TOKEN)
  for (const [one, expected] of [
    ["", TOKEN],
    ["token", TOKEN],
    ["app", ""],
  ] as const) {
    mode(on, one)
    expect(await access.forOwner("else"), one).toBe(expected)
    expect((await access.sessionEnvironment("else", on.state))["GH_TOKEN"] ?? "", one).toBe(expected)
  }
})

test("a token comes before gh's accounts, and git reads it from the environment", async () => {
  const on = machine()
  const gh = fake(on, "gh", [{ when: "auth token", out: "gho_mine" }])
  const { access } = reaching(on, account())
  const door = github({ accounts: { someone: "gh-account" }, grants: access })
  // `gh`'s own token is passed on as it always was, and nothing more.
  expect(await door.environment("someone/else")).toEqual({ GH_TOKEN: "gho_mine", GITHUB_TOKEN: "gho_mine" })
  access.save(TOKEN)
  const environment = await door.environment("someone/else")
  expect(gh.calls()).toHaveLength(1)
  const { GH_TOKEN: token, GITHUB_TOKEN: _, ...settings } = environment
  expect(token).toBe(TOKEN)
  expect(JSON.stringify(settings)).not.toContain(TOKEN)
  const asked = 'printf "protocol=https\\nhost=github.com\\n\\n" | git credential fill'
  const filled = await run(["sh", "-c", asked], { environment })
  expect(filled.out).toContain(`password=${TOKEN}`)
  expect(await access.sessionEnvironment("someone", on.state)).toEqual(environment)
})
