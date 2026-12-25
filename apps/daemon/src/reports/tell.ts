/**
 * One moment of a ticket, said everywhere it is worth saying — `reports.py`.
 *
 * The same words as the comment, since a notification and the message on your phone are one
 * event reaching you twice. The screen is the exception: it follows no link and draws no
 * Markdown, so it is told the ticket again in `Voice.desktop`'s words.
 */

import { calledTicket, excerpt, MARKS, publicId, type Verdict } from "@ponos/core"
import { reachesAway } from "@ponos/core/agent"
import type { TicketRecord } from "@ponos/db"

import { isRefusal, type ReportsDesk } from "./desk.ts"

export interface Telling {
  /** Which of `notify.events` it is. A merge and a pull request to read are both `done` there. */
  event: string
  /** What is being said, which is not the same question. */
  verdict: Verdict
  body: string
  /** An answer may come back by the same road. */
  ask?: boolean
  /** The cause of a stop, from the catalogue. */
  code?: string
  project?: string
  /** The session's own sentence, for the screen. */
  summary?: string
  pullRequest?: string
  /** The deliverable: its first lines are read where it is told. */
  result?: string
}

export function tell(desk: ReportsDesk, ticket: TicketRecord, told: Telling): void {
  const { config, dryRun, outward, voice } = desk
  if (dryRun) return
  const { event, verdict, ask = false, code = "", project = "", summary = "", pullRequest = "" } = told
  const opening = excerpt(told.result ?? "")
  const withResult = (text: string) => (opening ? `${text}\n\n${opening}` : text)
  const name = calledTicket(ticket.title, publicId(ticket))
  const [title, desktop] = voice.desktop(verdict, name, { project, summary: summary || told.body })
  const text = withResult(desktop)
  const link = linkOf(desk, ticket)
  outward.ring({ verdict, code, ticket, title, text, name })
  outward.screen({ title, text, urgent: verdict === "blocked", warning: verdict === "failed", link, pullRequest })
  if (!reachesAway(config.notify) || !config.notify.events.includes(event)) return
  const message = `${MARKS[verdict]} ${voice.headline(verdict, name)}\n${withResult(told.body)}\n${link}`
  void outward.send(message, { ticket: ticket.id, title: name, ask })
}

/** Where the ticket is read; a board that does not answer still lets the message go. */
function linkOf({ ledger }: ReportsDesk, { id }: TicketRecord): string {
  try {
    return ledger.page(id).url
  } catch (error) {
    if (isRefusal(error)) return ""
    throw error
  }
}

/**
 * Something about the runner itself, said everywhere you are reachable. Not filtered by
 * `notify.events`, which name the moments of a ticket: nothing on the board will say this one.
 */
export function announce({ config, dryRun, outward }: ReportsDesk, title: string, body: string): void {
  if (dryRun) return
  outward.screen({ title, text: body })
  if (reachesAway(config.notify)) void outward.send(`${MARKS.waiting} ${title}\n${body}`)
}
