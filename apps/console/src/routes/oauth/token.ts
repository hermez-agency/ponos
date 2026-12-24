import { OAuthError } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, refused } from "../../server/answers.ts"
import { basicOf, formOf } from "../../server/consent.ts"

export const Route = createFileRoute("/oauth/token")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const form = await formOf(call.request)
        if (form === null) return refused(413, "a token request is smaller than that")
        let basic: [string, string] | null
        try {
          basic = basicOf(call.asking.header("Authorization"))
        } catch {
          return call.json({ error: "invalid_client" }, 401)
        }
        try {
          return call.json(call.console.oauth.exchange(form, basic))
        } catch (error) {
          if (!(error instanceof OAuthError)) throw error
          return call.json(error.body(), error.status)
        }
      },
    }),
  },
})
