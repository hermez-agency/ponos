/** What was answered to a question preparing the ticket had stopped on — `preparation.py`. */

import { askedIn, classifyBlock, isOurs, isReport, readReply, relayedWords, type Reply, trim } from "@ponos/core"
import { RUNNER_NAME, type TicketRecord } from "@ponos/db"

import { commentsOf } from "../reports/comments.ts"
import type { PreparationDesk } from "./desk.ts"

export interface Answer {
  read: Reply
  text: string
}

/** What was said since the last report, newest first, when that report stopped on `code`. */
export function answersTo(desk: PreparationDesk, ticket: TicketRecord, code: string): Answer[] {
  const comments = commentsOf(desk, ticket.id)
  const last = comments.findLastIndex(({ text }) => isReport(text))
  const report = trim(comments[last]?.text ?? "")
  if (!report || classifyBlock(report.split("\n\n", 1)[0] ?? "") !== code) return []
  const asked = askedIn(report)
  return comments
    .slice(last + 1)
    .filter((one) => !isOurs(one, RUNNER_NAME))
    .toReversed()
    .map((one) => {
      const text = relayedWords(one.text)
      return { read: readReply(text, asked), text }
    })
}
