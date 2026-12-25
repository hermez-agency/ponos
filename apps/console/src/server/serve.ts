/**
 * The console, listening: `serve` of `web/server.py`. One Node HTTP server of our own,
 * because the guard comes before every route.
 */

import type { Server as HttpServer } from "node:http"

import type { Server } from "srvx"
import { serve as listen } from "srvx/node"

import { inContainer } from "@ponos/core/agent"
import { maskedPath } from "@ponos/db"
import { rememberToken } from "./way-in.ts"

import { type Let, refused } from "./answers.ts"
import { builtFiles } from "./built.ts"
import { type ConsoleOptions, PonosConsole } from "./console.ts"
import { Guard } from "./guard.ts"
import { Doors } from "./machine/doors.ts"
import { LOOPBACK } from "./way-in.ts"

export interface ServeOptions extends ConsoleOptions {
  /** The built files a browser loads. */
  assets: string
  /** What draws the pages and serves the routes. */
  draw: (request: Request, context: Let) => Response | Promise<Response>
  /**
   * What stands between the guard and `draw`, for the browser tests alone: the Python console
   * answers there for the routes not ported yet (`e2e/bridge.ts`). It goes with the last one.
   */
  behind?: (request: Request, draw: (request: Request) => Promise<Response>) => Promise<Response>
  /** `web.host` and `web.port` when they are not said. */
  host?: string
  port?: number
  say?: (line: string) => void
}

const REFUSED = (host: string) =>
  `refusing to listen on ${host}: behind this port sits a runner that starts
Claude Code sessions with bypassPermissions, and a generated token is not a
decision you took. Either keep the default 127.0.0.1 and reach it over ssh
  ssh -L 8787:127.0.0.1:8787 <this machine>
or say so on purpose: web.token, or web.email and web.password.`

export interface Serving {
  console: PonosConsole
  address: string
  close: () => Promise<void>
}

/**
 * What to print as the way in, never the token: this goes to `journalctl` and `docker logs`,
 * read by whoever reaches the machine, and the token opens everything for good.
 */
function opening({ entry, claimable }: PonosConsole, address: string): string {
  if (entry) return `${address}  —  sign in as ${entry.email}`
  if (claimable) return `${address}  —  not set up yet: the first browser to open it sets its password`
  return `${address}/?token=…  —  the token: ponos service run --print-token`
}

function failed(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code
}

/** Listen, or say why not: the exit code of a console that does not serve. */
export async function serve(options: ServeOptions): Promise<Serving | number> {
  const { assets, draw, behind, say = (line) => process.stdout.write(`${line}\n`) } = options
  const console = new PonosConsole(options)
  const { web } = console.config
  const { host = web.host, port = web.port } = options
  // In a container the console listens to a network by nature, and the installation code is
  // what guards one nobody has claimed.
  if (!LOOPBACK.includes(host) && console.claimable && !inContainer(console.machine)) {
    console.close()
    say(REFUSED(host))
    return 2
  }
  const files = builtFiles(assets)
  const guard = new Guard(console, (request, asking) => {
    const answer = async (one: Request) => draw(one, { console, asking })
    return files(request, () => (behind ? behind(request, answer) : answer(request)))
  })
  const doors = new Doors(console)
  const server = listen({
    hostname: host.replace(/^\[|\]$/g, ""),
    port,
    manual: true,
    silent: true,
    gracefulShutdown: false,
    fetch: async (request) => {
      try {
        return await guard.answer(request, request.ip ?? "")
      } catch (error) {
        // Before any route: the server would answer an empty 500, and nobody would know why.
        console.journal(`${request.method} ${maskedPath(new URL(request.url).pathname)} failed`, error instanceof Error ? error : new Error(String(error)))
        return refused(500, "the console could not answer — see its journal")
      }
    },
  })
  try {
    await listening(server)
  } catch (error) {
    const shown = `http://${host}:${port}`
    const taken = failed(error, "EADDRINUSE")
    say(
      taken
        ? `already listening on ${shown} — the console is running\n  open  ${opening(console, shown)}`
        : `cannot listen on ${host}:${port} — ${error instanceof Error ? error.message : String(error)}`,
    )
    console.close()
    return taken ? 0 : 1
  }
  const http = server.node?.server
  if (http) doors.watch(http as HttpServer)
  const bound = http?.address()
  if (typeof bound === "object" && bound) console.bound = { host: bound.address, port: bound.port }
  // Once it listens: a second one that found the port taken says nothing of the first's token.
  rememberToken(console.config, console.state)
  console.upgrade.watch()
  const shown = `http://${console.bound.host.includes(":") ? `[${console.bound.host}]` : console.bound.host}:${console.bound.port}`
  const code = `  code  ${console.code}  —  asked by the first connection from anywhere but this machine`
  const opened = [`Ponos console on ${shown}`, `  open  ${opening(console, shown)}`, ...(console.code ? [code] : [])]
  say([...opened, "  stop  Ctrl-C\n"].join("\n"))
  return {
    console,
    address: shown,
    close: async () => {
      // First: a WebSocket left open is a connection the server would wait for.
      await doors.close()
      await server.close(true)
      console.close()
    },
  }
}

async function listening(server: Server): Promise<void> {
  await server.serve()
  await server.ready()
}
