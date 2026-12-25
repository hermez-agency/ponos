/** `health/settings.ts`: what `config.toml` and the vault say — `tests/test_health.py` and the doctor's cases beside it. */

import { chmodSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { problemsIn } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { makeFix } from "../src/health/index.ts"
import {
  attributionCheck,
  budgetCheck,
  consoleChecks,
  grantChecks,
  ideasChecks,
  languageChecks,
  secretChecks,
  selfReviewCheck,
  settingsChecks,
  validationChecks,
  vaultChecks,
} from "../src/health/settings.ts"
import { installationOf, linesOf, verdicts } from "./health-support.ts"
import { providersOf } from "./run-support.ts"
import { config, machine } from "./support.ts"

const DAY = 86_400_000

test("no limit is said, with one to start from once there is a history", () => {
  const desk = installationOf()
  expect(budgetCheck(desk)).toMatchObject({ state: "warn", said: expect.stringContaining("No spending limit") })
  expect(budgetCheck(desk).steps[0]).toContain("{{least}} days")
  const spent = desk.board.client.prepare("INSERT INTO spending (at, ticket, cost_usd) VALUES (?, '', 10)")
  for (const ago of [1, 2, 3, 4, 5]) spent.run(new Date(Date.now() - ago * DAY).toISOString())
  const limited = (text: string) => budgetCheck({ ...desk, config: config(desk.on, text) })
  const only = limited("[budget]\nper_ticket_usd = 2\n")
  expect(only).toMatchObject({ state: "warn", said: expect.stringContaining("only ${{ticket}} a session"), params: { proposed: "15" } })
  expect(only.cause, "the amounts are the CLI's").toContain("reports")
  expect(limited("[budget]\ndaily_usd = 15\n")).toMatchObject({ state: "ok", params: { daily: "15.00" } })
})

test("where the secrets are, and what is left in clear", () => {
  const { config: read, vault } = installationOf()
  expect(secretChecks(read, vault)).toMatchObject([{ state: "ok", said: expect.stringContaining("environment") }])
  vault.keepOwn({ PONOS_WEB_TOKEN: "tok" })
  expect(secretChecks(read, vault)).toMatchObject([{ state: "ok", params: { names: "PONOS_WEB_TOKEN" } }])
  const legacy = join(dirname(read.path), "secrets.env")
  writeFileSync(legacy, "PONOS_WEB_TOKEN=tok\n")
  expect(secretChecks(read, vault)).toMatchObject([{ state: "error", params: { target: legacy } }])
  expect(verdicts(secretChecks({ ...read, exposed: ["web.token"] }, vault))).toEqual(["settings.secrets error", "settings.secrets error"])
})

test("a language nobody speaks here", () => {
  const { runner } = config(machine())
  const found = languageChecks({ ...runner, language: "de" })
  expect(verdicts(found)).toEqual(["settings.language warn", "settings.language info"])
  expect(found[0]?.params).toEqual({ key: "language", asked: "de" })
  expect(verdicts(languageChecks({ ...runner, language: "fr" }))).toEqual(["settings.language info"])
})

test("what leaves the machine unread, and what cannot be merged", () => {
  const desk = installationOf({ text: '[runner]\nforce_validated = ["code"]\n' })
  const said = (given: object) => validationChecks({ ...desk, config: { ...desk.config, runner: { ...desk.config.runner, ...given } } })
  const forced = linesOf(said({ push: false }))
  expect(forced).toContain("Force validated: code")
  expect(forced).toContain("no pull request is opened to merge")
  const found = said({ rebase: false, force_validated: [], force_validated_code: false })
  expect(linesOf(found)).toContain("runner.rebase is off")
  expect(linesOf(found)).not.toContain("Force validated")
  expect(problemsIn(found), "a choice, said, never counted").toBe(0)

  desk.settings.setSetup("p1", "Site", "pnpm install")
  desk.settings.setValidation("p1", "Site", { code: true })
  const own = linesOf(said({}))
  expect(own).toContain("An automatic validation of their own, over the lines above: Site.")
  expect(own).toContain("minutes at most): Site.")
})

test("the self-review and the signature are choices, said", () => {
  expect(selfReviewCheck({ self_review: true, review_model: "" })).toMatchObject({ state: "ok", params: { model: "the ticket’s own model" } })
  expect(selfReviewCheck({ self_review: false, review_model: "" }).state).toBe("info")
  expect([attributionCheck({ attribution: true }).state, attributionCheck({ attribution: false }).state]).toEqual(["info", "ok"])
})

test("which key each project is given by the vault, never its value", () => {
  const desk = installationOf()
  expect(verdicts(grantChecks(desk))).toEqual(["settings.vault info"])
  const wrong = { ...desk, config: config(desk.on, '[vault]\nprovider = "1pass"\n') }
  expect(grantChecks(wrong)[0]?.state).toBe("error")
  desk.settings.setVault("ponos-1", "Ponos", { NPM_TOKEN: "env:PONOS_TEST_NPM" })
  const found = grantChecks({ ...desk, providers: providersOf({ env: { PONOS_TEST_NPM: "npm_0123456789abcdef" } }) })
  expect(problemsIn(found)).toBe(0)
  expect(linesOf(found)).toContain("Ponos is given NPM_TOKEN")
  expect(linesOf(found)).not.toContain("npm_0123")
  const missing = grantChecks({ ...desk, providers: providersOf({ env: {} }) })
  expect(problemsIn(missing)).toBe(1)
  expect(linesOf(missing)).toContain("NPM_TOKEN")
})

test("a key the runner keeps for itself is refused to a project", () => {
  const desk = installationOf()
  desk.settings.setVault("p1", "Brevo", { B_TOKEN: "env:B", ANTHROPIC_API_KEY: "x" })
  const found = grantChecks({ ...desk, providers: providersOf({ env: { B: "b-token-123456" } }) })
  expect(found.filter(({ state }) => state === "error")).toMatchObject([{ evidence: expect.stringContaining("ANTHROPIC_API_KEY") }])
  expect(linesOf(found)).toContain("Brevo is given B_TOKEN.")
})

const SECRET = "tok-0123456789-abcdef"
const token = (name: string, projects: string[], expires = "") => ({
  name,
  kind: "token",
  values: { value: SECRET },
  projects,
  ...(expires && { expires }),
})
const dated = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10)

test("where the vault's key is, what expires and what is given to nobody", () => {
  const { vault } = installationOf()
  expect(vaultChecks(vault), "nothing to say of a vault never used").toEqual([])
  vault.create(token("OLD", ["Leadz"], dated(-2)))
  vault.create(token("SOON", ["Leadz"], dated(3)))
  vault.create(token("ALONE", []))
  const found = vaultChecks(vault)
  const of = (state: string, said: string) => found.find((one) => one.state === state && one.said.includes(said))?.params
  expect(of("warn", "The vault's key is a file")).toEqual({ path: vault.keys.path })
  expect(of("error", "Past their expiry date")).toEqual({ names: "OLD" })
  expect(of("warn", "Expiring within")).toMatchObject({ names: "SOON" })
  expect(of("warn", "Granted to no project")).toEqual({ names: "ALONE" })
  chmodSync(vault.path, 0o644)
  expect(vaultChecks(vault).find(({ said }) => said.includes("read by others"))?.params["path"]).toBe(vault.path)
  expect(JSON.stringify(found)).not.toContain(SECRET)
})

test("a vault whose key is gone is said once, and takes no other line with it", () => {
  const desk = installationOf()
  desk.vault.create(token("NPM_TOKEN", ["Leadz"]))
  writeFileSync(desk.vault.keys.path, "not a key\n")
  const found = settingsChecks(desk)
  expect(found.filter(({ said }) => said === "The vault of Ponos cannot be opened.")).toHaveLength(1)
  expect(verdicts(found)).toContain("settings.console ok")
})

test("an entry granted to nobody is given to every project, once confirmed", async () => {
  const desk = installationOf()
  const { vault } = desk
  const alone = vault.create(token("OPEN_ROUTER", []))
  const other = vault.create(token("ANTHROPIC_KEY", []))
  vault.create(token("LISTED", ["Leadz"]))
  const unasked = () => vaultChecks(vault).find(({ said }) => said.includes("no project"))
  const warned = unasked()
  expect(warned).toMatchObject({
    params: { names: "ANTHROPIC_KEY, OPEN_ROUTER" },
    fix: { action: "vault_every_project", target: "ANTHROPIC_KEY,OPEN_ROUTER" },
  })
  const asked = { action: "vault_every_project", target: `${warned?.fix?.target},LISTED`, by: "salva" }
  await expect(makeFix(desk, { ...asked, confirmed: false })).rejects.toThrow("once it is confirmed")
  // Given projects meanwhile: kept as they are, and LISTED, never named, is left alone.
  vault.change(other.name, { projects: ["Ponos"] })
  expect(await makeFix(desk, { ...asked, confirmed: true })).toBe("1 entry given to every project")
  expect(Object.fromEntries(vault.entries().map(({ name, projects }) => [name, projects]))).toEqual({
    ANTHROPIC_KEY: ["Ponos"],
    LISTED: ["Leadz"],
    OPEN_ROUTER: ["*"],
  })
  expect(vault.history(alone.id)[0]).toMatchObject({ action: "projects", by: "salva", project: "*" })
  expect(unasked()).toBeUndefined()
})

test("half a sign-in, a connector claude.ai cannot add, and a model with no key", () => {
  const on = machine()
  const none = { files: 0, bytes: 0 }
  const said = (text: string, secrets = {}) => consoleChecks(config(on, text, secrets), none)
  const half = linesOf(said('[web]\nemail = "me@example.com"\nurl = "http://box.lan"\n'))
  expect(half).toContain("is opened with its token")
  expect(half).toContain("Half a sign-in")
  expect(half).toContain("web.url is http://box.lan: claude.ai only adds a connector at an https:// address")
  const signed = said('[web]\nemail = "me@example.com"\nurl = "https://box.ts.net"\n', { PONOS_WEB_PASSWORD: "a long one" })
  expect(problemsIn(signed)).toBe(0)
  expect(verdicts(signed)).toContain("settings.mcp ok")
  expect(linesOf(signed)).toContain("by signing in as me@example.com")
  const base = config(on)
  const routed = consoleChecks({ ...base, web: { ...base.web, chat_model: "openai/gpt-5", trusted_proxies: ["10.0.0.0/8", "box"] } }, none)
  expect(verdicts(routed)).toContain("settings.chat warn")
  expect(linesOf(routed)).toContain("web.trusted_proxies: box is neither an address nor a network")
})

test("whether the ideas schedule can fire", () => {
  const { runner } = config(machine())
  const said = (given: object) => ideasChecks({ ...runner, ...given })
  expect(verdicts(said({}))).toEqual(["settings.ideas info"])
  const never = said({ ideas_schedule: "cron", ideas_cron: "every day" })
  expect(never).toMatchObject([{ state: "error", evidence: expect.stringContaining("cron line") }])
  const found = verdicts(said({ ideas_schedule: "daily", ideas_at: "09:00", ideas_scope: "selected" }))
  expect(found).toContain("settings.ideas ok")
  expect(found, "selected, and nothing selected").toContain("settings.ideas warn")
})
