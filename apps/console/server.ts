/**
 * The console's process: one Node HTTP server in front of what TanStack Start built.
 *
 * Ours rather than a deployment preset's: the guard comes before every route, and the
 * desktop and the terminal are WebSockets that Start does not serve (PON-878).
 *
 * `--host` and `--port` stand over the configuration's, as `ponos service run` is given them;
 * `PORT` too, for whoever starts this one by its environment.
 */
import { parseArgs } from "node:util"

import type { serve as Serve } from "./src/server.ts"

const built = new URL("./dist/", import.meta.url)
const { serve } = (await import(new URL("server/server.js", built).href)) as { serve: typeof Serve }

const { values } = parseArgs({ options: { host: { type: "string" }, port: { type: "string" } } })
const port = values.port ?? process.env["PORT"]
const serving = await serve({
  assets: new URL("client", built).pathname,
  ...(values.host && { host: values.host }),
  ...(port !== undefined && { port: Number(port) }),
})
if (typeof serving === "number") process.exitCode = serving
else {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void serving.close().then(() => process.exit(0))
    })
  }
}
