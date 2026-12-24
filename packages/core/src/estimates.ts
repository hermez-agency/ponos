/**
 * What a ticket is likely to cost, and how long it is likely to take, before it starts —
 * `estimates.py`.
 *
 * Read off the tickets that came before rather than asked of a model: it costs nothing, and
 * gives the same answer twice. Tickets, not runs: one taken again is one bill. The closest
 * there are enough of, since a median of two is an anecdote; the median and the 80th centile,
 * which is what one in five goes past. Too few to compare with, and there is no estimate.
 */

import { bare } from "./ids.ts"
import { modelLabel } from "./models.ts"
import { cents, round } from "./text.ts"

const LEAST = 5

/** A run that ended, as the journal reads it. */
export interface EndedRun {
  ticket: string
  project: string
  kind: string
  subtype: string
  model: string
  started_at: string
  ended_at: string | null
  cost_usd: number | null
}

/** A ticket that ran and was paid for: its last run's terms, its whole bill. */
export interface PaidTicket {
  ticket: string
  project: string
  kind: string
  subtype: string
  model: string
  cost: number
  seconds: number
}

/** One none of whose runs reported a cost is left out: it would count as free. */
export function paidTickets(runs: readonly EndedRun[]): PaidTicket[] {
  return [...Map.groupBy(runs, (run) => run.ticket)].flatMap(([ticket, its]) => {
    const last = its.at(-1)
    const costs = its.flatMap((run) => run.cost_usd ?? [])
    if (!ticket || !last || costs.length === 0) return []
    const { project, kind, subtype, model } = last
    const lasted = its.map((run) => (Date.parse(run.ended_at ?? "") - Date.parse(run.started_at)) / 1000)
    const seconds = lasted.reduce((sum, one) => sum + Math.max(0, one || 0), 0)
    const cost = costs.reduce((sum, one) => sum + one, 0)
    return [{ ticket, project, kind, subtype, model: modelLabel(model), cost, seconds }]
  })
}

/** The value `part` out of `parts` of them fall below, interpolated between the two around it. */
function quantile(values: readonly number[], part: number, parts: number): number {
  const sorted = values.toSorted((one, other) => one - other)
  const place = (sorted.length - 1) * part
  const past = place % parts
  const [under = 0, over = under] = sorted.slice((place - past) / parts)
  return (under * (parts - past) + over * past) / parts
}

export type EstimateBasis = "subtype" | "project" | "type"

export interface EstimateAsked {
  project: string
  kind: string
  subtype?: string
  model?: string
  /** Left out of what it is compared with: a ticket taken again is not its own precedent. */
  ticket?: string
}

export function estimateTicket(asked: EstimateAsked, paid: readonly PaidTicket[]) {
  const { project, kind, subtype = "", model = "", ticket = "" } = asked
  if (!kind) return null
  const wanted = modelLabel(model)
  const type = paid.filter((one) => one.ticket !== bare(ticket) && one.kind === kind)
  const its = project ? type.filter((one) => one.project === project) : []
  const closest = its.filter((one) => one.subtype === subtype && (!wanted || one.model === wanted))
  const levels: [EstimateBasis, PaidTicket[]][] = [
    ["subtype", closest],
    ["project", its],
    ["type", type],
  ]
  const [basis, kept] = levels.find(([, alike]) => alike.length >= LEAST) ?? []
  if (!basis || !kept) return null
  const [costs, seconds] = [kept.map((one) => one.cost), kept.map((one) => one.seconds)]
  return {
    cost: Number(cents(quantile(costs, 1, 2))),
    cost_high: Number(cents(quantile(costs, 4, 5))),
    seconds: round(quantile(seconds, 1, 2)),
    seconds_high: round(quantile(seconds, 4, 5)),
    tickets: kept.length,
    basis,
  }
}
