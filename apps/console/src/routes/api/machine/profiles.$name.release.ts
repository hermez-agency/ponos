import { createFileRoute } from "@tanstack/react-router"

import { answered, NotThere } from "../../../server/answers.ts"

/** A profile a person holds, given back and its window closed. A session's is not refused, but kept. */
export const Route = createFileRoute("/api/machine/profiles/$name/release")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const name = call.param("name")
        if (!Object.hasOwn(call.console.config.browsers.profiles, name)) throw new NotThere("no such profile")
        await call.console.windows.giveBack(name)
        return call.json({ ok: true })
      },
    }),
  },
})
