import { AccountRefused, accountProof } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, text, tooMany, withCookie } from "../../server/answers.ts"

/** An invitation taken: its account made, and this browser signed into it. A code is guessed as a password is. */
export const Route = createFileRoute("/api/invite")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { console, asking } = call
        const { accounts, attempts, sessions, token, entry } = console
        const { code, email, name, password } = await call.body(FIELDS)
        const knocker = asking.knocker()
        const wait = attempts.admit(knocker)
        if (wait) return tooMany(wait)
        const given = { email: text(email), name: text(name), password: text(password), reserved: entry?.email ?? "" }
        try {
          const account = accounts.accept(text(code), given)
          attempts.forgive(knocker)
          const session = sessions.issue(accountProof(account, token), account.id)
          return withCookie(call.json({ ok: true }), asking.sessionCookie(session))
        } catch (error) {
          // What the form got wrong is no guess at a code.
          if (error instanceof AccountRefused) attempts.forgive(knocker)
          throw error
        }
      },
    }),
  },
})
