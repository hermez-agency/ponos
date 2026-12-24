import { join } from "node:path"

import { type Need, neededAccess } from "@ponos/core"
import { expect, it } from "vitest"

import { checkAccess, type Place } from "../src/access.ts"
import { prepare } from "../src/preparation.ts"
import { type Given, providersOf, ready, running } from "./run-support.ts"
import { type Answer, fake, machine, reread } from "./support.ts"

const PLACE: Place = { project: "ponos", page: "p", repository: null }

function looking(given: Given = {}) {
  const on = machine()
  const desk = running(on, given)
  const states = async (line: string) =>
    (await checkAccess(desk, neededAccess(`Accès requis : ${line}`), PLACE)).map(({ state }) => state)
  const install = (answer: Answer) => {
    fake(on, "npm", [answer])
    fake(on, "gh", [answer])
  }
  return { on, desk, states, install }
}

it("finds npm and github present, absent or unsure", async () => {
  const { states, install } = looking()
  expect(await states("npm, github")).toEqual(["unsure", "unsure"])
  install({ when: "" })
  expect(await states("npm, github")).toEqual(["present", "present"])
  install({ when: "", code: 1, err: "npm error code ENEEDAUTH" })
  expect(await states("npm")).toEqual(["absent"])
  install({ when: "", code: 1, err: "no oauth token found for github.com" })
  expect(await states("github")).toEqual(["absent"])
  // A registry that is down says nothing about the sign-in, and the output never decides.
  install({ when: "", code: 1, out: "ENEEDAUTH no oauth token", err: "npm error code ECONNREFUSED" })
  expect(await states("npm, github")).toEqual(["unsure", "unsure"])
})

it("tries a granted npm token by its name, and never writes its value", async () => {
  const token = "npm_secret_value_123"
  const { on, desk } = looking({ granted: () => ({ NPM_TOKEN: "env:T" }), providers: providersOf({ env: { T: token } }) })
  const npm = fake(on, "npm", [{ when: "whoami", code: 1, err: "npm error code E401" }])
  const [found] = await checkAccess(desk, [{ kind: "npm", name: "" }], PLACE)
  expect(found).toMatchObject({ state: "absent", command: "npm login" })
  expect(npm.calls().map(({ args }) => args.length)).toEqual([1, 3])
  expect(JSON.stringify(npm.calls())).not.toContain(token)
  expect(desk.masking.mask(`the token is ${token}`)).not.toContain(token)
})

it("does not call a sign-in absent when a key could not be read", async () => {
  const { on, desk } = looking({ granted: () => ({ NPM_TOKEN: "keyring:T" }) })
  fake(on, "npm", [{ when: "whoami", code: 1, err: "npm error code ENEEDAUTH" }])
  expect(await checkAccess(desk, [{ kind: "npm", name: "" }], PLACE)).toMatchObject([{ state: "unsure" }])
})

const locked = () => {
  throw new Error("the vault does not open")
}

it("finds a key of the vault present, absent or unsure", async () => {
  const need: Need = { kind: "vault", name: "KEY" }
  const look = async (given: Given) => (await checkAccess(looking(given).desk, [need], PLACE))[0]
  const providers = providersOf({ env: { THERE: "a value" } })
  expect((await look({ providers }))?.said?.phrase).toBe("access-vault-grant")
  expect((await look({ providers, granted: () => ({ KEY: "env:NOTHING" }) }))?.said).toEqual({
    phrase: "access-vault-empty",
    values: { name: "KEY", project: "ponos", provider: "env" },
  })
  expect((await look({ providers, granted: () => ({ KEY: "env:THERE" }) }))?.state).toBe("present")
  expect((await look({ providers, granted: () => ({ KEY: "keyring:x" }) }))?.state).toBe("unsure")
  expect((await look({ granted: locked }))?.state).toBe("unsure")
})

it("checks a browser only as far as this machine knows", async () => {
  const text = '[browsers.hermez]\nfolder = "/tmp/hermez"\n'
  let why = "Playwright is not installed"
  const { on, desk, states } = looking({ text, browserMissing: () => why })
  expect(await states("navigateur ponos, navigateur chrome")).toEqual(["absent", "unsure"])
  why = ""
  expect(await states("navigateur ponos")).toEqual(["present"])
  expect(desk.config.browsers.profiles).toHaveProperty("hermez")
  expect(await states("navigateur hermez")).toEqual(["absent"])
  fake(on, "playwright-mcp", [])
  expect(await states("navigateur hermez")).toEqual(["present"])
})

it("blocks a ticket whose access is missing before any session", async () => {
  const { desk, install } = looking()
  install({ when: "", code: 1, err: "npm error code ENEEDAUTH" })
  const ticket = ready(desk, "Publish the version", "Accès requis : npm", { kind: "writing", model: "opus" })
  expect(await prepare(desk, ticket)).toBeNull()
  expect(reread(desk.board, ticket)).toMatchObject({ status: "blocked", block: "access.credentials", session: "" })
  const [comment] = desk.ledger.comments(ticket.id)
  expect(comment?.text).toContain("npm login")
  expect(desk.rung).toEqual(["blocked access.credentials"])
})

it("starts a ticket whose access cannot be checked", async () => {
  const { on, desk } = looking()
  const ticket = ready(desk, "Publish", "Accès requis : npm, navigateur hermez", { kind: "writing", model: "opus" })
  expect(await prepare(desk, ticket)).toMatchObject({ workdir: expect.stringContaining(join(on.state, "scratch")) })
  expect(desk.said.filter((line) => line.includes("access not checked"))).toHaveLength(2)
})
