import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

export const Route = createFileRoute("/api/github/disconnect")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { slug } = await call.body(z.object({ slug: textField("") }))
        return call.json(await call.console.daemon.disconnectGithub(slug))
      },
    }),
  },
})
