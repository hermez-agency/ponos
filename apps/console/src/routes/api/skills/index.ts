import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../server/answers.ts"
import { addSkill, skillsView } from "../../../server/skills.ts"

export const Route = createFileRoute("/api/skills/")({
  server: {
    handlers: answered({
      GET: async (call) => call.json(await skillsView(call.console)),
      POST: async (call) => call.json(addSkill(call.console, await call.body(FIELDS))),
    }),
  },
})
