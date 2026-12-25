/** The conversation a route is about. */

import type { Call } from "../answers.ts"
import type { Chat } from "./chat.ts"

/** The name of a conversation, of a file dropped in it, of a message that waits: twelve hex digits. */
export const CHAT = /[0-9a-f]{12}/

/** Blank, when nothing was said in it yet. */
export function chatOf(call: Call): Chat {
  return call.console.chats.get(call.param("chat", CHAT))
}

/** One that has to exist: there is nothing to name in the others. */
export function knownChat(call: Call): Chat {
  return call.console.chats.known(call.param("chat", CHAT))
}
