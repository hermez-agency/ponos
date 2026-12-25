import { inContainer } from "@ponos/core/agent"
import { createFileRoute } from "@tanstack/react-router"

import { version } from "../../../../package.json"
import { answered, FIELDS, refused, text, tooMany, withCookie } from "../../../server/answers.ts"
import { firstConnection } from "../../../server/setup.ts"
import { sameCode, signInOf } from "../../../server/way-in.ts"

/** The first connection: what its page needs to draw, and the write that gives the console a way in. */
export const Route = createFileRoute("/api/setup/")({
  server: {
    handlers: answered({
      GET: (call) => {
        const { console, asking } = call
        return call.json({
          claimed: !console.claimable,
          signed_in: asking.signedIn,
          code: console.claimable && asking.outside(),
          code_drawn: console.code !== "",
          container: inContainer(console.machine),
          version,
        })
      },
      POST: async (call) => {
        const { console, asking } = call
        const given = await call.body(FIELDS)
        if (!console.claimable) return refused(404, "this console has already been set up")
        if (asking.outside()) {
          const only = "the first connection is only offered on this machine, or with the installation code the console prints when it starts"
          if (!console.code) return refused(403, only)
          const knocker = asking.knocker()
          const wait = console.attempts.admit(knocker)
          if (wait) return tooMany(wait)
          if (!sameCode(text(given["code"]), console.code)) return refused(403, "wrong installation code")
          console.attempts.forgive(knocker)
        }
        const field = (name: string) => text(given[name]).trim()
        const done = await firstConnection(console, {
          email: field("email"),
          password: text(given["password"]),
          confirm: text(given["confirm"] ?? given["password"]),
          language: field("language"),
          rules: text(given["rules"]),
          telegramToken: field("telegram_token"),
          telegramChat: field("telegram_chat"),
        })
        const entry = signInOf(console.config, console.token)
        if (!entry) return refused(500, "the credentials were not written")
        console.entry = entry
        console.code = "" // used once, and the door is shut anyway
        return withCookie(call.json(done), asking.sessionCookie(console.sessions.issue(entry.proof)))
      },
    }),
  },
})
