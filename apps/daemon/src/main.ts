/**
 * `ponos daemon`, on Node.
 *
 * It refuses the state of the installed Ponos (`stateDir`): until the switch (PON-882), it
 * serves a board of its own.
 */

import { daemon, hear } from "./daemon.ts"
import { log } from "./log.ts"
import { Signals } from "./scheduler.ts"

const signals = new Signals()
hear(signals)
const ending = await daemon({ signals })
if (ending === "reload") {
  const command = [process.execPath, ...process.execArgv, ...process.argv.slice(1)]
  log.info(`↻ restarting: ${command.join(" ")}`)
  // Always there on the systems this runs on: Windows alone has none.
  process.execve?.(process.execPath, command, process.env)
}
// The sessions in flight are followed by promises nobody will settle: they are left to be taken back.
process.exit(0)
