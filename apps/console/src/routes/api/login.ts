import { accountProof } from "@ponos/db"
import { createFileRoute } from "@tanstack/react-router"

import { answered, FIELDS, refused, text, tooMany, withCookie } from "../../server/answers.ts"
import { opens } from "../../server/way-in.ts"

/** An email and a password against the configured ones, then against the accounts. */
export const Route = createFileRoute("/api/login")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { console, asking } = call
        const { entry, accounts, attempts, sessions, token } = console
        const { email, password } = await call.body(FIELDS)
        if (!entry && !accounts.shared()) return refused(404, "this console is opened with its token")
        // Counted before it is checked, and refused unseen while the address waits.
        const knocker = asking.knocker()
        const wait = attempts.admit(knocker)
        if (wait) return tooMany(wait)
        const typed = [text(email), text(password)] as const
        const own = entry !== null && opens(entry, ...typed)
        const account = own ? null : accounts.signingIn(...typed)
        if (!own && !account) return refused(401, "wrong email or password")
        const session = account ? sessions.issue(accountProof(account, token), account.id) : sessions.issue(entry?.proof ?? "")
        attempts.forgive(knocker)
        // A password typed just now opens the vault too, as unlocking it would.
        sessions.prove(session)
        return withCookie(call.json({ ok: true }), asking.sessionCookie(session))
      },
    }),
  },
})
