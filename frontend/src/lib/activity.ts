/* The journal of activities, without a DOM: what its filters ask and how an
 * event is placed. Imports nothing, so that `node --test` reads it as it is.
 *
 * The words — the sentence of an event — are `resources/activity.tsx`'s, which
 * has the dictionary; this holds what does not depend on a language. */

/** Every kind of event, in the order the filter offers them. Written twice, here and
 *  in `activity.py`'s `TYPES`: a test of the server holds them together. */
export const ACTIVITY_TYPES = [
  "ticket.created",
  "ticket.status",
  "session.started",
  "session.done",
  "session.blocked",
  "session.failed",
  "pr.opened",
  "pr.merged",
  "validation.auto",
  "comment.added",
  "schedule.fired",
  "idea.proposed",
  "vault.created",
  "vault.replaced",
  "vault.revoked",
] as const

export type ActivityType = (typeof ACTIVITY_TYPES)[number]

/** How far back the period filter looks, by the name the address carries. */
export const PERIODS = ["day", "week", "month"] as const
export type Period = (typeof PERIODS)[number]

const DAYS: Record<Period, number> = { day: 1, week: 7, month: 30 }

/** The moment a period starts at, as the server writes its own: ISO, in UTC. "" for no period. */
export function sinceOf(period: string, now: Date = new Date()): string {
  const days = DAYS[period as Period]
  if (!days) return ""
  return new Date(now.getTime() - days * 86_400_000).toISOString()
}

/** The kind an event belongs to, for the filter's groups: `session` of `session.done`. */
export const familyOf = (type: string): string => type.split(".")[0] ?? type

/** Whether an event is one of a kind the journal knows. */
export const isActivityType = (type: string): type is ActivityType =>
  (ACTIVITY_TYPES as readonly string[]).includes(type)

/** Whether the page asked is the first: only then does a new event belong on screen. */
export const isFirstPage = (filter: Record<string, unknown> | undefined): boolean =>
  Number(filter?.page ?? 1) <= 1
