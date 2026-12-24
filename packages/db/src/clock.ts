/**
 * A moment as the Python writes it: ISO 8601 in UTC, the offset spelled `+00:00`.
 *
 * Spelled alike because the columns are compared as text — `at >= ?` — and `Z` does not
 * sort where `+00:00` does: two spellings in one column would lose rows at the edges.
 */

/** To the second: what every table but `board_pages` holds. */
export function stamp(moment: Date = new Date()): string {
  return `${moment.toISOString().slice(0, 19)}+00:00`
}

let last = 0

/**
 * This moment to the microsecond, and never the same one twice: pages are listed in the
 * order of their creation, and two made in one millisecond must keep theirs.
 */
export function preciseStamp(): string {
  last = Math.max(last + 1, Math.floor((performance.timeOrigin + performance.now()) * 1000))
  const micros = String(last % 1000).padStart(3, "0")
  return new Date(Math.floor(last / 1000)).toISOString().replace("Z", `${micros}+00:00`)
}
