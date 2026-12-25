/**
 * Something said to a ticket, as a comment on it — `Discussion.tell` of `web/discussion.py`.
 *
 * It goes into the thread the runner last spoke in, so that it sits under the question; it opens
 * on where it came from, without which the next run would read its own voice; and a session going
 * on the ticket is spoken to rather than written under.
 */

import type { PonosConsole } from "@ponos/console/alone/console.js"
import { threadOf } from "@ponos/console/alone/decisions.js"
import { flat, Invalid, masked, relayedFrom, spelledReply, trim, Voice, waitingOn } from "@ponos/core"
import { routeMessage } from "@ponos/daemon/steering.js"

export function tell({ board, config, tickets, vault }: PonosConsole, id: string, given: string): void {
  const text = masked(trim(given))
  if (!text) throw new Invalid("nothing to say")
  const voice = new Voice(config.runner.language)
  const comments = tickets.ledger.comments(id)
  // Read against the question the ticket waits on, like an answer from a phone.
  const asked = waitingOn(comments.map((comment) => comment.text))
  const lines = asked ? spelledReply(text, voice, asked) : [text]
  // The message itself keeps its lines, which a phone's never had.
  if (lines.at(-1) === flat(text)) lines[lines.length - 1] = text
  const comment = vault.masking.mask([relayedFrom(voice, voice.say("relayed-console")), ...lines].join("\n"))
  if (!routeMessage(board, id, text, { comment })) tickets.ledger.comment(id, comment, threadOf(comments))
}
