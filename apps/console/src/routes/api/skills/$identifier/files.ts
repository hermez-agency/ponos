import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../../server/answers.ts"
import { attachToSkill } from "../../../../server/skills.ts"

export const Route = createFileRoute("/api/skills/$identifier/files")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const id = call.id("identifier")
        return call.json(attachToSkill(call.console, id, await call.body(FIELDS)))
      },
    }),
  },
})
