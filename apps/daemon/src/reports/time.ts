/** Moments, in seconds since the epoch, as a person reads them — `credits.when`, `credits.moment`. */

const two = (value: number): string => String(value).padStart(2, "0")

/** The hour a wait ends: `15:44`. */
export function clock(at: number): string {
  const date = new Date(at * 1000)
  return `${two(date.getHours())}:${two(date.getMinutes())}`
}

export function day(at: number): string {
  const date = new Date(at * 1000)
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}`
}

/** `19/11 15:44`. */
export const dayAndClock = (at: number): string => `${day(at)} ${clock(at)}`

/** The same minute in this machine's own zone, as a ticket's date is written: `2026-11-19T15:44+01:00`. */
export function localMinute(at: number): string {
  const date = new Date(at * 1000)
  const ahead = -date.getTimezoneOffset()
  const offset = `${ahead < 0 ? "-" : "+"}${two(Math.floor(Math.abs(ahead) / 60))}:${two(Math.abs(ahead) % 60)}`
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${clock(at)}${offset}`
}

/** The next local midnight. */
export function nextMidnight(): number {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() / 1000
}

export const nowSeconds = (): number => Date.now() / 1000
