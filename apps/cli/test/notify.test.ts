/** `ponos notify`: against the installed one where nothing would be sent, on a double of the network elsewhere. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Http } from "@ponos/daemon/http.js"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { home } from "../../console/test/support.ts"
import { parse, type Values } from "../src/arguments.ts"
import { HANDLED, verbOf } from "../src/command.ts"
import { type Command, PONOS } from "../src/commands.ts"
import { notify } from "../src/commands/diagnosis.ts"
import { Here } from "../src/here.ts"
import { CONFIGURATION, Lines } from "./lines.ts"

const leaves = ({ verbs }: Command, path: string[] = []): string[] =>
  verbs ? verbs.commands.flatMap((one) => leaves(one, [...path, one.name])) : [verbOf(path)]

test("every line the command takes leads somewhere", () => {
  expect(leaves(PONOS).filter((verb) => !HANDLED.includes(verb))).toEqual([])
})

test("without a channel, or a token to pair, it says the same as the installed one", { timeout: 60_000 }, async () => {
  const lines = Lines.on(home(CONFIGURATION))
  await Promise.all([[], ["bonjour"], ["--digest"], ["--pair"]].map((given) => lines.same(["notify", ...given], { code: 1 })))
})

let printed = ""
beforeEach(() => {
  printed = ""
  vi.spyOn(process.stdout, "write").mockImplementation((text) => {
    printed += String(text)
    return true
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

/** That line typed on a machine with a bot, whose Telegram is this table: nothing leaves. */
async function typed(line: string[], answers: Record<string, unknown>, chat = "42") {
  const at = home(`[runner]\nlanguage = "en"\n[notify.telegram]\nchat = "${chat}"\n`)
  for (const [name, value] of Object.entries({ ...at.environment, PONOS_TELEGRAM_TOKEN: "1:a" })) vi.stubEnv(name, value)
  const here = new Here()
  const sent: string[] = []
  const http = new Http({
    fetch: async (request) => {
      const method = request.url.split("/").at(-1) ?? ""
      const { text } = JSON.parse(await request.text())
      if (text) sent.push(text)
      const result = answers[method]
      return Response.json(result === undefined ? { ok: false, description: `no ${method}` } : { ok: true, result })
    },
  })
  Object.assign(here, { http })
  const read = parse(PONOS, ["notify", ...line], 80)
  if ("code" in read) throw new Error(read.text)
  const values: Values = read.values
  const code = await notify(here, values)
  here.close()
  return { code, sent, file: readFileSync(join(at.config, "config.toml"), "utf8") }
}

const BOT = { getMe: { username: "ponos_bot" }, getChat: { first_name: "Sal" } }
const wrote = (id: number, name: string) => ({ message: { chat: { id, first_name: name } } })

test("a channel is checked, then spoken on; one that refuses is an exit code", async () => {
  expect(await typed(["hello"], { ...BOT, sendMessage: { message_id: 1 } })).toMatchObject({ code: 0, sent: ["hello"] })
  expect(printed).toContain("✓ telegram — @ponos_bot → Sal\n\nreplies come back on the next run (ponos run)")
  expect(await typed([], BOT)).toMatchObject({ code: 1, sent: [expect.stringMatching(/^Ponos speaking\./)] })
  expect(printed).toContain("✗ telegram — connected as @ponos_bot → Sal, but the message was refused")
  expect(await typed([], {})).toMatchObject({ code: 1, sent: [] })
  expect(printed).toContain("✗ telegram — no getMe")
})

test("the one chat that wrote to the bot is written in the configuration; several are for a person to pick", async () => {
  const paired = await typed(["--pair"], { getUpdates: [wrote(77, "Sal"), wrote(77, "Sal")] }, "")
  expect([paired.code, paired.file]).toEqual([0, expect.stringContaining('chat = "77"')])
  expect(printed).toContain("paired with “Sal” (77)")
  const several = await typed(["--pair"], { getUpdates: [wrote(77, "Sal"), wrote(8, "Other")] }, "")
  expect([several.code, several.file]).toEqual([1, expect.not.stringContaining("77")])
  expect(await typed(["--pair"], { getUpdates: [] }, "")).toMatchObject({ code: 1 })
  expect(printed).toContain("nobody has written to this bot")
})
