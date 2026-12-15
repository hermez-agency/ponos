/* A ticket's priority: a score from 0 to 100, the highest run first (see
 * `priority.py`). What the console decides about one without a DOM — what a
 * typed value is worth, and the colour a score is drawn in — so that
 * `node --test` reads it as it is: it imports nothing.
 *
 * The colour is a gradient rather than four tones, because a score is not
 * four levels: the muted grey towards 0, the success green at 25, the warning
 * amber at 50, the brand's orange at 75, the destructive red at 100 — the
 * design system's own colours, none of the console's — and every score between
 * two of them a mix of the two. */

/** What an empty cell is worth, and what a ticket nobody ranked is given. */
export const DEFAULT_SCORE = 50

export const LOWEST_SCORE = 0
export const HIGHEST_SCORE = 100

/** The stops of the gradient: a score, and the token it is drawn in. */
const STOPS: [number, string][] = [
  [0, "--muted-foreground"],
  [25, "--success"],
  [50, "--warning"],
  [75, "--chart-1"],
  [100, "--destructive"],
]

/** The colour a score is drawn in, as CSS: a token, or a mix of the two around it. */
export function scoreTone(score: number): string {
  const at = Math.min(Math.max(Number.isFinite(score) ? score : DEFAULT_SCORE, LOWEST_SCORE), HIGHEST_SCORE)
  for (let index = 0; index < STOPS.length; index++) {
    const [to, token] = STOPS[index]
    if (at > to) continue
    if (at === to || index === 0) return `var(${token})`
    const [from, fromToken] = STOPS[index - 1]
    const share = Math.round(((at - from) / (to - from)) * 100)
    return `color-mix(in oklab, var(${token}) ${share}%, var(${fromToken}))`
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
