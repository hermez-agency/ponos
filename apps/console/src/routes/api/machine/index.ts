import { createFileRoute } from "@tanstack/react-router"

import { answered } from "../../../server/answers.ts"
import { machineState } from "../../../server/machine/state.ts"

/** What the Machine page is drawn from. */
export const Route = createFileRoute("/api/machine/")({
  server: { handlers: answered({ GET: async (call) => call.json(await machineState(call.console, call.asking)) }) },
})
