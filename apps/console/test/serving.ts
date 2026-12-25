/** The built console in the case's own process, on a board of its own, with a daemon that is a double. */

import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { PROPERTIES, STATUS } from "@ponos/core"
import { installation } from "@ponos/core/agent"
import { Ledger, openDatabase } from "@ponos/db"
import { onTestFinished } from "vitest"

import { folder, home } from "../../../packages/db/test/support.ts"
import type { serve as Serve } from "../src/server.ts"
import type { Daemon, StopAction } from "../src/server/daemon.ts"
import type { ServeOptions } from "../src/server/serve.ts"
import { ask } from "./support.ts"

/** The board of that state, closed with the case. */
export function opened(state = folder()) {
  const on = openDatabase(join(state, "ponos.db"))
  onTestFinished(() => on.close())
  return on
}

export const built = new URL("../dist/", import.meta.url)
export const { serve } = (await import(/* @vite-ignore */ new URL("server/server.js", built).href)) as { serve: typeof Serve }
export const KEY = { Authorization: "Bearer tok" }

/** What no test expects to be asked. */
const unasked = (name: string) => () => Promise.reject(new Error(`${name} was asked of the daemon`))

/** The built console on a board with one ticket in progress, and what it asked of the daemon. */
export async function serving({ alone = false, said = {}, ...options }: Partial<ServeOptions> & { alone?: boolean; said?: Partial<Daemon> } = {}) {
  const at = home()
  writeFileSync(join(at.config, "config.toml"), "")
  const ledger = new Ledger(opened(at.state), { mask: (text) => text })
  const page = ledger.create("tickets", "Un", { [PROPERTIES.status]: STATUS.running })
  const asked: (StopAction | "wake")[] = []
  const answers: Partial<Daemon> = {
    wake: () => asked.push("wake"),
    stop: async (_ticket, action) => {
      asked.push(action)
      // What the daemon does: the session ended, the ticket put where it was asked.
      ledger.update(page, { [PROPERTIES.status]: action === "pause" ? STATUS.paused : STATUS.cancelled })
    },
    scoreIdeas: async () => "",
    pullRequest: async () => ({ checks: [], files: [] }),
    launch: async () => ({ status: "started", message: "" }),
    fork: async () => {},
    message: async () => false,
    branch: async () => "",
    locate: async () => "",
    origin: async () => "",
    dropWorktrees: async () => ({ removed: [], kept: [] }),
    browser: async () => ({ missing: "", install: [] }),
    usage: async () => ({ windows: [], readAt: 0, lastRead: 0 }),
    reload: async () => {},
    health: async () => ({ checks: [], problems: 0, checked_at: "" }),
    fixHealth: async () => "",
    conversationReady: async () => "",
    titleFor: async () => "",
    ...said,
  }
  const double = new Proxy(answers, { get: (found, name) => Reflect.get(found, name) ?? unasked(String(name)) }) as Daemon
  const machine = installation({ ...at.environment, PONOS_WEB_TOKEN: "tok" })
  const open = await serve({ assets: new URL("client", built).pathname, machine, port: 0, say: () => {}, ...(!alone && { daemon: double }), ...options })
  if (typeof open === "number") throw new Error("the console did not open")
  onTestFinished(open.close)
  const post = (path: string, body: unknown = {}) => ask(open.address, "POST", path, { headers: KEY, body })
  return { at, asked, page, post, address: open.address, console: open.console, says: () => ledger.page(page).properties[PROPERTIES.status] }
}
