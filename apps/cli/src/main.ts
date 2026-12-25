#!/usr/bin/env node
/** `ponos`, as it is launched. */

import { ponos } from "./command.ts"

process.on("SIGINT", () => process.exit(130))
// `ponos list | head`: the reader left, which is no failure of ours.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") throw error
  process.exit(0)
})

process.exitCode = await ponos(process.argv.slice(2))
