import { createFileRoute } from "@tanstack/react-router"

import { answered, refused } from "../../server/answers.ts"
import { authorisation, consent, formOf } from "../../server/consent.ts"

export const Route = createFileRoute("/oauth/authorize")({
  server: {
    handlers: answered({
      GET: (call) => {
        // The first of each, and none left blank, as the client sent them.
        const given = [...call.asking.url.searchParams].filter(([, value]) => value)
        return authorisation(call, Object.fromEntries(given.toReversed()))
      },
      POST: async (call) => {
        const form = await formOf(call.request)
        return form ? consent(call, form) : refused(413, "a consent is smaller than that")
      },
    }),
  },
})
