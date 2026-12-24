/* When something was said in a conversation, as a reader of it asks.
 *
 * A message carries the moment it was said (`interleaved` in
 * `console-pane.tsx` orders the thread by it). Read the same day, what matters
 * is the hour — « 14:32 » under an answer. A conversation taken up again the
 * next morning, or a week later, also needs where one day stops and the next
 * starts: a line « Yesterday », « Today », or the date, and only then — one
 * that never left the day would wear a « Today » nobody needs.
 *
 * The day is the reader's own, in the zone the browser is in. Nothing imported,
 * and the locale and the moment passed in, so that `node --test` reads it as it
 * stands, on any machine and any day.
 */

/** Midnight, in the reader's zone, of the day `at` (in ms) falls on. */
export function dayOf(at: number): number {
  const date = new Date(at)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Where a line of day goes: true before an item that opens a day, never in a single-day conversation.
 *
 * A time of 0 or less is a message without one: it stays in the day of the one
 * before it, and opens none. */
export function dayStarts(times: readonly number[]): boolean[] {
  const days = times.map((at) => (at > 0 ? dayOf(at) : 0))
  const known = days.filter(Boolean)
  if (!known.length || known.every((day) => day === known[0])) return times.map(() => false)
  let current = 0
  return days.map((day) => {
    if (!day || day === current) return false
    current = day
    return true
  })
}

/** What a line of day says: `Today`, `Yesterday` (English, the key they are translated by), or the date written out. */
export function dayName(at: number, now: number, locale: string): { key: "Today" | "Yesterday" } | { date: string } {
  const day = dayOf(at)
  const today = dayOf(now)
  if (day === today) return { key: "Today" }
  // Yesterday is the day before today's midnight — not 24 hours back, which a change of hour would move.
  if (day === dayOf(today - 1)) return { key: "Yesterday" }
  const sameYear = new Date(day).getFullYear() === new Date(today).getFullYear()
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(day)
  return { date: date.charAt(0).toLocaleUpperCase(locale) + date.slice(1) }
}

/** The hour a message was said, `14:32`, in the reader's way of writing it. */
export function hourOf(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(at)
}

/** The moment in full, for the hover: the date and the hour. */
export function momentOf(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short" }).format(at)
}
