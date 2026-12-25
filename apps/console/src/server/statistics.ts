/**
 * The statistics page, and the CSV that justifies an invoice — `statistics` and
 * `spending_csv` of `web/overview.py`.
 *
 * The board drawn is the one held while it is young: changing the period draws the page
 * again, not the board.
 */

import { invoiceCsv, invoiceRows, invoiceWindow, localDay, monthSpan, type Period, statistics, statisticsPeriod } from "@ponos/core"
import { endedRuns, historyLines, outcomes, sessionModels } from "@ponos/db"

import { NotThere } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

/** What a period is asked by: its days, the last thirty by default, for a project or for all. */
export interface PeriodAsked {
  from: string
  to: string
  project: string
}

const periodOf = ({ from, to }: PeriodAsked): Period => statisticsPeriod(from, to, localDay(new Date().toISOString()))

export function figures({ board, drawing }: PonosConsole, asked: PeriodAsked) {
  const { tickets } = drawing.served(true)
  const counted = { tickets, history: outcomes(board), runs: endedRuns(board), project: asked.project || undefined }
  return statistics(counted, periodOf(asked))
}

/**
 * Every session of a period, one row each; `month` is a period of its own. A project nobody
 * has is refused rather than exported empty, which would read as one that cost nothing.
 */
export function spendingCsv(console: PonosConsole, { month, ...asked }: PeriodAsked & { month: string }): string {
  const { board, drawing } = console
  const { first, last } = month ? monthSpan(month) : periodOf(asked)
  const project = asked.project && console.projectName(asked.project)
  if (asked.project && !project) throw new NotThere(`no project '${asked.project}'`)
  const lines = historyLines(board, ...invoiceWindow({ first, last }))
  const cards = drawing.served(true).tickets
  const rows = invoiceRows(lines, { first, last, cards, models: sessionModels(board), ...(project && { project }) })
  return console.vault.masking.mask(invoiceCsv(rows))
}
