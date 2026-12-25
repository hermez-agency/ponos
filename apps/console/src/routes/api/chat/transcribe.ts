import { createFileRoute } from "@tanstack/react-router"

import { TranscriptionError, Unavailable } from "@ponos/core/agent"

import { answered, bytesOf, Refusal } from "../../../server/answers.ts"

/** Nothing to ask OpenRouter with, OpenRouter's own refusal, and a recording that holds nothing are three statuses. */
async function heard<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked
  } catch (error) {
    if (error instanceof Unavailable) throw new Refusal(503, error.message)
    if (error instanceof TranscriptionError) throw new Refusal(502, error.message)
    if (error instanceof RangeError) throw new Refusal(400, error.message)
    throw error
  }
}

/** What was said aloud, as text: the recording is the raw body, and nothing of it is kept. */
export const Route = createFileRoute("/api/chat/transcribe")({
  server: {
    handlers: answered({
      POST: async (call) => {
        const { chats, config } = call.console
        const audio = await bytesOf(call.request, config.web.attachment_max_mb * 1024 * 1024)
        if (!audio) throw new Refusal(413, "the recording is longer than a message can be")
        return call.json(await heard(chats.transcribe(audio, call.request.headers.get("Content-Type") ?? "", call.query("lang"))))
      },
    }),
  },
})
