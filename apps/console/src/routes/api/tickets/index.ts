import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, flag, textField, TICKETS } from "../../../server/answers.ts"

const NewTicket = z.looseObject({
  title: textField(""),
  body: textField(""),
  project: textField(""),
  ready: flag(true),
  priority: z.unknown().optional(),
  type: textField(""),
  model: textField(""),
  effort: textField(""),
  subtype: textField(""),
  on: textField(""),
  goal: textField(""),
  plan: flag(false),
  attempts: z.unknown().optional(),
  validation: textField(""),
  scheduled: textField(""),
  after: TICKETS,
})

export const Route = createFileRoute("/api/tickets/")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { type: kind, ...given } = await call.body(NewTicket)
        const made = call.console.tickets.create({ ...given, kind, byHand: true })
        call.done(made.id, "created", given.ready ? "ready" : "draft")
        return call.json(made)
      },
    }),
  },
})
