import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"

/** Every ticket; the closed columns cut to their latest, unless `closed=all`. */
export const Route = createFileRoute("/api/board")({
  server: {
    handlers: answered({
      GET: (call) => call.json(call.console.drawing.served(call.query("closed") === "all")),
    }),
  },
})
