/**
 * The console's process: one Node HTTP server in front of what TanStack Start built.
 *
 * Ours rather than a deployment preset's: the guard comes before every route, and the
 * desktop and the terminal are WebSockets that Start does not serve (PON-878).
 *
 * `PORT` stands over the configuration's port, which is the installed console's.
 */
import type { serve as Serve } from "./src/server.ts"

const built = new URL("./dist/", import.meta.url)
const { serve } = (await import(new URL("server/server.js", built).href)) as { serve: typeof Serve }

const port = process.env["PORT"]
const serving = await serve({
  assets: new URL("client", built).pathname,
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
