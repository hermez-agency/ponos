/* Ponos paused as a whole: the choices the Pause menu offers, without the DOM.
 *
 * The server reads an end the way `ponos schedule` reads one (`later.py`):
 * "+1h", "tomorrow 9h", or an ISO date. The menu's choices are sent in those
 * words, and a date picked in the browser leaves as an ISO date with its
 * offset — the browser's clock, not the machine's, is the one the person read.
 * Nothing imported, so that `node --test` reads it as it is. */

/** How long the pause lasts: until somebody resumes it, an hour, until tomorrow morning, until a date. */
export type End = "manual" | "hour" | "tomorrow" | "date"

export const ENDS: readonly End[] = ["manual", "hour", "tomorrow", "date"]

/** What the server is sent for an end; `picked` is a `datetime-local` value, for "date". */
export function untilOf(end: End, picked = ""): string {
  if (end === "hour") return "+1h"
  if (end === "tomorrow") return "tomorrow 9h"
  if (end === "date") {
    const moment = picked ? new Date(picked) : null
    return moment && !Number.isNaN(moment.getTime()) ? moment.toISOString() : ""
  }
  return ""
}

/** The tab's title while Ponos is paused: said first, where a row of tabs still shows it. */
export function pausedTitle(title: string, paused: boolean): string {
  return paused ? `⏸ ${title}` : title
}

/** Whether two moments fall on the same day of this browser's calendar. */
export function sameDay(one: Date, other: Date): boolean {
  return (
    one.getFullYear() === other.getFullYear() &&
    one.getMonth() === other.getMonth() &&
    one.getDate() === other.getDate()
  )
}
