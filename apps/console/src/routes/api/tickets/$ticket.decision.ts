import { Invalid } from "@ponos/core"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, integer, Refusal, textField, TEXTS } from "../../../server/answers.ts"
import { decide, decisionView } from "../../../server/decisions.ts"

const Choice = z.looseObject({
  key: textField(""),
  number: integer().nullish(),
  text: textField(""),
  model: textField(""),
  titles: TEXTS.nullish(),
})

export const Route = createFileRoute("/api/tickets/$ticket/decision")({
  server: {
    handlers: answered({
      GET: async (call) => {
        try {
          return call.json(await decisionView(call.console, call.ticket()))
        } catch (error) {
          // It waits on nobody any more: the page had an older board.
          throw error instanceof Invalid ? new Refusal(409, error.message) : error
        }
      },
      POST: async (call) => {
        const id = call.ticket()
        const { key, number, text, model, titles } = await call.body(Choice)
        const { account } = call.asking
        // Alone, it could be nobody else: only a shared console says who.
        const who = account && call.console.accounts.shared() ? account.name : ""
        const decided = await decide(call.console, id, { key, number: number ?? 0, text, model, titles: titles ?? [], who })
        call.done(id, "decided", key)
        return call.json(decided)
      },
    }),
  },
})
