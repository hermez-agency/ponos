import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text } from "../../../../server/answers.ts"
import { libraryView } from "../../../../server/views.ts"

/** A list as the page sends it, or as somebody types it, between commas. */
function listed(given: unknown): string[] {
  return Array.isArray(given) ? given.map(text) : text(given).split(",")
}

export const Route = createFileRoute("/api/library/$identifier/")({
  server: {
    handlers: answered({
      PUT: async (call) => {
        const id = call.id("identifier")
        const { name, description, tags, projects } = await call.body(FIELDS)
        call.console.library.edit(id, {
          ...(typeof name === "string" && { name }),
          ...(typeof description === "string" && { description }),
          ...(tags !== undefined && tags !== null && { tags: listed(tags) }),
          ...(projects !== undefined && projects !== null && { projects: listed(projects) }),
        })
        call.console.hub.publish("library", { id })
        return call.json(libraryView(call.console))
      },
      DELETE: (call) => {
        const id = call.id("identifier")
        call.console.library.delete(id)
        call.console.hub.publish("library", { id })
        return call.json(libraryView(call.console))
      },
    }),
  },
})
