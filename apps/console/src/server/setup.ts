/**
 * The first connection: an email and a password, and with them what can be typed at the same
 * moment — `apply` of `web/setup.py`. Refuses only before anything is written; everything
 * past the credentials is reported.
 */

import { existsSync } from "node:fs"
import { join } from "node:path"

import { LANGUAGES, length, lines, trim } from "@ponos/core"
import { inContainer } from "@ponos/core/agent"
import { AccountRefused, type ConfigChange, SHORTEST_PASSWORD, StoreError } from "@ponos/db"

import type { PonosConsole } from "./console.ts"

export interface FirstConnection {
  email: string
  password: string
  confirm: string
  language: string
  rules: string
  telegramToken: string
  telegramChat: string
}

function check({ email, password, confirm }: FirstConnection): void {
  if (!email.includes("@")) throw new AccountRefused("an email address is what the console will ask you for")
  if (length(password) < SHORTEST_PASSWORD) {
    const why = "behind this port sits a runner that runs code on this machine"
    throw new AccountRefused(`a password of ${SHORTEST_PASSWORD} characters at the least — ${why}`)
  }
  if (password !== confirm) throw new AccountRefused("the two passwords are not the same")
}

/** What was done, step by step, and the `problem` of what was not. */
export function firstConnection(console: PonosConsole, given: FirstConnection) {
  check(given)
  const { email, password, language, telegramToken, telegramChat } = given
  const spoken = LANGUAGES.some((known) => known === language)
  const changes: ConfigChange[] = [
    { table: "web", key: "email", value: email },
    { table: "web", key: "password", value: password },
    ...(spoken ? ["language", "app_language"].map((key) => ({ table: "runner", key, value: language })) : []),
    ...(telegramToken ? [{ table: "notify.telegram", key: "token", value: telegramToken }] : []),
    ...(telegramChat ? [{ table: "notify.telegram", key: "chat", value: telegramChat }] : []),
  ]
  console.configFile.edit(changes)
  const steps = [["created", `this console opens as ${email} from now on`]]
  // The chat's id is read back from the bot, and the channels are not here yet.
  let problem = telegramToken && !telegramChat ? "the Telegram chat id is not filled in: put it in the settings" : ""
  if (trim(given.rules)) {
    try {
      console.pages.setContext(given.rules)
      steps.push(["created", "the rules — read into every ticket, before the ticket"])
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      problem = `the rules: ${lines(error.message)[0] ?? ""}`
    }
  }
  return { steps, problem, email }
}

/**
 * A fresh container whose steps nobody has gone through yet, which a file of its state says
 * — `pending` of `web/setup.py`. A container only: a machine that installed itself was never
 * sent to the steps.
 */
export function stepsPending({ machine, state }: PonosConsole): boolean {
  return inContainer(machine) && !existsSync(join(state, "first-connection"))
}
