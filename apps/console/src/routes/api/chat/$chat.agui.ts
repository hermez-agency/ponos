import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { answered, FIELDS, textField } from "../../../server/answers.ts"
import { chatOf } from "../../../server/chat/asked.ts"
import { runStream } from "../../../server/chat/stream.ts"

/** Only the last message is read, but another client sends the whole thread at each turn. */
const LARGEST_RUN = 32 * 1024 * 1024
const RUN = z.object({
  threadId: textField(""),
  runId: textField(""),
  messages: z.array(z.unknown(), "Input should be a valid list").default([]),
  forwardedProps: FIELDS.nullish(),
})

/**
 * A conversation in AG-UI. The page asks for JSON, and reads the events where it reads the
 * rest, on `/api/events`; any other client asks for an event stream, and is answered its run.
 */
export const Route = createFileRoute("/api/chat/$chat/agui")({
  server: {
    handlers: answered({
      GET: (call) => call.json(chatOf(call).thread()),
      POST: async (call) => {
        const chat = chatOf(call)
        const asked = await call.body(RUN, LARGEST_RUN)
        const streamed = call.asking.header("Accept").includes("text/event-stream")
        return streamed ? runStream(call, chat, asked) : call.json(await chat.run(asked))
      },
    }),
  },
})
