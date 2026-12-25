import { createFileRoute } from "@tanstack/react-router"

import { answered, Refusal } from "../../../../server/answers.ts"
import { detachFromSkill } from "../../../../server/skills.ts"

export const Route = createFileRoute("/api/skills/$identifier/file")({
  server: {
    handlers: answered({
      DELETE: (call) => {
        const id = call.id("identifier")
        if (!call.asking.url.searchParams.has("path")) throw new Refusal(400, "path: Field required")
        return call.json(detachFromSkill(call.console, id, call.query("path")))
      },
    }),
  },
})
