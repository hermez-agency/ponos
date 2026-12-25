/**
 * One ticket, and what its page says — the `ticket` of `web/tickets.py`.
 *
 * The card on the board is the row; this is the page under it: the brief, the report a run
 * appended, the versions of its result, the notes in between.
 */

import { bare, type Kind, kindOf, madeBySchedule, PROPERTIES, splitPage, VALIDATED } from "@ponos/core"
import { ticketModel } from "@ponos/core/agent"
import {
  birthsOf,
  bornOf,
  getTicket,
  listRuns,
  logsDir,
  NotFound,
  previewShots,
  ProjectSettings,
  read,
  readSchedule,
  type TicketRecord,
  ticketResultVersions,
  workflowRunsFrom,
} from "@ponos/db"

import { ticketCard } from "./board.ts"
import type { PonosConsole } from "./console.ts"
import { lasted } from "./tail.ts"

/**
 * The schedule behind a ticket, null for one written by hand. The surest link first: the line
 * kept per occurrence, which holds even when the schedule was deleted since — its name is then
 * the one it had — and, without it, the history, the row's last ticket, or the title.
 */
function origin({ board, pages }: PonosConsole, { id, title, created_at: created }: TicketRecord) {
  const schedules = pages.query("schedules").map((page) => readSchedule(page))
  const recorded = bornOf(board, id)
  const mine = schedules.find(({ page }) => recorded && bare(page.id) === recorded)
  if (mine) return { id: recorded, name: mine.name, exists: true }
  const births = birthsOf(board, id)
  if (recorded) return { id: recorded, name: births[0]?.name ?? "", exists: false }
  const found = schedules.find(({ page, name, lastTicket }) => {
    const told = births.some((birth) => (birth.schedule ? birth.schedule === bare(page.id) : birth.name === name))
    return madeBySchedule(name, [{ id, title, created }], [lastTicket, ...(told ? [id] : [])]).length > 0
  })
  return found ? { id: bare(found.page.id), name: found.name, exists: true } : null
}

/** Its own Force validated, and whose decision it would be without one: "" when it waits for its review. */
function validationOf({ board, config }: PonosConsole, { kind, project, validation }: TicketRecord) {
  const forced: readonly string[] = VALIDATED
  const typed: Kind = forced.includes(kind) ? kindOf(kind) || "code" : "code"
  const inherited = new ProjectSettings(board).forcedValidation(config.runner, typed, project)
  return { validation, validation_inherited: inherited }
}

export async function ticketView(console: PonosConsole, id: string) {
  const { board, config, daemon, state, tickets } = console
  const record = getTicket(board, id)
  if (!record) throw new NotFound(`no ticket with id ${id}`)
  const { said, ...card } = ticketCard(console, record.id)
  const last = listRuns(board, record.id, 1)[0]
  const ran = last?.reported || last?.model || ""
  const content = tickets.ledger.text(record.id)
  const { mission, result, done } = splitPage(content)
  const results = ticketResultVersions(board, record.id).map(({ note: _note, ...version }) => version)
  const schedule = origin(console, record)
  const launched = workflowRunsFrom(board, record.id)
  // Only of a ticket that ran: git is not asked, at each page read, of one that never did.
  const worked = (card.pull_request || card.session) && card.kind === "code"
  const branch = worked ? await daemon.branch(record.id).catch(() => "") : ""
  return {
    ...card,
    duration: card.duration || (lasted(logsDir(state), card.short) ?? card.duration),
    // What the last pass said, dated by it: the card no longer draws it.
    ...(said && { earlier: { said, at: last?.ended_at || last?.started_at || "" } }),
    model_in_use: ticketModel(card.model, ran, config.runner.model),
    ...(schedule && { schedule }),
    ...(launched.length > 0 && {
      workflow_runs: launched.map(({ id: run, status, created_at, ended_at, workflow, name }) => {
        return { id: run, status, created: created_at, ended: ended_at, workflow, name }
      }),
    }),
    ...(branch && { branch }),
    content,
    mission,
    journal: done,
    result: results[0]?.text ?? result,
    results,
    on: String(read(tickets.ledger.page(record.id), PROPERTIES.on) ?? ""),
    ...validationOf(console, record),
    previews: previewShots(state, record.id),
  }
}
