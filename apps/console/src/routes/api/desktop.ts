import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../server/answers.ts"
import { daemonLabel, iconState } from "../../server/machine/state.ts"

/** What the desktop app's icon says, from the board the console holds. */
export const Route = createFileRoute("/api/desktop")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(iconState(call.console.drawing.served(false).tickets, await daemonLabel(call.console))),
    }),
  },
})
