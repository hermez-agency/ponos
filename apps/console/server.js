/**
 * The console's process: one Node HTTP server in front of what TanStack Start built.
 *
 * Ours rather than a deployment preset's: the guard comes before every route, and the
 * desktop and the terminal are WebSockets that Start does not serve (PON-878).
 *
 * `--host` and `--port` stand over the configuration's, as `ponos service run` is given them;
 * `PORT` too, for whoever starts this one by its environment.
 *
 * JavaScript, the one file here that is: Node does not read TypeScript under a
 * `node_modules`, which is where an installed version has it.
 */
import { parseArgs } from "node:util"

const built = new URL("./dist/", import.meta.url)
const { serve } = await import(new URL("server/server.js", built).href)

const { values } = parseArgs({ options: { host: { type: "string" }, port: { type: "string" } } })
const port = values.port ?? process.env["PORT"]
const serving = await serve({
  assets: new URL("client", built).pathname,
  ...(values.host && { host: values.host }),
  ...(port !== undefined && { port: Number(port) }),
})
if (typeof serving === "number") process.exitCode = serving
else {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      void serving.close().then(() => process.exit(0))
    })
  }
}
