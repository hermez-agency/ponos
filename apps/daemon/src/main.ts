/**
 * `ponos daemon`, on Node — the place where it will run, and no scheduler yet (PON-876).
 *
 * It takes its orders and stops when asked; it reads no board and starts nothing.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"

import { stateDir } from "@ponos/db"

import { listen } from "./control.ts"

const state = stateDir()
mkdirSync(state, { recursive: true, mode: 0o700 })
const server = await listen(join(state, "daemon.sock"), {
  wake: () => console.log("asked to look at the board"),
  reload: () => console.log("asked to restart"),
})
console.log(`ponos daemon (TypeScript, no scheduler yet) — pid ${process.pid}`)
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => server.close())
