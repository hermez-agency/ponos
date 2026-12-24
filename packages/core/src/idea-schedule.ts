/**
 * When a pass of ideas falls due, and for which projects — the half of `idea_schedule.py` that
 * keeps nothing. The moments come from `calendar.ts`: "when does this fall next, strictly after
 * now" is the question a recurrence asks too.
 *
 * **A project says yes or no for itself, and what it says wins.** One that says nothing follows
 * the file. The workspace's own ideas are a switch of their own: "all projects" has never meant
 * the workspace. An archived project is in no pass, and what it said is kept for its return.
 */

import { cronProblem, hoursAfter, nextCron, nextOccurrence } from "./calendar.ts"
import { casefold, trim } from "./text.ts"

/** What `config.toml` says of the ideas' schedule. */
export interface IdeaSettings {
  readonly ideas_schedule: string
  readonly ideas_at: string
  readonly ideas_day: string
  readonly ideas_every_hours: number
  readonly ideas_cron: string
  readonly ideas_scope: string
  readonly ideas_projects: string
}

const FOUR_HOURS = 4

/** The keys that say *when*, as one string: a moment stored is only good while it is the same. As the Python writes it. */
export function scheduleSignature(wanted: IdeaSettings): string {
  const { ideas_schedule, ideas_at, ideas_day, ideas_every_hours, ideas_cron } = wanted
  const keys = [ideas_schedule, ideas_at, ideas_day, ideas_every_hours, ideas_cron]
  return `[${keys.map((key) => JSON.stringify(key)).join(", ")}]`
}

/** The first moment a pass falls on strictly after `after`; null when off, or unreadable. */
export function nextPass(wanted: IdeaSettings, after: Date): Date | null {
  const { ideas_at: at, ideas_day: day } = wanted
  switch (wanted.ideas_schedule) {
    case "every_4h":
      return hoursAfter(FOUR_HOURS, after)
    case "hours":
      return hoursAfter(wanted.ideas_every_hours, after)
    case "daily":
      return nextOccurrence({ cadence: "Daily", at, day: "" }, after)
    case "weekly":
      return nextOccurrence({ cadence: "Weekly", at, day }, after)
    case "cron":
      return nextCron(wanted.ideas_cron, after)
    default:
      return null
  }
}

/** Why the schedule cannot fire, in the words `doctor` prints; "" when it can, or is off. */
export function scheduleProblem(wanted: IdeaSettings): string {
  if (wanted.ideas_schedule === "off") return ""
  if (wanted.ideas_schedule === "cron") return cronProblem(wanted.ideas_cron)
  return nextPass(wanted, new Date()) ? "" : `“${wanted.ideas_at}” is not an hour — write it as 09:00`
}

/** The passes from `first`, included, up to `until`, as a calendar draws them. */
export function upcomingPasses(wanted: IdeaSettings, first: Date, until: Date, limit = 500): Date[] {
  const found: Date[] = []
  for (let at: Date | null = first; at && at <= until && found.length < limit; at = nextPass(wanted, at)) found.push(at)
  return found
}

const spelled = (text: string): string => casefold(trim(text))

/** Whether a project is part of a pass: `own` is what it says for itself, null when it says nothing. */
export function isCovered(
  wanted: IdeaSettings,
  { id, name, own, shelved }: { id: string; name: string; own: boolean | null; shelved: boolean },
): boolean {
  if (shelved) return false
  if (own !== null) return own
  if (wanted.ideas_scope === "all") return true
  const named = wanted.ideas_projects.split(",").map(spelled).filter(Boolean)
  return named.includes(spelled(id)) || named.includes(spelled(name))
}
