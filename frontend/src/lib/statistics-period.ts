import * as React from "react"
import { format, subDays } from "date-fns"

import { api, why } from "@/lib/api"
import { currentBoard } from "@/lib/board-store"
import { t } from "@/lib/i18n"
import { money, number } from "@/lib/numbers"
import type { Statistics } from "@/lib/types"

/* The period the statistics are asked for, and the figures last read.
 *
 * Apart from the band that draws them (`statistics-band.tsx`), because two
 * things read them: the band, whose charts are a chunk of their own, and the
 * one line a project's page keeps over its tickets while its report is folded
 * (`project-report.tsx`) — which must not fetch charts to say four numbers. */

export type Range = "24h" | "7d" | "30d" | "all" | "custom"

export const RANGES: { key: Range; label: string }[] = [
  { key: "24h", label: "24 h" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "all", label: "All" },
  { key: "custom", label: "Custom" },
]

export const ISO = "yyyy-MM-dd"

// What `web/statistics.py` still draws: a period of 731 days or more is refused.
const LONGEST = 730

/* The days before today a range reaches back. The server counts in days, not
 * hours, so the last 24 hours are yesterday and today: a ticket closed last
 * night is in them, which today alone would have left out. */
const BACK: Record<Exclude<Range, "all" | "custom">, number> = { "24h": 1, "7d": 6, "30d": 29 }

/** The day the oldest ticket on the board was created, as far back as the server goes. */
function oldest(today: Date): Date {
  const limit = subDays(today, LONGEST)
  const created = (currentBoard()?.tickets ?? [])
    .map((ticket) => new Date(ticket.created).getTime())
    .filter((time) => !Number.isNaN(time))
  const first = created.length ? new Date(Math.min(...created)) : limit
  return first < limit ? limit : first
}

/** The first and last day of a range that ends today. */
function span(range: Exclude<Range, "custom">, today: Date): { from: string; to: string } {
  const first = range === "all" ? oldest(today) : subDays(today, BACK[range])
  return { from: format(first, ISO), to: format(today, ISO) }
}

export interface Period {
  range: Range
  from: string
  to: string
}

/* The period picked, outside the band: a trip to a ticket and back should not
 * put the dashboard back on its week. */
const kept = new Map<string, Period>()

/* The figures last read, by scope and period, for a minute: a project's report
 * is drawn in the panel beside the list and on the page alone, folded and
 * unfolded, and going from one to the other — or back to a project picked a
 * moment ago — draws them at once rather than asking the same question twice. */
const FRESH = 60_000
const answered = new Map<string, { at: number; figures: Statistics }>()

const question = (scope: string, from: string, to: string) => `${scope}|${from}|${to}`

export const dollars = (value: number) => money(value, value >= 100 ? 0 : 2)

/** The four numbers of a period, in the one line that stands for them while they are folded. */
export const totalsSaid = (totals: Statistics["totals"]) =>
  t("{{open}} open · {{closed}} closed · {{created}} created · {{cost}} spent", {
    open: number(totals.open),
    closed: number(totals.closed),
    created: number(totals.created),
    cost: dollars(totals.cost),
  })

/** The period picked and its figures — of one project where it is named, of the whole board otherwise. */
export function useStatistics(project?: string) {
  const scope = project === undefined ? "" : `project:${project}`
  const [period, setPeriod] = React.useState<Period>(
    () => kept.get(scope) ?? { range: "7d", ...span("7d", new Date()) }
  )
  const [figures, setFigures] = React.useState<Statistics | null>(
    () => answered.get(question(scope, period.from, period.to))?.figures ?? null
  )
  const [problem, setProblem] = React.useState("")
  const asked = React.useRef(0)

  const valid = Boolean(period.from && period.to && period.from <= period.to)

  React.useEffect(() => {
    kept.set(scope, period)
    if (!valid) return
    // Only the answer to the last question asked is drawn: clicking through
    // three ranges must not end on the first one's figures.
    const mine = ++asked.current
    const key = question(scope, period.from, period.to)
    const known = answered.get(key)
    if (known && Date.now() - known.at < FRESH) {
      setFigures(known.figures)
      setProblem("")
      return
    }
    api
      .statistics(period.from, period.to, project)
      .then((fresh) => {
        answered.set(key, { at: Date.now(), figures: fresh })
        if (mine !== asked.current) return
        setFigures(fresh)
        setProblem("")
      })
      .catch((error) => {
        if (mine === asked.current) setProblem(why(error))
      })
  }, [period, valid, scope, project])

  const choose = (range: Range) =>
    setPeriod((known) => (range === "custom" ? { ...known, range } : { range, ...span(range, new Date()) }))

  return { period, setPeriod, choose, valid, figures, problem }
}
