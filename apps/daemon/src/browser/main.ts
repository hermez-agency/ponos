/**
 * `ponos-browser`: the MCP server a session drives Ponos's browser with, started by Claude
 * Code itself, one per session — and with `--person URL`, the same browser for somebody who
 * drives it from the console: the way a second factor is got past.
 */

import { createInterface } from "node:readline"

import { configDir, installation } from "@ponos/core/agent"
import { installedKeyring, stateDir, Vault } from "@ponos/db"

import { isTable } from "../guards/decision.ts"
import { seconds } from "../shell.ts"
import { Engine, toldBy } from "./engine.ts"
import { handle } from "./protocol.ts"

/** How long a browser opened for a person waits for them before it closes, in seconds. */
const PERSON_IDLE = 15 * 60

function engineOf(person: boolean): Engine {
  const machine = installation()
  const { environment } = machine
  const state = stateDir()
  const vault = new Vault({ state, config: configDir(machine), environment, keyring: installedKeyring(environment) })
  return new Engine({ told: toldBy(process.env, person), state, vault })
}

/**
 * Answer on stdin and stdout until the session closes it, and play the console's actions
 * between. One thing at a time, in the order it came: two tools would share one page.
 */
async function serve(engine: Engine): Promise<void> {
  let last: Promise<unknown> = Promise.resolve()
  let busy = 0
  const next = (work: () => Promise<unknown>) => {
    busy += 1
    last = last
      .then(work)
      .catch((error: unknown) => console.error(String(error)))
      .finally(() => {
        busy -= 1
      })
  }
  const pulse = setInterval(() => {
    if (busy > 0 || !engine.isStarted) return
    next(async () => {
      await engine.consoleActions()
      await engine.publish()
    })
  }, 1000)
  for await (const line of createInterface({ input: process.stdin })) {
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      continue
    }
    if (!isTable(message)) continue
    const asked = message
    next(async () => {
      const reply = await handle(engine, asked)
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`)
    })
  }
  clearInterval(pulse)
  await last
}

/** Until they close it, or leave it. */
async function assist(engine: Engine, url: string): Promise<void> {
  await (await engine.page()).goto(url.includes("://") ? url : `https://${url}`, { waitUntil: "domcontentloaded" })
  await engine.publish({ force: true })
  let heard = performance.now()
  while (performance.now() - heard < PERSON_IDLE * 1000) {
    await seconds(0.5)
    const { closing, played } = await engine.consoleActions()
    if (closing) return
    if (played > 0) heard = performance.now()
    await engine.publish()
  }
}

const [flag, url] = process.argv.slice(2)
const engine = engineOf(flag === "--person")
try {
  await (flag === "--person" && url ? assist(engine, url) : serve(engine))
} finally {
  await engine.close()
}
process.exit(0)
