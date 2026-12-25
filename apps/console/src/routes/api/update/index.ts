import { createFileRoute } from "@tanstack/react-router"

import { answered, type Call, Refusal } from "../../../server/answers.ts"

/**
 * Only this machine, and the console's own page: of every write, this is the one that
 * replaces the code answering it. The body says nothing, and is not read.
 */
export function upgradeOf({ asking, console }: Call) {
  if (asking.outside()) throw new Refusal(403, "an update is started from the machine the runner is on")
  if (!asking.sameOrigin()) throw new Refusal(403, "this request did not come from the console")
  return console.upgrade
}

export const Route = createFileRoute("/api/update/")({
  server: {
    handlers: answered({
      POST: (call) => call.json(upgradeOf(call).start()),
    }),
  },
})
