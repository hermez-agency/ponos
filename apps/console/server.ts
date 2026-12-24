/**
 * The console's process: one Node HTTP server in front of what TanStack Start built.
 *
 * Ours rather than a deployment preset's: the guard has to come before every
 * route (PON-871), and the desktop and the terminal are WebSockets that Start
 * does not serve (PON-878).
 */
import { serve } from "srvx/node"
import { staticMiddleware } from "srvx/static"

const built = new URL("./dist/", import.meta.url)
const { default: start } = (await import(new URL("server/server.js", built).href)) as {
  default: { fetch: (request: Request) => Response | Promise<Response> }
}

const server = serve({
  hostname: "127.0.0.1",
  port: Number(process.env["PORT"] ?? 8797),
  middleware: [staticMiddleware({ dir: new URL("client", built).pathname })],
  fetch: (request) => start.fetch(request),
})
await server.ready()
console.log(server.url)
