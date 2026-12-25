/**
 * The phones that ring when a ticket needs somebody — the `/api/push` routes of
 * `web/routes.py`. The console keeps the subscriptions; the daemon sends.
 */

import { pushKey, pushSubscribed, subscribePush, unsubscribePush } from "@ponos/db"
import { z } from "zod"

import { Refusal, textField } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

export const ENDPOINT = z.object({ endpoint: textField("") })
/** A browser's `PushSubscription.toJSON()`, and what it says it is. */
export const SUBSCRIBED = ENDPOINT.extend({
  keys: z.object({ p256dh: textField(""), auth: textField("") }).default({ p256dh: "", auth: "" }),
  label: textField(""),
})

/** The key is drawn here, the first time a browser asks for it. */
export function pushView({ board, state }: PonosConsole) {
  const devices = pushSubscribed(board).map(({ created, endpoint, label, who }) => ({ endpoint, label, who, created }))
  return { available: true, key: pushKey(state), devices }
}

export function subscribed(console: PonosConsole, { endpoint, keys, label }: z.output<typeof SUBSCRIBED>, who: string) {
  if (!subscribePush(console.board, { endpoint, ...keys }, { label, who })) throw new Refusal(400, "Not a push subscription")
  return pushView(console)
}

export function unsubscribed(console: PonosConsole, endpoint: string) {
  unsubscribePush(console.board, endpoint)
  return pushView(console)
}
