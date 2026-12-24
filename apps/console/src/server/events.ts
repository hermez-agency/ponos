/**
 * One Server-Sent Events connection, for as long as the tab is open — `GET /api/events` of
 * `web/app.py`.
 */

import type { Call } from "./answers.ts"
import { encoded } from "./hub.ts"

/** A silence this long is broken by a comment, which keeps what is in between from reaping the connection. */
const BEAT = 15_000

/**
 * Where to resume from comes as the header a browser sends when it reconnects on its own, or
 * as `?after=` from a page that opened the stream again itself: a new `EventSource` cannot
 * set a header.
 */
function resumed(call: Call): number {
  const said = (call.asking.header("Last-Event-ID") || call.query("after")).trim()
  return /^[+-]?\d+$/.test(said) ? Number(said) : 0
}

export function eventStream(call: Call): Response {
  const { hub, watch, accounts, vault } = call.console
  const channel = hub.subscribe(resumed(call), Boolean(call.query("board")))
  watch.ensureRunning()
  const member = call.asking.account?.id ?? 0
  const utf8 = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start: (stream) => {
      stream.enqueue(utf8.encode("retry: 3000\n\n"))
    },
    pull: async (stream) => {
      const event = await channel.next(BEAT)
      if (event) return stream.enqueue(utf8.encode(vault.masking.mask(encoded(event))))
      // An account deleted while its tab is open: the page, asking again, finds itself signed out.
      if (!channel.closed && !(member && !accounts.find(member))) return stream.enqueue(utf8.encode(": still here\n\n"))
      hub.unsubscribe(channel)
      stream.close()
    },
    // The tab was closed, which is the normal way this ends.
    cancel: () => hub.unsubscribe(channel),
  })
  const headers = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" }
  return new Response(body, { headers })
}
