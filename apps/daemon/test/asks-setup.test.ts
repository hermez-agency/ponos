/** What the first connection asks of the daemon, where the contract has no service to answer it: the keys, and a machine with nothing on it. */

import { existsSync } from "node:fs"
import { join } from "node:path"

import { Http, installation, load } from "@ponos/core/agent"
import { expect, test } from "vitest"

import { setupAsks } from "../src/asks-setup.ts"
import type { Runner } from "../src/runner.ts"
import { executable, machine, write } from "./support.ts"

/** The daemon of a machine with that configuration, whose services answer 200 to one key and refuse the others. */
function connecting(toml: string, { good = "", ...keys }: Record<string, string> = {}) {
  const on = machine()
  write(on.root, { "config.toml": toml })
  const asked: string[] = []
  const http = new Http({
    pause: () => Promise.resolve(),
    fetch: (request) => {
      const key = request.headers.get("x-api-key") ?? (request.headers.get("authorization") ?? "").replace(/^Bearer /, "")
      asked.push(`${new URL(request.url).host} ${key}`)
      return Promise.resolve(Response.json({ data: {} }, { status: key === good ? 200 : 401 }))
    },
  })
  const here = installation({ HOME: on.root, PATH: on.bin, ...keys })
  const read = () => load({ path: join(on.root, "config.toml"), secrets: {}, machine: here })
  const access = { token: () => "", mode: () => "" }
  const runner = { config: read(), reconfigure: () => void (runner.config = read()), http, machine: here, masking: { mask: (said: string) => said } }
  const whole = Object.assign(runner, { access, apps: { describe: () => Promise.resolve([]) }, state: on.state }) as unknown as Runner
  const asks = setupAsks(() => whole)
  return { on, asked, ask: (name: string, given = {}) => Promise.resolve(asks[name]?.(given)) }
}

test("the key typed is tried, else the one a session would be handed", async () => {
  const { asked, ask } = connecting("", { good: "sk-ant-good", ANTHROPIC_API_KEY: "sk-ant-good" })
  expect(await ask("setup/provider", { provider: "api_key", key: "sk-ant-other" })).toEqual({ ok: false, said: "Anthropic refused this key" })
  expect(await ask("setup/provider", { provider: "api_key" })).toMatchObject({ ok: true })
  expect(await ask("setup/provider", { provider: "openrouter", key: "sk-or-other" })).toMatchObject({ ok: false })
  expect(await ask("setup/provider", { provider: "openrouter" })).toEqual({ ok: false, said: "no key" })
  expect(asked).toEqual(["api.anthropic.com sk-ant-other", "api.anthropic.com sk-ant-good", "openrouter.ai sk-or-other"])
})

test("without Claude Code, the step gives what installs it, and a demonstration that failed the same", async () => {
  const { ask } = connecting("")
  const install = "curl -fsSL https://claude.ai/install.sh | bash"
  expect(await ask("setup/claude")).toMatchObject({ ok: false, installed: false, install, command: "claude auth login" })
  expect(await ask("setup/cause")).toEqual({ cause: "Claude Code is not installed on this machine", command: install })
  expect(await ask("setup/github")).toMatchObject({ state: "missing", via: "gh", said: "gh is not installed" })
})

test("a provider with no key is the cause, whatever Claude Code says", async () => {
  const { ask } = connecting('[claude]\nprovider = "openrouter"\n')
  expect(await ask("setup/cause")).toMatchObject({ cause: expect.stringContaining("with no key"), command: "" })
})

test("the workspace folder is made by the summary, which then agrees with doctor", async () => {
  const { on, ask } = connecting("")
  executable(join(on.bin, "claude"), `#!/bin/sh\necho '{"loggedIn": true, "email": "me@example.com", "subscriptionType": "max"}'`)
  const said = await ask("setup/summary")
  const root = join(on.root, "workspace")
  expect(said).toMatchObject({ projects: { state: "ok", root, repositories: 0 }, provider: { state: "ok", account: "me@example.com (max)" }, channels: { state: "missing" } })
  expect(existsSync(root)).toBe(true)
  // `gh` is optional, and said on GitHub's line.
  expect((said as { machine: { needs: { name: string }[] } }).machine.needs.map(({ name }) => name)).not.toContain("gh")
})
