import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/disk/clean")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await call.console.daemon.cleanDisk()),
    }),
  },
})
