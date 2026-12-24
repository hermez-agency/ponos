import { OAuthError } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, bodyOf, refused, tooMany } from "../../server/answers.ts"

/** Open to anybody, and a row each time: counted before it is read. */
export const Route = createFileRoute("/oauth/register")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const wait = call.console.registrations.take(call.asking.knocker())
        if (wait) return tooMany(wait)
        const body = await bodyOf(call.request)
        if (body === null) return refused(413, "a registration is smaller than that")
        try {
          return call.json(call.console.oauth.register(JSON.parse(body || "{}")), 201)
        } catch (error) {
          if (error instanceof OAuthError) return call.json(error.body(), error.status)
          if (!(error instanceof SyntaxError)) throw error
          return call.json({ error: "invalid_client_metadata", error_description: "not JSON" }, 400)
        }
      },
    }),
  },
})
