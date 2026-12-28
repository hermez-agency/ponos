/**
 * The built console on a staged board, and the daemon's answers beside it: a conversation, a
 * batch of ideas, a score. Its scheduler is not there, so no ticket of the board ever starts.
 *
 *     node demo/serve.ts 8791    # in the environment `stage` (e2e/workbench.ts) has set
 */

import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { dirname, join } from "node:path"

import { stateDir } from "@ponos/db"

import type * as Asks from "../../daemon/src/asks.ts"
import type * as Control from "../../daemon/src/control.ts"
import type * as Ending from "../../daemon/src/ending.ts"
import type * as Running from "../../daemon/src/runner.ts"
import type { serve as Serve } from "../src/server.ts"

const built = <T>(path: string) => import(new URL(`../../${path}`, import.meta.url).href) as Promise<T>

/** Listen on that port; what comes back stops it. */
export async function open(port: number): Promise<() => Promise<void>> {
  // A socket's address holds a hundred characters, and a temporary directory may be deeper.
  const short = mkdtempSync("/tmp/ponos-")
  symlinkSync(dirname(stateDir()), join(short, "s"))
  process.env["XDG_STATE_HOME"] = join(short, "s")
  // What the stand-in `claude` reaches the console by, when a conversation has it write.
  process.env["PONOS_E2E_URL"] = `http://127.0.0.1:${port}`

  const { serve } = await built<{ serve: typeof Serve }>("console/dist/server/server.js")
  const serving = await serve({ assets: new URL("../dist/client", import.meta.url).pathname, port })
  if (typeof serving === "number") {
    rmSync(short, { recursive: true, force: true })
    throw new Error(`the console did not start on port ${port}`)
  }

  const { consoleAsks, consoleStreams } = await built<typeof Asks>("daemon/dist/asks.js")
  const { listen } = await built<typeof Control>("daemon/dist/control.js")
  const { endSession } = await built<typeof Ending>("daemon/dist/ending.js")
  const { Runner } = await built<typeof Running>("daemon/dist/runner.js")
  const { board, configFile, machine, state, vault } = serving.console
  let runner: Running.Runner | undefined
  /** Made when it is first asked for, and with the configuration of the moment. */
  const asked = (): Running.Runner => {
    if (runner) runner.reconfigure()
    else runner = new Runner({ board, state, vault, file: configFile, machine })
    return runner
  }
  const orders = await listen(join(state, "daemon.sock"), {
    wake: () => {},
    reload: () => {},
    stop: endSession,
    asks: consoleAsks(asked, () => {}),
    streams: consoleStreams(asked),
  })
  return async () => {
    void orders.close()
    await serving.close()
    rmSync(short, { recursive: true, force: true })
  }
}

/** Until Ctrl-C or a SIGTERM; then `after`, and the process ends. */
export async function serveUntilStopped(port: number, after: () => void = () => {}): Promise<void> {
  const close = await open(port)
  let stopping = false
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    // Heard more than once: a second signal must not cut the first one's cleaning short.
    process.on(signal, () => {
      if (stopping) return
      stopping = true
      void close().finally(() => {
        after()
        process.exit(0)
      })
    })
  }
}

if (import.meta.main) await serveUntilStopped(Number(process.argv[2] ?? "8791"))
