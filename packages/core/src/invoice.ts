/**
 * What the sessions cost, one by one, as a CSV to justify an invoice — `spending.py`.
 *
 * An agency that bills a client again needs the lines a project's cost adds up. Each row is a
 * line of the history, selected as the statistics select theirs, so that the total of the
 * column is the figure on the page, to the cent.
 *
 * Whose a line is depends on who asks: the console has the board and says whose the ticket is
 * *today*; the command line goes by the project the line carries, the name it had then.
 */

import { bare } from "./ids.ts"
import { Invalid } from "./invalid.ts"
import { round, trim } from "./text.ts"
import { parseTimestamp } from "./timestamps.ts"

export const INVOICE_COLUMNS: readonly string[] = [
  "date",
  "ticket",
  "lien",
  "type",
  "sous-type",
  "modèle",
  "statut final",
  "durée (s)",
  "coût (USD)",
  "PR",
]

type Line = Readonly<Record<string, unknown>>

/** A card of the board, for what the history does not say. */
export interface InvoicedCard {
  id: string
  title?: string
  project?: string
  type?: string
  subtype?: string
  url?: string
}

export interface Invoicing {
  /** The first and last day, `2026-10-01`, both counted, as this machine dates them. */
  first: string
  last: string
  cards?: readonly InvoicedCard[]
  /** None is every session, those of a ticket gone from the board included. */
  project?: string
  /** The model each session ran on. */
  models?: ReadonlyMap<string, string>
  /** The address of the console; without one a ticket has its own scheme. */
  console?: string
}

const two = (value: number) => String(value).padStart(2, "0")
const dayOf = (moment: Date) => `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`

/** The first and last day of `2026-10`, refused when it is not a month. */
export function monthSpan(month: string): { first: string; last: string } {
  const [, year, number] = /^(\d{4})-(\d{1,2})$/.exec(trim(month)) ?? []
  const index = Number(number)
  if (!year || !(index >= 1 && index <= 12)) throw new Invalid(`a month is written 2026-10, not '${month}'`)
  const days = new Date(Date.UTC(Number(year), index, 0)).getUTCDate()
  return { first: `${year}-${two(index)}-01`, last: `${year}-${two(index)}-${days}` }
}

function shifted(day: string, by: number): string {
  const moment = new Date(`${day}T00:00:00Z`)
  moment.setUTCDate(moment.getUTCDate() + by)
  return `${moment.toISOString().slice(0, 19)}+00:00`
}

/** The moments in UTC that hold those days wherever this machine is: a day to spare on each side. */
export function invoiceWindow({ first, last }: Pick<Invoicing, "first" | "last">): [after: string, before: string] {
  return [shifted(first, -1), shifted(last, 2)]
}

/** One row a session ended in those days, oldest first. */
export function invoiceRows(history: readonly Line[], asked: Invoicing): string[][] {
  const { cards, first, last, project } = asked
  const held = new Map(cards?.map((card) => [bare(card.id), card]))
  const wanted = project?.toLowerCase()
  return history
    .flatMap((line) => {
      const moment = parseTimestamp(line["at"])
      if (!moment || dayOf(moment) < first || dayOf(moment) > last) return []
      const card = held.get(bare(said(line["id"])))
      const named = cards ? (card?.project ?? "") : said(line["project"])
      return wanted === undefined || named.toLowerCase() === wanted ? [{ moment, line, card }] : []
    })
    .toSorted((one, other) => one.moment.getTime() - other.moment.getTime())
    .map(({ card, line, moment }) => rowOf(moment, line, card, asked))
}

const said = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value) : "")

function rowOf(moment: Date, line: Line, card: InvoicedCard | undefined, { console = "", models }: Invoicing): string[] {
  const id = bare(said(line["id"]))
  const base = console.replace(/\/+$/, "")
  const address = id && (base ? `${base}/tickets/${id}` : `ponos://ticket/${id}`)
  const { cost_usd: cost, seconds } = line
  return [
    `${dayOf(moment)} ${two(moment.getHours())}:${two(moment.getMinutes())}`,
    said(line["ticket"]) || card?.title || "",
    card?.url || address,
    card?.type ?? "",
    card?.subtype ?? "",
    models?.get(said(line["session"])) ?? "",
    said(line["status"]),
    typeof seconds === "number" ? String(round(seconds)) : "",
    typeof cost === "number" ? cost.toFixed(4) : "",
    said(line["pull_request"]) || said(line["merged"]),
  ]
}

const cell = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

/** The text of the file, its header first: quoted where a comma, a quote or a line break asks for it. */
export function invoiceCsv(rows: readonly (readonly string[])[]): string {
  return [INVOICE_COLUMNS, ...rows].map((row) => `${row.map(cell).join(",")}\r\n`).join("")
}
