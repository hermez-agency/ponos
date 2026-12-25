import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { importSkill } from "../../../server/skills.ts"

export const Route = createFileRoute("/api/skills/import")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(importSkill(call.console, await call.body(FIELDS))),
    }),
  },
})
