/** One run of a conversation, for an AG-UI client that is not the console's own page. */

import type { Call } from "../answers.ts"
import { newId } from "./agui.ts"
import type { Chat, RunAsked } from "./chat.ts"

/** A silence this long is broken by a comment, which keeps what is in between from reaping the connection. */
const BEAT = 15_000

/**
 * The run itself, from `RUN_STARTED` to its end, waiting behind the turn in flight first. It is
 * named here when the client did not: the stream follows its own run, not the next that starts.
 */
export async function runStream({ console }: Call, chat: Chat, asked: RunAsked): Promise<Response> {
  const runId = asked.runId || newId("run")
  const channel = chat.listen()
  try {
    await chat.run({ ...asked, runId })
  } catch (error) {
    chat.unlisten(channel)
    throw error
  }
  const utf8 = new TextEncoder()
  let ours = false
  const body = new ReadableStream<Uint8Array>({
    pull: async (stream) => {
      for (;;) {
        const event = await channel.next(BEAT)
        if (!event) return stream.enqueue(utf8.encode(": still here\n\n"))
        if (event.type === "RUN_STARTED") ours = event["runId"] === runId
        if (!ours) continue
        stream.enqueue(utf8.encode(`data: ${console.vault.masking.mask(JSON.stringify(event))}\n\n`))
        if (event.type !== "RUN_FINISHED" && event.type !== "RUN_ERROR") return
        chat.unlisten(channel)
        return stream.close()
      }
    },
    cancel: () => chat.unlisten(channel),
  })
  const headers = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }
  return new Response(body, { headers })
}
