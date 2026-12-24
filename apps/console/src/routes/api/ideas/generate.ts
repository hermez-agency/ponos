import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, textField } from "../../../server/answers.ts"

const Asked = z.looseObject({ project: textField("") })

export const Route = createFileRoute("/api/ideas/generate")({
  server: {
    handlers: answered({
      POST: async (call) => call.json(await call.console.ideas.find((await call.body(Asked)).project)),
    }),
  },
})
