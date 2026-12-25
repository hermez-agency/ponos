/**
 * The daemon's half of the contract — see `machine-side.test.ts`: what the console asks of it,
 * answered by its own code on the socket of that state, with no scheduler: no ticket is started.
 *
 * The built code, as the console it stands beside. Its first line says that it listens.
 */

import { join } from "node:path"

import { configDir, installation } from "@ponos/core/agent"
import { ConfigFile, installedKeyring, openDatabase, stateDir, Vault } from "@ponos/db"

import type * as Asks from "../../daemon/src/asks.ts"
import type * as Control from "../../daemon/src/control.ts"
import type * as Running from "../../daemon/src/runner.ts"

const daemon = <T>(name: string) => import(new URL(`../../daemon/dist/${name}.js`, import.meta.url).href) as Promise<T>
const { consoleAsks } = await daemon<typeof Asks>("asks")
const { listen } = await daemon<typeof Control>("control")
const { Runner } = await daemon<typeof Running>("runner")

const machine = installation()
const state = stateDir()
const { environment } = machine
const vault = new Vault({ state, config: configDir(machine), environment, keyring: installedKeyring(environment) })
const board = openDatabase(join(state, "ponos.db"))
const runner = new Runner({ board, state, vault, file: new ConfigFile(vault, machine), machine })
const nothing = () => {}
await listen(join(state, "daemon.sock"), {
  wake: nothing,
  reload: nothing,
  stop: () => Promise.reject(new Error("no session runs here")),
  asks: consoleAsks(() => runner, nothing),
})
console.log("listening on http://daemon.sock")
