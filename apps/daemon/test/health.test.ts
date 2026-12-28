/** `health/`: the board, Claude, GitHub and the projects, and the whole of it in order — `tests/test_health.py`. */

import { chmodSync, mkdirSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import { Http, problemsIn } from "@ponos/core/agent"
import { holdBilling } from "@ponos/db"
import { expect, test, vi } from "vitest"

import { boardChecks, schedules } from "../src/health/board.ts"
import { check } from "../src/health/check.ts"
import { claudeChecks, modelChecks, openrouterChecks, providerChecks } from "../src/health/claude.ts"
import { billingChecks, githubAccess, tokenChecks } from "../src/health/github.ts"
import { type HealthCheck, inOrder, makeFix, runHealth } from "../src/health/index.ts"
import { projectChecks, workspaceChecks } from "../src/health/projects.ts"
import { APP, gitHubApi, installed } from "./github-api.ts"
import { installationOf, linesOf, verdicts } from "./health-support.ts"
import { fake, machine, repository, sh } from "./support.ts"

const named = (checks: readonly HealthCheck[], code: string) => checks.filter((one) => one.code === code)

// -- the board -----------------------------------------------------------------

test("a new board is read to the end, and nothing is wrong with it", () => {
  const found = boardChecks(installationOf())
  expect(problemsIn(found)).toBe(0)
  expect(verdicts(found)).toContain("board.tickets ok")
  expect(linesOf(found)).toContain("The board is ponos.db: 0 ticket(s).")
  expect(linesOf(found)).toContain("It answers when you write to it: @claude")
})

const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

test("what keeps a schedule from making its ticket is said", () => {
  const { ledger } = installationOf()
  expect(verdicts(schedules(ledger)), "nothing repeats: not a fault").toEqual(["board.schedules info"])
  const written = (name: string, values: object) =>
    ledger.create("schedules", name, { Cadence: "Weekly", Active: true, Next: at(3), ...values })
  written("Weekly review", {})
  written("Forgotten", { Next: at(-72) })
  written("paused", { Next: at(-72), Active: false })
  written("Nonsense", { Cadence: "Fortnightly" })
  const found = schedules(ledger)
  const of = (name: string) => found.find(({ params }) => params["schedule"] === name)
  expect(of("Weekly review")?.state).toBe("ok")
  expect(of("Forgotten")).toMatchObject({ state: "error", said: expect.stringContaining("never born") })
  expect(of("paused")?.state).toBe("info")
  expect(of("Nonsense")).toMatchObject({ state: "error", evidence: expect.stringMatching(/./) })
  expect(problemsIn(found)).toBe(2)
})

test("a board that cannot be read is the only thing said of it, every line of why", () => {
  const desk = installationOf()
  const locked = Object.assign(new Error("database is locked\nretry"), { code: "ERR_SQLITE_ERROR" })
  vi.spyOn(desk.ledger, "query").mockImplementation(() => {
    throw locked
  })
  const found = boardChecks(desk)
  expect(verdicts(found)).toEqual(["board.tickets error"])
  expect(found[0]?.evidence).toBe("database is locked\nretry")
})

// -- Claude ---------------------------------------------------------------------

/** OpenRouter, saying this of the key. */
const openrouter = (data: object, status = 200) => new Http({ fetch: async () => Response.json({ data }, { status }), pause: async () => {} })
const standing = async (text: string, data: object, status = 200) => {
  const secrets = { OPENROUTER_API_KEY: "sk-or-1234567890" }
  const [found] = await openrouterChecks(installationOf({ text, secrets, http: openrouter(data, status) }))
  return found
}
const inDays = (days: number) => new Date(Date.now() + days * 24 * 3600 * 1000).toISOString()

const provided = (text: string, secrets = {}) => providerChecks(installationOf({ text, secrets }), true)

test("the provider that answers is said, and one that cannot is counted", async () => {
  const keyless = await provided('[claude]\nprovider = "api_key"\n')
  expect(problemsIn(keyless)).toBe(1)
  expect(linesOf(keyless)).toContain("Anthropic API key")
  expect(linesOf(keyless)).toContain("ANTHROPIC_API_KEY")
  const routed = await provided('[claude]\nprovider = "openrouter"\n', { OPENROUTER_API_KEY: "sk-or-1234567890" })
  expect(problemsIn(routed)).toBe(0)
  expect(linesOf(routed)).toContain('claude.provider = "openrouter"')
  expect(linesOf(routed)).toContain("sk-or-…7890")
})

test("Claude missing is said, and one that is there is asked its version and who is signed in", async () => {
  const desk = installationOf({ login: () => Promise.resolve({ ok: false, said: "not logged in", endsAt: 0, answered: true }) })
  expect(verdicts(await claudeChecks(desk))).toEqual(["claude.installed error", "claude.provider ok"])
  const claude = fake(desk.on, "claude", [{ when: "--version", out: "1.0.5 (Claude Code)\n" }])
  const found = await claudeChecks(desk)
  expect(verdicts(found)).toEqual(["claude.version error", "claude.provider ok", "claude.login error"])
  expect(found[0]?.params).toEqual({ version: "1.0.5", needed: "2.0.0" })
  claude.answer([{ when: "--version", out: "2.1.0 (Claude Code)\n" }])
  expect((await claudeChecks(desk))[0]?.state).toBe("ok")
})

test("a key that can answer is offered while Claude Code is signed out, and chosen only when asked", async () => {
  let ok = false
  const OPENROUTER = { OPENROUTER_API_KEY: "sk-or-1234567890" }
  const http = openrouter({ label: "the board" })
  const configure = vi.fn()
  const login = () => Promise.resolve({ ok, said: "not signed in", endsAt: 0, answered: true })
  const signedOutOf = (secrets = {}) => installationOf({ text: "", secrets, http, login, configure })
  expect(named(await providerChecks(signedOutOf(), true), "claude.login")).toMatchObject([{ state: "error", fix: null }])

  const desk = signedOutOf(OPENROUTER)
  const [offered] = named(await providerChecks(desk, true), "claude.login")
  expect(offered).toMatchObject({ params: { name: "OpenRouter" }, fix: { action: "use_provider", target: "openrouter" } })
  const asked = { action: "use_provider", target: "openrouter", confirmed: true }
  await expect(makeFix(desk, { ...asked, target: "api_key" })).rejects.toThrow("nothing to change")
  expect(configure).not.toHaveBeenCalled()
  expect(await makeFix(desk, asked)).toContain("OpenRouter")
  expect(configure).toHaveBeenCalledWith([{ table: "claude", key: "provider", value: "openrouter" }])
  ok = true
  await expect(makeFix(desk, asked), "signed in since").rejects.toThrow("nothing to change")
})

test("an OpenRouter key says when it ends and what is left on it, a few days ahead", async () => {
  const text = '[claude]\nprovider = "openrouter"\n'
  expect(await openrouterChecks(installationOf())).toEqual([])
  expect(await standing(text, {})).toMatchObject({ state: "ok", said: "No end date and no spending limit." })
  expect(await standing(text, { expires_at: inDays(30), limit_remaining: 17.391 })).toMatchObject({ state: "ok", params: { left: "$17.39" } })
  expect(await standing(text, { expires_at: inDays(3) })).toMatchObject({ state: "warn", said: "Ends on {{end}}, with no spending limit." })
  expect(await standing(text, { limit_remaining: 0 })).toMatchObject({ state: "error", params: { left: "$0.00" } })
  expect(await standing(text, {}, 401)).toMatchObject({ state: "error", said: "OpenRouter refuses this key." })
  expect(await standing("", {}, 401), "no session runs on it").toMatchObject({ state: "warn" })
  expect(await standing(text, {}, 404)).toMatchObject({ state: "warn", said: "OpenRouter could not say how this key stands." })
})

test("the subscription's usage is read only for a reserve that waits on it", async () => {
  const text = "[runner]\nwait_for_credits = true\n"
  const usage = { ...installationOf().usage, lastRead: () => 0 }
  const blind = await providerChecks(installationOf({ text, usage }), true)
  expect(named(blind, "claude.usage")).toMatchObject([{ state: "warn", params: { when: "never" } }])
  const reading = { readAt: 1_766_000_000, windows: [{ name: "five_hour" as const, percent: 42.4, resetsAt: 0 }] }
  const seen = await providerChecks(installationOf({ text, usage: { ...usage, read: () => Promise.resolve(reading) } }), true)
  expect(linesOf(seen)).toContain("session 42% — read ")
  const off = "[runner]\nwait_for_credits = false\n"
  expect(named(await providerChecks(installationOf({ text: off, usage }), true), "claude.usage")).toEqual([])
})

test("an empty ticket's model is said, and that Fable is a ticket's choice", () => {
  const found = modelChecks(installationOf().config)
  expect(named(found, "claude.fable")).toMatchObject([{ state: "info", params: { instead: "opus" } }])
  expect(verdicts(found)).toContain("claude.model ok")
  const text = '[claude]\nprovider = "openrouter"\n[runner]\nideas_model = "sonnet"\n'
  const routed = modelChecks(installationOf({ text, secrets: { OPENROUTER_API_KEY: "sk-or-1234567890" } }).config)
  // OpenRouter serves Claude's own names: nothing to warn about.
  expect(verdicts(routed).filter((verdict) => verdict.endsWith("warn"))).toEqual([])
})

// -- GitHub ---------------------------------------------------------------------

const SIGNED_OUT = { when: "auth status", err: "You are not logged into any GitHub hosts", code: 1 }

const through = (http = installed().http, text = "") => {
  const desk = installationOf({ http, text })
  desk.apps.save(APP)
  return desk
}

test("the GitHub App and gh are one way to reach GitHub", async () => {
  const both = through(undefined, '[github]\nacme = "acme-bot"\n')
  fake(both.on, "gh", [{ when: "auth status" }, { when: "auth token", out: "gho_x\n" }])
  const found = await githubAccess(both)
  expect(verdicts(found)).toEqual(["github.access ok", "github.access ok", "github.account ok"])
  // Beside an App, `gh` missing or signed out is a warning; alone, an error.
  const app = through()
  expect(verdicts(await githubAccess(app))).toEqual(["github.access ok", "github.access warn"])
  fake(app.on, "gh", [SIGNED_OUT])
  expect(verdicts(await githubAccess(app))).toEqual(["github.access ok", "github.access warn"])

  const nowhere = await githubAccess(through(gitHubApi(() => [200, []]).http))
  expect(nowhere[0]).toMatchObject({ state: "error", url: expect.stringContaining("installations/new") })
  const broken = await githubAccess(through(gitHubApi(() => [401, { message: "bad credentials" }]).http))
  expect(broken[0]).toMatchObject({ state: "error", evidence: expect.stringContaining("bad credentials") })
  const tokenless = gitHubApi(({ path }) =>
    path.startsWith("/app/installations?") ? [200, [{ id: 7, account: { login: "Hermez" }, repository_selection: "all" }]] : [403],
  )
  expect((await githubAccess(through(tokenless.http)))[0]).toMatchObject({ state: "error", params: { account: "Hermez" } })
})

test("without an App, gh counts only once a project has a repository", async () => {
  const text = '[github]\nacme = "acme-bot"\n'
  const desk = installationOf({ text })
  expect(verdicts(await githubAccess(desk))).toEqual(["github.access error"])
  const [alone] = await githubAccess(desk, false)
  expect(alone).toMatchObject({ state: "info", said: expect.stringContaining("no pull request") })
  fake(desk.on, "gh", [SIGNED_OUT, { when: "auth token", code: 1 }])
  expect(verdicts(await githubAccess(desk)), "[github] names nobody signed in").toEqual(["github.access error", "github.account error"])
  expect(verdicts(await githubAccess(desk, false))).toContain("github.access info")
})

test("who the GitHub token is, and what it lacks", async () => {
  expect(verdicts(await tokenChecks(installationOf()))).toEqual(["github.token info"])
  const lacking = {
    login: "salva",
    kind: "fine-grained",
    repositories: ["a/b"],
    writable: [],
    missing: [{ permission: "contents", level: "write" }],
    warnings: ["no workflows permission"],
  }
  type Access = Parameters<typeof tokenChecks>[0]["access"]
  const said = (given: object) =>
    tokenChecks({ access: { unavailable: () => "", token: () => "github_pat_x", source: () => "vault", ...given } as unknown as Access })
  const [locked] = await said({ unavailable: () => "pass: no such item" })
  expect(locked).toMatchObject({ state: "error", evidence: "pass: no such item" })
  const found = await said({ check: () => Promise.resolve(lacking) })
  expect(verdicts(found)).toEqual(["github.token error", "github.token warn"])
  expect(found[0]?.params["needs"]).toBe("contents (write)")
  const whole = { ...lacking, missing: [], warnings: [] }
  expect(verdicts(await said({ check: () => Promise.resolve(whole) }))).toEqual(["github.token ok"])

  const refused = installationOf({ http: gitHubApi(() => [401, { message: "Bad credentials" }]).http })
  vi.stubEnv("PONOS_GITHUB_TOKEN", "github_pat_mine123456")
  expect((await tokenChecks(refused))[0]).toMatchObject({ state: "error", evidence: expect.stringMatching(/./) })
})

test("an account whose Actions billing refuses its jobs is a warning", () => {
  const desk = installationOf()
  expect(billingChecks(desk)).toEqual([])
  holdBilling(desk.board, "acme", "Acme", "recent account payments have failed")
  expect(billingChecks(desk)).toMatchObject([
    { code: "github.billing", state: "warn", params: { account: "Acme" }, evidence: "recent account payments have failed" },
  ])
})

// -- the projects ---------------------------------------------------------------

test("a project whose folder is gone, one to clone, and one with no remote", async () => {
  const desk = installationOf()
  const of = (given: object) => projectChecks(desk, { id: "1", name: "Ghost", repository: "", path: "", ...given })
  const gone = await of({ path: "/nonexistent/ghost" })
  expect(verdicts(gone)).toEqual(["projects.path error"])
  expect(linesOf(gone)).toContain("Ghost")
  // A repository to clone is not a mistake: it is fetched when its first ticket starts.
  expect(verdicts(await of({ repository: "acme/later" }))).toEqual(["projects.path warn"])
  const bare = join(desk.on.root, "bare")
  sh(desk.on.root, "init", "-q", bare)
  const found = await of({ path: bare })
  expect(verdicts(found)).toEqual(["projects.path ok", "projects.remote error"])
  expect(found[1]?.steps).toHaveLength(1)
})

test("a clone that never recorded its default branch is given one, once confirmed", async () => {
  const desk = installationOf()
  const { clone } = repository(desk.on)
  const id = desk.ledger.create("projects", "Site", { Path: clone })
  const project = { id: id.replaceAll("-", ""), name: "Site", repository: "", path: clone }
  const branch = async () => named(await projectChecks(desk, project), "projects.branch")
  expect(await branch()).toMatchObject([{ state: "ok", params: { branch: "main" } }])
  sh(clone, "remote", "set-head", "origin", "--delete")
  const [unknown] = await branch()
  expect(unknown).toMatchObject({ state: "warn", fix: { action: "project_branch", target: project.id } })
  const asked = { action: "project_branch", target: project.id }
  await expect(makeFix(desk, { ...asked, confirmed: false })).rejects.toThrow("once it is confirmed")
  await expect(makeFix(desk, { ...asked, target: "nobody", confirmed: true })).rejects.toThrow("not on the board")
  expect(await makeFix(desk, { ...asked, confirmed: true })).toBe("main")
  expect(await branch()).toMatchObject([{ state: "ok" }])
})

test("every repository of the workspace folder is looked through", async () => {
  const missing = installationOf({ text: '[runner]\nworkspace_root = "/nonexistent/workspace"\n' })
  expect(verdicts(await workspaceChecks(missing))).toEqual(["projects.workspace error"])

  const on = machine()
  const root = join(on.root, "workspace")
  sh(on.root, "init", "-q", "-b", "dev", join(root, "site"))
  sh(join(root, "site"), "remote", "add", "origin", "https://github.com/acme/site.git")
  const desk = installationOf({ on, http: installed().http, text: `[runner]\nworkspace_root = "${root}"\n` })
  desk.apps.save({ ...APP, owner: "acme" })
  vi.spyOn(desk.apps, "covers").mockResolvedValue(false)
  fake(on, "gh", [{ when: "run list", out: "[]" }])
  const found = await workspaceChecks(desk)
  expect(verdicts(found)).toEqual(["projects.workspace ok", "projects.ci warn", "github.reach warn"])
  expect(found[1]?.params["repository"]).toBe("site")
  expect(found[2]?.params).toEqual({ repository: "acme/site" })
})

// -- the whole --------------------------------------------------------------------

test("a repository its project answered for is said once, and the groups keep their order", () => {
  const params = { repository: "acme/site" }
  const found = inOrder([
    check("machine.git", "ok", "git", ""),
    check("github.reach", "warn", "", "", { params }),
    check("github.reach", "warn", "", "", { params: { repository: "acme/other" } }),
    check("board.tickets", "ok", "", ""),
    check("github.repository", "ok", "", "", { params }),
  ])
  expect(found.map(({ code, params: { repository: of } }) => [code, of])).toEqual([
    ["board.tickets", undefined],
    ["github.reach", "acme/other"],
    ["github.repository", "acme/site"],
    ["machine.git", undefined],
  ])
})

test("a sound installation has nothing to fix, and a check that breaks takes no other with it", async () => {
  const on = machine()
  mkdirSync(join(on.root, "workspace"))
  const text = `[runner]\nworkspace_root = "${join(on.root, "workspace")}"\n[notify]\ndesktop = false\n`
  const desk = installationOf({ on, text })
  // Whatever is left on the disk these cases run on.
  Object.assign(desk.config.runner, { min_free_disk_mb: 0 })
  chmodSync(on.state, 0o700)
  fake(on, "claude", [{ when: "--version", out: "2.1.0 (Claude Code)\n" }])
  const found = await runHealth(desk, "9.9.9")
  expect(linesOf(found.filter(({ state }) => state === "error"))).toBe("")
  expect(new Set(found.map(({ group }) => group))).toEqual(new Set(["board", "github", "claude", "projects", "machine", "settings"]))
  expect(linesOf(found)).toContain("Claude Code 2.1.0 is installed at")
  expect(found.filter(({ code }) => code.endsWith(".unknown"))).toEqual([])

  vi.spyOn(desk.library, "used").mockImplementation(() => {
    throw new Error("the disk went away\nfor good")
  })
  const broken = await runHealth(desk, "9.9.9")
  expect(named(broken, "settings.unknown")).toMatchObject([{ state: "warn", evidence: "the disk went away" }])
  expect(named(broken, "machine.git")).toHaveLength(1)
})

/** Every string literal of a piece of source, and where each starts. */
const LITERAL = /"((?:[^"\\\n]|\\.)*)"/g

test("every sentence the console's band can draw is translated", () => {
  // A check that is only ever green, or only said in grey, never reaches the band: its French
  // would be weight in the first load of every French page, for nothing.
  const root = resolve(import.meta.dirname, "../src/health")
  const french = ["french.ts", "health-french.ts"]
    .map((name) => readFileSync(resolve(import.meta.dirname, "../../console/src/lib", name), "utf8"))
    .join("")
  const core = resolve(import.meta.dirname, "../../../packages/core/src/agent/health.ts")
  const sources = [...readdirSync(root).map((name) => join(root, name)), core].map((path) => readFileSync(path, "utf8"))
  const sentences = new Set<string>()
  for (const source of sources) {
    // From each `check(…, "warn" | "error", …)` to the end of its call.
    for (const { index } of source.matchAll(/\b(?:check|warn|said|vaulted|validated|scheduled|console|fix|installing|inClear)\(/g)) {
      const call = callAt(source, source.indexOf("(", index))
      if (/^\(\s*(?:"[\w.]+",\s*)?"(?:ok|info)"/.test(call)) continue
      for (const [, text = ""] of call.matchAll(LITERAL)) if (/^[A-Z{`].* .*[.:?`…)]$/s.test(text)) sentences.add(text)
    }
  }
  const known = (text: string) => french.includes(`"${text}":`) || french.includes(`"${text}"`)
  expect(sentences.size).toBeGreaterThan(90)
  expect([...sentences].filter((text) => !known(text))).toEqual([])
})

/** The call whose parenthesis opens there, strings skipped. */
function callAt(source: string, from: number): string {
  let depth = 0
  for (let here = from; here < source.length; here += 1) {
    const one = source[here]
    if (one === '"' || one === "`") {
      here += 1
      while (source[here] !== one) here += source[here] === "\\" ? 2 : 1
    } else if (one === "(") depth += 1
    else if (one === ")" && --depth === 0) return source.slice(from, here + 1)
  }
  return ""
}
