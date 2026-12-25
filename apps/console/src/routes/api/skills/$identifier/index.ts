import { Skills } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS } from "../../../../server/answers.ts"
import { changeSkill, deleteSkill } from "../../../../server/skills.ts"

export const Route = createFileRoute("/api/skills/$identifier/")({
  server: {
    handlers: answered({
      GET: (call) => call.json(new Skills(call.console.board).get(call.id("identifier"))),
      PUT: async (call) => {
        const id = call.id("identifier")
        return call.json(changeSkill(call.console, id, await call.body(FIELDS)))
      },
      DELETE: (call) => call.json(deleteSkill(call.console, call.id("identifier"))),
    }),
  },
})
