/**
 * What the day's limit should be, read off what was really spent — `budget.py`.
 *
 * “Set a limit” is no help to somebody who does not know what a day costs them, so a figure is
 * proposed: the highest *ordinary* day of the last thirty, with some headroom. The day a loop
 * ran away is the very day a limit is there to stop, so days far above the others are set aside
 * first. A day nothing was spent says nothing about a working one, and today is unfinished.
 */

import { round } from "./text.ts"

export const BUDGET_WINDOW_DAYS = 30
/** Fewer days with spending than this, and no figure is better than a guess. */
export const BUDGET_MIN_DAYS = 5
/** The headroom over the highest ordinary day, and what the figure is rounded up to. */
const [MARGIN, STEP_USD] = [1.2, 5]

export interface LimitProposal {
  daily_usd: number
  /** The ordinary days counted, and those set aside, above `fence`. */
  days: number
  discarded: number
  /** The highest ordinary day. */
  highest: number
  fence: number
}

/** The quarter of the way through sorted values, both ends included. */
function quartile(sorted: readonly number[], quarter: number): number {
  const at = quarter * (sorted.length - 1)
  const [below, past] = [Math.floor(at / 4), at % 4]
  const low = sorted[below] ?? 0
  return (low * (4 - past) + (sorted[below + 1] ?? low) * past) / 4
}

/** The limit to propose for days that cost `totals`; null for too few of them. */
export function proposedLimit(totals: readonly number[]): LimitProposal | null {
  const spent = totals.filter((total) => total > 0).toSorted((one, other) => one - other)
  if (spent.length < BUDGET_MIN_DAYS) return null
  const [first, third] = [quartile(spent, 1), quartile(spent, 3)]
  // Never below twice the third quartile: days all alike leave no spread, and a day a dollar
  // above the others is not a runaway.
  const fence = Math.max(third + 1.5 * (third - first), 2 * third)
  const ordinary = spent.filter((total) => total <= fence)
  const highest = ordinary.at(-1) ?? 0
  // Rounded to the cent first: 100 × 1.2 must not climb a step on its last bit.
  const daily = Math.ceil(round(highest * MARGIN * 100) / 100 / STEP_USD) * STEP_USD
  return { daily_usd: daily, days: ordinary.length, discarded: spent.length - ordinary.length, highest, fence }
}
