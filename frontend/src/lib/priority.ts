/* A ticket's priority: a score from 0 to 100, the highest run first (see
 * `priority.py`). What the console decides about one without a DOM — what a
 * typed value is worth, and the colour a score is drawn in — so that
 * `node --test` reads it as it is: it imports nothing.
 *
 * The colour is a gradient rather than four tones, because a score is not
 * four levels: Brand Assets' `info` towards 0, `success` at 25, `chart-3` (its
 * gold) at 50, `warning` at 75, `destructive` at 100, and every score between
 * two of them a mix of the two. Tokens rather than hues, so a score is drawn
 * in the theme's colours, each readable on the page in both themes. */

/** What an empty cell is worth, and what a ticket nobody ranked is given. */
export const DEFAULT_SCORE = 50

export const LOWEST_SCORE = 0
export const HIGHEST_SCORE = 100

/** The stops of the gradient: a score, and the token it is drawn in. */
const STOPS: [number, string][] = [
  [0, "--info"],
  [25, "--success"],
  [50, "--chart-3"],
  [75, "--warning"],
  [100, "--destructive"],
]

/** The colour a score is drawn in, as CSS: a stop's token, or a mix of the two around it. */
export function scoreColor(score: number): string {
  const at = Math.min(Math.max(Number.isFinite(score) ? score : DEFAULT_SCORE, LOWEST_SCORE), HIGHEST_SCORE)
  for (let index = 1; index < STOPS.length; index++) {
    const [to, token] = STOPS[index]
    if (at > to) continue
    const [from, fromToken] = STOPS[index - 1]
    if (at === from) return `var(${fromToken})`
    if (at === to) return `var(${token})`
    const share = Math.round(((at - from) / (to - from)) * 100)
    return `color-mix(in oklch, var(${token}) ${share}%, var(${fromToken}))`
  }
  return `var(${STOPS[STOPS.length - 1][1]})`
}

/** A score as somebody typed it: the whole number, `null` for nothing typed,
 * `undefined` for what is not a score from 0 to 100 — which the form refuses
 * rather than round into one. */
export function readScore(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  if (!/^\d+([.,]\d+)?$/.test(text)) return undefined
  const number = Math.round(Number(text.replace(",", ".")))
  return number >= LOWEST_SCORE && number <= HIGHEST_SCORE ? number : undefined
}
