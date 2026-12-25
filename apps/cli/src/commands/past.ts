/** What was done: `history` — `commands/past.py`. */

import { cents, invoiceCsv, invoiceRows, invoiceWindow, monthSpan, publicId, round } from "@ponos/core"
import { ConfigError, consoleUrl } from "@ponos/core/agent"
import { getTicket, type HistoryEntry, historyLines, lastOutcomes, sessionModels } from "@ponos/db"

import { repr, type Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, colourOf, day, dim, RESET, say } from "../terminal.ts"

/** A line's ticket: its title, behind its public id when the line knows the ticket. */
export function entryName(here: Here, entry: HistoryEntry): string {
  const named = String(entry["ticket"] ?? "")
  const found = entry["id"] ? getTicket(here.board(), String(entry["id"])) : null
  return found && publicId(found) ? `${publicId(found)} ${named}` : named
}

export function minutesOf({ seconds }: HistoryEntry): string {
  return typeof seconds === "number" ? ` ${dim(`(${round(seconds / 60)} min)`)}` : ""
}

export function history(here: Here, given: Values): number {
  if (given.flag("csv")) return csv(here, given)
  const entries = lastOutcomes(here.board(), given.number("number") ?? 20)
  if (entries.length === 0) {
    say("No ticket handled yet.")
    return 0
  }
  for (const entry of entries) {
    const { at = "", cost_usd: cost } = entry
    const outcome = String(entry["status"] ?? "?")
    const price = typeof cost === "number" ? ` ${dim(`($${cents(cost)})`)}` : ""
    say(`  ${colourOf(outcome)}${outcome.padEnd(7)}${RESET} ${String(at)}  ${entryName(here, entry)}${minutesOf(entry)}${price}`)
    const detail = entry["pull_request"] || entry["reason"]
    if (detail) say(`          ${dim(String(detail))}`)
  }
  return 0
}

/** A day as it is typed, `2026-10-01`: refused when the calendar has none. */
function dayOf(text: string): string {
  const [, year, month, date] = /^(\d{4})-?(\d\d)-?(\d\d)$/.exec(text) ?? []
  if (!year) throw new RangeError(`Invalid isoformat string: ${repr(text)}`)
  const found = new Date(Number(year), Number(month) - 1, Number(date))
  const written = `${year}-${month}-${date}`
  if (day(found) !== written) throw new RangeError(`Invalid isoformat string: ${repr(text)}`)
  return written
}

function daysBefore(text: string, count: number): string {
  const [year = 0, month = 1, date = 1] = text.split("-").map(Number)
  return day(new Date(year, month - 1, date - count))
}

/** Every session of a period as CSV on the standard output. */
function csv(here: Here, given: Values): number {
  const [month, since, to] = [given.text("month"), given.text("since"), given.text("to")]
  let period: { first: string; last: string }
  try {
    if (month) period = monthSpan(month)
    else {
      const last = to ? dayOf(to) : day(new Date())
      period = { last, first: since ? dayOf(since) : daysBefore(last, 29) }
    }
  } catch (error) {
    bad((error as Error).message)
    return 2
  }
  if (period.first > period.last) {
    bad("the period ends before it starts")
    return 2
  }
  const rows = invoiceRows(historyLines(here.board(), ...invoiceWindow(period)), {
    ...period,
    project: given.text("project") ?? "",
    models: sessionModels(here.board()),
    console: consoleOf(here),
  })
  process.stdout.write(invoiceCsv(rows))
  return 0
}

/** Where the console is, for a link: nothing when the configuration cannot say. */
function consoleOf(here: Here): string {
  try {
    return consoleUrl(here.read())
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error
    return ""
  }
}
