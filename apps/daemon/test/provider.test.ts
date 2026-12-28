/** The cases of `test_provider.py` and `test_openrouter.py`, and what a ticket's page says of its model. */

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import {
  audioFormat,
  Catalogue,
  claudeDefault,
  Http,
  installation,
  load,
  ticketModel,
  transcribe,
  TranscriptionError,
  Unavailable,
} from "@ponos/core/agent"
import { expect, test, vi } from "vitest"

import {
  checkAnthropicKey,
  checkLogin,
  checkOpenrouterKey,
  describeProvider,
  maskedKey,
  providerEnvironment,
  providerOf,
  providerProblem,
} from "../src/provider.ts"
import { executable, machine } from "./support.ts"

/** The configuration a file and the keys kept beside it read as. */
function configured(toml = "", secrets: Record<string, string> = {}) {
  const { root } = machine()
  const path = join(root, "config.toml")
  writeFileSync(path, toml)
  return load({ path, secrets, machine: installation({ HOME: root }) })
}

/** A service of the case's own: what it was asked, and what it answers. */
function service(answer: (request: Request) => Response | Promise<Response>) {
  const asked: Request[] = []
  const http = new Http({
    fetch: async (request) => {
      asked.push(request.clone())
      return answer(request)
    },
    pause: async () => {},
  })
  return { http, asked }
}

const KEY = { OPENROUTER_API_KEY: "sk-or-1234567890" }
const ANTHROPIC = { ANTHROPIC_API_KEY: "sk-ant-abcdefghijkl" }

test("a file with no provider runs its sessions where it always did", () => {
  const plain = configured()
  expect([providerOf(plain), providerEnvironment(plain)]).toEqual(["cli", {}])
  // A key alone changes nothing about who answers.
  const keyed = configured("", KEY)
  expect(providerOf(keyed)).toBe("cli")
  expect(providerEnvironment(keyed)).toEqual({
    OPENROUTER_API_KEY: "sk-or-1234567890",
    OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
  })
})

test("a routed session is told where to go, and with what", () => {
  const routed = configured('[claude]\nprovider = "openrouter"\n', KEY)
  expect(providerOf(routed)).toBe("openrouter")
  expect(providerEnvironment(routed)).toEqual({
    OPENROUTER_API_KEY: "sk-or-1234567890",
    OPENROUTER_BASE_URL: "https://openrouter.ai/api/v1",
    ANTHROPIC_BASE_URL: "https://openrouter.ai/api",
    ANTHROPIC_AUTH_TOKEN: "sk-or-1234567890",
  })
  // Chosen on purpose, the CLI wins over a key that is only there.
  const cli = providerEnvironment(configured('[claude]\nprovider = "cli"\n', KEY))
  expect(cli).not.toHaveProperty("ANTHROPIC_AUTH_TOKEN")
})

test("a slug goes to OpenRouter whoever answers the others, and to a gateway of your own", () => {
  const keyed = configured("", KEY)
  const slug = "deepseek/deepseek-v3.1-terminus"
  expect(providerEnvironment(keyed, slug)["ANTHROPIC_BASE_URL"]).toBe("https://openrouter.ai/api")
  for (const [base_url, there] of [
    ["https://gw.example/anthropic", "https://gw.example/anthropic"],
    ["https://gw.example/v1/", "https://gw.example"],
  ] as const) {
    const own = { ...keyed, openrouter: { ...keyed.openrouter, base_url } }
    expect(providerEnvironment(own, slug)["ANTHROPIC_BASE_URL"]).toBe(there)
  }
  expect(providerEnvironment(configured(), slug)).toEqual({})
})

test("an Anthropic key is handed over only when it is the provider", () => {
  const keyed = configured('[claude]\nprovider = "api_key"\n', ANTHROPIC)
  expect(providerEnvironment(keyed)).toEqual({ ANTHROPIC_API_KEY: "sk-ant-abcdefghijkl" })
  expect(describeProvider(keyed)).toEqual(["Anthropic API key", "sk-ant…ijkl"])
  expect(providerProblem(keyed)).toBe("")
  // The CLI would sign in with it instead of the subscription.
  expect(providerEnvironment(configured('[claude]\nprovider = "cli"\n', ANTHROPIC))).toEqual({})
  expect(providerProblem(configured('[claude]\nprovider = "api_key"\n'))).toContain("ANTHROPIC_API_KEY")
  expect(providerProblem(configured('[claude]\nprovider = "openrouter"\n'))).toContain("OPENROUTER_API_KEY")
  expect([maskedKey(""), maskedKey("short")]).toEqual(["", "set"])
})

test("the CLI's sign-in is asked of it, with every key out of its environment", async () => {
  const { root, bin } = machine()
  expect(await checkLogin()).toMatchObject({ ok: false, answered: false })
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-in-the-environment")
  const says = (status: unknown) =>
    executable(
      join(bin, "claude"),
      `#!/bin/sh\n[ -z "$ANTHROPIC_API_KEY" ] || exit 9\ncat <<'END'\n${JSON.stringify(status)}\nEND\n`,
    )
  says({ loggedIn: true, authMethod: "oauth_token" })
  expect(await checkLogin()).toMatchObject({ ok: true, said: expect.stringContaining("CLAUDE_CODE_OAUTH_TOKEN") })
  says({ loggedIn: false })
  expect(await checkLogin()).toMatchObject({ ok: false, answered: true, said: "not signed in — claude auth login" })
  says({ loggedIn: true, email: "ada@example.org", subscriptionType: "max", loginExpiresAt: "2999-01-01T00:00:00Z" })
  expect(await checkLogin()).toEqual({
    ok: true,
    said: "ada@example.org (max)",
    endsAt: Date.parse("2999-01-01T00:00:00Z") / 1000,
    answered: true,
  })
  says({ loggedIn: true, loginExpiresAt: 1_700_000_000_000 })
  expect(await checkLogin()).toMatchObject({ ok: false, endsAt: 1_700_000_000, answered: true })
  writeFileSync(join(bin, "claude"), `#!${root}/nowhere\n`)
  expect(await checkLogin()).toMatchObject({ ok: false, answered: false })
})

test("a key is asked of whoever sold it, and never said", async () => {
  const ok = service(() => Response.json({ data: { label: "the board" } }))
  const board = { ok: true, said: "accepted by OpenRouter — the board" }
  expect(await checkOpenrouterKey(ok.http, "sk-or-1234567890")).toEqual({ ...board, endsAt: 0, left: null })
  const dated = service(() => Response.json({ data: { label: "the board", expires_at: "2027-01-02T00:00:00.000Z", limit_remaining: 4.5 } }))
  expect(await checkOpenrouterKey(dated.http, "k")).toEqual({ ...board, endsAt: Date.parse("2027-01-02T00:00:00Z") / 1000, left: 4.5 })
  expect(ok.asked[0]?.url).toBe("https://openrouter.ai/api/v1/key")
  expect(await checkAnthropicKey(ok.http, "sk-ant-abcdefghijkl")).toEqual({ ok: true, said: "accepted by Anthropic — sk-ant…ijkl" })
  expect(ok.asked[1]?.headers.get("x-api-key")).toBe("sk-ant-abcdefghijkl")
  for (const [status, said] of [
    [401, "Anthropic refused this key"],
    [404, "Anthropic answered 404"],
  ] as const) {
    expect(await checkAnthropicKey(service(() => new Response("", { status })).http, "k")).toEqual({ ok: false, said })
  }
  expect((await checkAnthropicKey(ok.http, "")).said).toBe("no key")
  const away = service(() => {
    throw new TypeError("fetch failed")
  })
  expect((await checkOpenrouterKey(away.http, "k")).said).toContain("OpenRouter could not be reached")
})

test("a dictated message comes back as its words", async () => {
  const settings = configured("", KEY).openrouter
  const heard = service(() => Response.json({ text: " Bonjour. " }))
  expect(await transcribe(heard.http, settings, Buffer.from("sound"), "audio/webm;codecs=opus", "fr")).toBe("Bonjour.")
  expect(await heard.asked[0]?.json()).toEqual({
    model: settings.transcription_model,
    input_audio: { data: Buffer.from("sound").toString("base64"), format: "webm" },
    language: "fr",
  })
  expect([audioFormat("audio/mp4"), audioFormat("audio/new"), audioFormat("")]).toEqual(["m4a", "new", "webm"])
  await expect(transcribe(heard.http, configured().openrouter, Buffer.from("s"), "")).rejects.toThrow(Unavailable)
  await expect(transcribe(heard.http, settings, Buffer.alloc(0), "")).rejects.toThrow(RangeError)
  const refused = service(() => Response.json({ error: { message: "no credit" } }, { status: 402 }))
  await expect(transcribe(refused.http, settings, Buffer.from("s"), "")).rejects.toThrow("402 no credit")
  for (const said of [new Response("<html>"), Response.json({})]) {
    await expect(transcribe(service(() => said).http, settings, Buffer.from("s"), "")).rejects.toThrow(TranscriptionError)
  }
})

test("the catalogue is asked once in a while, and prices a million tokens", async () => {
  const settings = configured("", KEY).openrouter
  const data = [
    { id: "a/b", name: "B", pricing: { prompt: "0.000003", completion: "0.000015" }, supported_parameters: ["tools"] },
    { id: "auto", pricing: { prompt: "-1" } },
    { name: "nameless" },
  ]
  const { http, asked } = service(() => Response.json({ data }))
  const catalogue = new Catalogue(http)
  expect(await catalogue.models(settings)).toEqual([
    { id: "a/b", name: "B", input: 3, output: 15, tools: true },
    { id: "auto", name: "auto", input: null, output: null, tools: false },
  ])
  await catalogue.models(settings)
  expect(asked).toHaveLength(1)
  const refused = new Catalogue(service(() => new Response("", { status: 403 })).http)
  await expect(refused.models(settings)).rejects.toThrow("OpenRouter refused the list of models: 403 Forbidden")
})

test("the model of a ticket is what ran, else what it names, else the runner's, else the CLI's", () => {
  const { root } = machine()
  vi.stubEnv("ANTHROPIC_MODEL", undefined)
  vi.stubEnv("CLAUDE_CONFIG_DIR", undefined)
  expect([claudeDefault(), ticketModel("")]).toEqual(["", { label: "", full: "", default: true, ran: false }])
  mkdirSync(join(root, ".claude"))
  writeFileSync(join(root, ".claude", "settings.json"), '{"model": " opus "}')
  expect(ticketModel("")).toMatchObject({ full: "opus", default: true })
  expect(ticketModel("", "", "haiku")).toMatchObject({ full: "haiku", default: true })
  expect(ticketModel("sonnet", "", "haiku")).toMatchObject({ full: "sonnet", default: false, ran: false })
  expect(ticketModel("", "claude-opus-4-5-20251101")).toEqual({
    label: "Opus 4.5",
    full: "claude-opus-4-5-20251101",
    default: true,
    ran: true,
  })
  vi.stubEnv("ANTHROPIC_MODEL", "sonnet")
  expect(claudeDefault()).toBe("sonnet")
  writeFileSync(join(root, ".claude", "settings.json"), "[]")
  vi.stubEnv("ANTHROPIC_MODEL", "")
  expect(claudeDefault()).toBe("")
})
