import { execFile } from "node:child_process"
import { generateKeyPairSync, verify } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { delimiter, join } from "node:path"

import { expect, onTestFinished, test, vi } from "vitest"

import { APPS_VARIABLE, GitHubAppError, GitHubApps, jwt } from "../src/github/app.ts"
import { credential } from "../src/github/credential.ts"
import { gitCredentials } from "../src/github/github.ts"
import { appName, begin, convert, LONGEST_NAME, originOf, States } from "../src/github/manifest.ts"
import { appEnvironment } from "../src/github/session.ts"
import { quoted } from "../src/shell.ts"
import { APP, gitHubApi, installed, KEYS, reaching } from "./github-api.ts"
import { executable, fake, github, type Machine, machine } from "./support.ts"

const HOUR = 3_600_000
const refusal = (asked: Promise<unknown>): Promise<unknown> => asked.catch((error: unknown) => error)

const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString())
/** What the helper prints to git. */
const password = (token: string) => ({ out: `username=x-access-token\npassword=${token}\n`, code: 0 })
/** What git writes to it. */
const ASKED = "protocol=https\nhost=github.com\npath=hermez/site.git\n\n"

// -- the key -------------------------------------------------------------------

test("an app proves itself with a JWT its key signed, for under ten minutes", () => {
  const signed = jwt(APP, 1_000_000.7)
  const [header = "", claims = "", signature = ""] = signed.split(".")
  expect(read(header)).toEqual({ alg: "RS256", typ: "JWT" })
  expect(read(claims)).toEqual({ iat: 1_000_000 - 60, exp: 1_000_000 + 540, iss: "Iv1.abc" })
  const [message, given] = [Buffer.from(`${header}.${claims}`), Buffer.from(signature, "base64url")]
  expect(verify("sha256", message, KEYS.publicKey, given)).toBe(true)
  expect(read(jwt({ ...APP, client_id: "" }, 5).split(".")[1] ?? "").iss, "without a client id, its own").toBe("42")
})

test("a key is read wrapped or not, and one that cannot be is never quoted", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  expect(jwt({ ...APP, pem }, 5).split(".")).toHaveLength(3)
  const broken = APP.pem.replace("MII", "nope-")
  try {
    jwt({ ...APP, pem: broken }, 5)
    expect.unreachable()
  } catch (error) {
    if (!(error instanceof GitHubAppError)) throw error
    expect(error.message).toBe("the app's private key cannot be read")
    expect([error.stack, String(error.cause)].join()).not.toContain(broken.slice(100, 140))
  }
})

// -- the apps this machine holds -----------------------------------------------

test("an app is kept sealed, whole, and one per account", () => {
  const { apps, vault } = reaching(machine(), installed())
  apps.save(APP)
  apps.save({ ...APP, id: 43, slug: "ponos-other", owner: "salva" })
  expect(apps.apps().map(({ id }) => id)).toEqual([42, 43])
  expect(apps.apps()[0]).toEqual(APP)
  const sealed = readFileSync(vault.path, "latin1")
  expect(sealed.includes("PRIVATE KEY") || sealed.includes("shh-client")).toBe(false)
  apps.save({ ...APP, id: 44, slug: "ponos-again" })
  expect(apps.apps().map(({ id }) => id)).toEqual([43, 44])
  expect(apps.forget("ponos-again")).toBe(true)
  expect(apps.forget("ponos-again")).toBe(false)
  expect(apps.forget("ponos-other")).toBe(true)
  expect([apps.apps(), vault.own()]).toEqual([[], {}])
})

test("the environment gives an app where the vault has none, or does not open", () => {
  const { vault } = reaching(machine(), installed())
  const environment = { [APPS_VARIABLE]: JSON.stringify([APP, { id: 1, slug: "no-key" }, "x", { ...APP, slug: "" }]) }
  expect(new GitHubApps({ vault, environment }).apps()).toEqual([APP])
  const closed = {
    keepOwn: () => [],
    own: () => {
      throw new Error("locked")
    },
  }
  expect(new GitHubApps({ vault: closed, environment }).apps()).toEqual([APP])
  expect(new GitHubApps({ vault, environment: { [APPS_VARIABLE]: "{not json" } }).apps()).toEqual([])
})

test("without an app nothing is asked of GitHub, and gh's accounts answer", async () => {
  const on = machine()
  const { http, calls } = installed()
  const { apps } = reaching(on, { http })
  expect(await apps.forOwner("hermez")).toBe("")
  expect(await apps.covers("hermez/site", "hermez")).toBeNull()
  expect(await apps.describe()).toEqual([])
  expect(await appEnvironment(apps, "hermez", { state: on.state })).toEqual({})
  expect(calls).toEqual([])
})

// -- the trip through the browser ----------------------------------------------

test("a manifest is posted for an account or for an organisation", () => {
  const states = new States()
  const mine = begin(states, { console: "http://127.0.0.1:8787/", installation: "laptop" }, {})
  expect(mine.action).toBe(`https://github.com/settings/apps/new?state=${mine.state}`)
  const trip = { console: "https://ponos.example", organisation: "@Hermez", installation: "laptop" }
  const theirs = begin(states, trip, {})
  expect(theirs.action).toBe(`https://github.com/organizations/Hermez/settings/apps/new?state=${theirs.state}`)
  const said = JSON.parse(theirs.manifest)
  expect(said).toMatchObject({
    name: "Ponos — laptop",
    public: false,
    redirect_url: "https://ponos.example/api/github/manifest/callback",
    setup_url: "https://ponos.example/api/github/installed",
    hook_attributes: { active: false },
    default_permissions: { contents: "write", metadata: "read" },
  })
  expect(Object.keys(said.default_permissions).filter((key) => key.startsWith("organization_"))).toEqual([])
  expect(Array.from(appName("a-very-long-machine-name-indeed-yes")).length).toBeLessThanOrEqual(LONGEST_NAME)
  expect(states.take(theirs.state)).toEqual({ organisation: "Hermez" })
})

test("a state is good once and for an hour, and says where it came from when it is not", () => {
  let now = 0
  const states = new States(() => now)
  expect([states.take(""), states.take("made-up")]).toEqual([null, null])
  const good = states.draw("setup", "hermez")
  expect(states.take(good)).toEqual({ organisation: "hermez" })
  expect(states.take(good)).toBeNull()
  const late = states.draw("settings")
  now = HOUR + 1
  expect(states.take(late)).toBeNull()
  expect([good, late].map(originOf)).toEqual(["setup", "settings"])
})

test("an origin is one of a closed list, never an address", () => {
  const states = new States()
  for (const given of ["https://evil.example", "//evil.example.x", "elsewhere", ""]) {
    expect(originOf(given)).toBe("")
    expect(originOf(states.draw(given))).toBe("")
  }
})

test("a manifest's code is exchanged for the app; one that is no code is not even sent", async () => {
  const { http, calls } = gitHubApi(() => [201, { ...APP, owner: { login: "Hermez" } }])
  const { apps } = reaching(machine(), { http })
  expect(await convert(apps, "abc123")).toEqual({ ...APP, owner: "Hermez" })
  expect(calls).toEqual([{ method: "POST", path: "/app-manifests/abc123/conversions", bearer: "" }])
  for (const code of ["", "--", "a/b", "../x", "a b"]) {
    await expect(convert(apps, code)).rejects.toThrow("no usable code")
  }
  expect(calls).toHaveLength(1)
  const empty = reaching(machine(), gitHubApi(() => [201, {}]))
  await expect(convert(empty.apps, "abc123")).rejects.toThrow("GitHub's answer holds no app")
})

// -- installations and their tokens --------------------------------------------

test("a token is kept, renewed before it lapses, and asked for once at a time", async () => {
  const lapse = Date.UTC(2030, 0, 1, 12)
  let now = lapse - 3_000_000
  const { http, calls } = installed({ expires: "2030-01-01T12:00:00Z" })
  const { apps } = reaching(machine(), { http, now: () => now })
  apps.save(APP)
  expect(await Promise.all([apps.forOwner("hermez"), apps.forOwner("HERMEZ ")])).toEqual(["ghs_token0", "ghs_token0"])
  now = lapse - 700_000
  expect(await apps.forOwner("hermez"), "still fresh").toBe("ghs_token0")
  now = lapse - 300_000
  expect(await apps.forOwner("hermez"), "renewed").toBe("ghs_token1")
  expect(calls.filter(({ path }) => path.endsWith("access_tokens"))).toHaveLength(2)
  expect([apps.lapses("ghs_token1"), apps.lapses("gho_personal")]).toEqual([lapse / 1000, 0])
  expect(await apps.forOwner("someone-else")).toBe("")
  expect(await apps.forOwner("")).toBe("")
})

test("the repositories of an installed owner are worked as the app, before any account of gh", async () => {
  const on = machine()
  const gh = fake(on, "gh", [{ when: "auth token", out: "gho_salva" }, { when: "pr list" }])
  const { access, apps } = reaching(on, installed())
  apps.save(APP)
  const accounts = { hermez: "salva", other: "salva" }
  const door = github({ accounts, grants: access })
  await door.gh("git@github.com:hermez/site.git", ["pr", "list"])
  await door.gh("other/site", ["pr", "list"])
  expect(gh.calls().map(({ token }) => token)).toEqual(["ghs_token0", "", "gho_salva"])
})

test("where an app is installed is asked again after a while, or at once when it changed", async () => {
  let now = 0
  const found: object[] = []
  const { http, calls } = gitHubApi(() => [200, found])
  const { apps } = reaching(machine(), { http, now: () => now })
  apps.save(APP)
  const ids = async () => (await apps.installations(APP)).map(({ id }) => id)
  expect(await ids()).toEqual([])
  found.push({ id: 7, account: { login: "Hermez" } })
  expect(await ids()).toEqual([])
  now += 301_000
  expect(await ids()).toEqual([7])
  found.pop()
  apps.reread()
  expect(await ids()).toEqual([])
  expect(calls).toHaveLength(3)
})

test("a GitHub that refuses is no app: gh answers, and it is not waited for again for a minute", async () => {
  let now = 0
  const { http, calls } = gitHubApi(() => [401, { message: "Bad credentials" }])
  const { apps } = reaching(machine(), { http, now: () => now })
  apps.save(APP)
  const refused = await refusal(apps.installations(APP))
  expect(refused).toEqual(new GitHubAppError("GitHub refused GET /app/installations (401): Bad credentials"))
  expect(await apps.forOwner("hermez")).toBe("")
  expect(calls).toHaveLength(1)
  now += 61_000
  expect(await apps.forOwner("hermez")).toBe("")
  expect(calls).toHaveLength(2)
})

test("an installation that gives no token gives none, and says why without the JWT", async () => {
  const { http, calls } = gitHubApi(({ path }) =>
    path.startsWith("/app/installations?")
      ? [200, [{ id: 7, account: { login: "hermez" } }]]
      : [403, { message: "suspended" }],
  )
  const { apps } = reaching(machine(), { http })
  apps.save(APP)
  expect(await apps.forOwner("hermez")).toBe("")
  const refused = await refusal(apps.installationToken(APP, 7))
  expect(String(refused)).toContain("(403): suspended")
  const bearer = calls.at(-1)?.bearer ?? ""
  expect(bearer).toMatch(/^ey/)
  expect(String(refused)).not.toContain(bearer)
})

test("an installation reaches every repository, or those that were picked", async () => {
  const picked = reaching(machine(), installed({ selection: "selected" })).apps
  picked.save(APP)
  expect(await picked.covers("Hermez/Site", "hermez")).toBe(true)
  expect(await picked.covers("hermez/other", "hermez")).toBe(false)
  expect(await picked.covers("else/site", "else")).toBe(false)
  const all = reaching(machine(), installed()).apps
  all.save(APP)
  expect(await all.covers("hermez/other", "hermez")).toBe(true)
})

test("the console is shown names and places, never what signs or opens", async () => {
  const { apps } = reaching(machine(), installed())
  apps.save(APP)
  const shown = await apps.describe()
  expect(shown).toEqual([
    {
      slug: "ponos-laptop",
      name: "Ponos — laptop",
      owner: "hermez",
      url: "https://github.com/apps/ponos-laptop",
      settings_url: "https://github.com/settings/apps/ponos-laptop",
      install_url: "https://github.com/apps/ponos-laptop/installations/new",
      installations: [{ id: 7, account: "Hermez", selection: "all", repositories: ["hermez/site"], error: "" }],
      error: "",
    },
  ])
  expect(JSON.stringify(shown)).not.toMatch(/PRIVATE KEY|shh-client|hook-secret|ghs_/)
  const refused = reaching(machine(), gitHubApi(() => [500, { message: "down" }])).apps
  refused.save(APP)
  expect(await refused.describe()).toMatchObject([{ installations: [], error: expect.stringContaining("(500): down") }])
})

// -- what a session is given ----------------------------------------------------

/** What a program says and answers, asynchronously: GitHub may be this very process. */
function started(command: string, environment: Record<string, string>, stdin = "") {
  return new Promise<{ out: string; err: string; code: number }>((ended) => {
    const child = execFile("sh", ["-c", command], { env: { ...process.env, ...environment } }, (error, out, err) => {
      ended({ out, err, code: error ? Number(error.code) : 0 })
    })
    child.stdin?.end(stdin)
  })
}

/** Every file of the state directory, but the vault, as one text. */
function written({ state }: Machine): string {
  const files = readdirSync(state, { recursive: true, encoding: "utf8" }).map((name) => join(state, name))
  return files
    .filter((path) => statSync(path).isFile() && !path.includes("vault"))
    .map((path) => readFileSync(path, "utf8"))
    .join("\n")
}

test("a session is given the token, its end, the bot's name and two ways to ask again", async () => {
  const on = machine()
  const gh = fake(on, "gh", [{ when: "pr list", out: "listed" }])
  const { apps } = reaching(on, installed())
  apps.save(APP)
  const given = await appEnvironment(apps, "hermez", { state: on.state })
  expect(given).toMatchObject({
    GH_TOKEN: "ghs_token0",
    GITHUB_TOKEN: "ghs_token0",
    PONOS_GITHUB_OWNER: "hermez",
    PONOS_GITHUB_LAPSES: String(Date.UTC(2099, 0, 1) / 1000),
    GIT_AUTHOR_NAME: "ponos-laptop[bot]",
    GIT_COMMITTER_NAME: "ponos-laptop[bot]",
    GIT_AUTHOR_EMAIL: "99+ponos-laptop[bot]@users.noreply.github.com",
    GIT_COMMITTER_EMAIL: "99+ponos-laptop[bot]@users.noreply.github.com",
    PATH: [join(on.state, "github", "bin"), on.bin].join(delimiter),
  })
  const elsewhere = Object.entries(given).filter(([name]) => !["GH_TOKEN", "GITHUB_TOKEN"].includes(name))
  expect(JSON.stringify(elsewhere)).not.toContain("ghs_")
  expect(written(on)).not.toContain("ghs_")
  expect(statSync(join(on.state, "github", "credential")).mode & 0o777).toBe(0o700)

  // git asks the helper, whatever the project puts in Node, and `gh` is the one in front.
  const optioned = { ...given, NODE_OPTIONS: "--require ./not-there.js" }
  const filled = await started("git credential fill", optioned, ASKED)
  expect(filled.out).toContain("username=x-access-token\npassword=ghs_token0\n")
  expect(await started("gh pr list", given)).toEqual({ out: "listed", err: "", code: 0 })
  expect(gh.calls()).toEqual([{ args: ["pr", "list"], token: "ghs_token0" }])
})

test("once the session's token nears its end, git and gh are handed a fresh one", async () => {
  const on = machine()
  const gh = fake(on, "gh", [{ when: "pr list" }])
  const { apps, vault } = reaching(on, installed())
  apps.save(APP)
  const given = await appEnvironment(apps, "hermez", { state: on.state })
  // GitHub for the process the session starts: a server of the case's own.
  const server = createServer((asked, answer) => {
    const known = asked.url?.startsWith("/app/installations?")
    const token = { token: "ghs_renewed", expires_at: "2099-01-01T00:00:00Z" }
    answer.end(JSON.stringify(known ? [{ id: 7, account: { login: "hermez" } }] : token))
  })
  await new Promise<void>((ready) => {
    server.listen(0, "127.0.0.1", ready)
  })
  onTestFinished(() => {
    server.close()
  })
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const session = { ...given, PONOS_GITHUB_LAPSES: String(Math.trunc(Date.now() / 1000) + 60), PONOS_GITHUB_API: api }
  await started("gh pr list", session)
  expect(gh.calls()).toEqual([{ args: ["pr", "list"], token: "ghs_renewed" }])
  const filled = await started("git credential fill", session, ASKED)
  expect(filled.out).toContain("password=ghs_renewed")
  expect(written(on)).not.toContain("ghs_")

  // No app any more: the token in hand is still the best there is, and nothing is said of it.
  vault.keepOwn({ [APPS_VARIABLE]: null })
  expect(await started("gh pr list", session)).toEqual({ out: "", err: "", code: 0 })
  expect(gh.calls().at(-1)?.token).toBe("ghs_token0")
}, 20_000)

test("the gh in front never stands before itself, and is not there without a gh", async () => {
  const on = machine()
  const { apps } = reaching(on, installed())
  apps.save(APP)
  const wrapper = join(on.state, "github", "bin", "gh")
  const without = await appEnvironment(apps, "hermez", { state: on.state })
  expect([without["PATH"], existsSync(wrapper)]).toEqual([undefined, false])
  const real = executable(join(on.bin, "gh"), "#!/bin/sh\n")
  const given = await appEnvironment(apps, "hermez", { state: on.state })
  vi.stubEnv("PATH", given["PATH"])
  await appEnvironment(apps, "hermez", { state: on.state })
  expect(readFileSync(wrapper, "utf8")).toContain(`exec ${quoted(real)} "$@"`)
})

test("a session nobody can equip is given nothing", async () => {
  const on = machine()
  const { apps } = reaching(on, installed())
  apps.save(APP)
  expect(await appEnvironment(apps, "someone-else", { state: on.state })).toEqual({})
  const file = executable(join(on.root, "file"), "")
  expect(await appEnvironment(apps, "hermez", { state: file }), "no room for the two scripts").toEqual({})
})

test("a bot GitHub does not name signs without its number", async () => {
  const { apps } = reaching(machine(), gitHubApi(() => [404]))
  expect(await apps.bot(APP)).toEqual({
    name: "ponos-laptop[bot]",
    email: "ponos-laptop[bot]@users.noreply.github.com",
  })
})

test("git's settings go after those the environment already carries, and hold no token", () => {
  const carried = gitCredentials(undefined, { GIT_CONFIG_COUNT: "2" })
  expect(carried["GIT_CONFIG_COUNT"]).toBe("7")
  expect(carried["GIT_CONFIG_KEY_0"]).toBeUndefined()
  expect(carried["GIT_CONFIG_KEY_2"]).toBe("credential.https://github.com.helper")
  expect(carried["GIT_CONFIG_VALUE_2"]).toBe("")
  expect(carried["GIT_CONFIG_VALUE_3"]).toContain("$GH_TOKEN")
  expect(carried["GIT_CONFIG_VALUE_5"]).toBe("git@github.com:")
})

test("a session's helper answers for github.com alone, and the owner git names", async () => {
  const renewed: string[] = []
  const ask = (action: string, stdin = "", environment: Record<string, string> = {}, fails = false) =>
    credential({
      action,
      environment: { PONOS_GITHUB_OWNER: "hermez", ...environment },
      read: () => Promise.resolve(stdin),
      renew: (owner) => {
        renewed.push(owner)
        return fails ? Promise.reject(new Error("the vault is locked")) : Promise.resolve("ghs_new")
      },
      now: () => 0,
    })
  const fresh = { GH_TOKEN: "ghs_held", PONOS_GITHUB_LAPSES: "3000" }
  const old = { GH_TOKEN: "ghs_held", PONOS_GITHUB_LAPSES: "600" }
  const site = "protocol=https\nhost=github.com\npath=other/site.git\n"
  expect(await ask("get", site, fresh)).toEqual(password("ghs_held"))
  expect(await ask("token", "", fresh)).toEqual({ out: "ghs_held\n", code: 0 })
  expect(renewed).toEqual([])
  expect(await ask("get", site, old)).toEqual(password("ghs_new"))
  expect(await ask("get", "host=github.com\n", old)).toEqual(password("ghs_new"))
  expect(renewed).toEqual(["other", "hermez"])
  expect(await ask("get", site, old, true), "the one in hand, sooner than none").toEqual(password("ghs_held"))
  const silent = { out: "", code: 0 }
  expect(await ask("get", "protocol=https\nhost=gitlab.com\n", fresh)).toEqual(silent)
  expect(await ask("store", site, fresh)).toEqual(silent)
  expect(await ask("erase", site, fresh)).toEqual(silent)
  expect(await ask("get", site, {}, true)).toEqual(silent)
  expect(await ask("token", "", {}, true)).toEqual({ out: "", code: 1 })
})
