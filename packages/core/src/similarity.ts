/**
 * How close two words are — `difflib`, for the words typed in a hurry.
 *
 * The thresholds of `kinds.ts` and of the configuration's « did you mean » were
 * chosen against Python's ratio, so it is that one: twice the characters of the
 * matching blocks, over the length of both. Its heuristic for texts of more than
 * two hundred characters is left out, a word never being one.
 */

/** The characters of the longest common block, then of those on each side of it. */
function matching(a: readonly string[], b: readonly string[]): number {
  let size = 0
  let endA = 0
  let endB = 0
  let previous: number[] = []
  for (let i = 0; i < a.length; i += 1) {
    const current: number[] = []
    for (let j = 0; j < b.length; j += 1) {
      if (a[i] !== b[j]) continue
      const run = (previous[j - 1] ?? 0) + 1
      current[j] = run
      if (run > size) [size, endA, endB] = [run, i + 1, j + 1]
    }
    previous = current
  }
  if (size === 0) return 0
  return (
    size +
    matching(a.slice(0, endA - size), b.slice(0, endB - size)) +
    matching(a.slice(endA), b.slice(endB))
  )
}

/** `SequenceMatcher(None, a, b).ratio()`: 1 for the same word, 0 for nothing in common. */
export function similarity(a: string, b: string): number {
  const [left, right] = [Array.from(a), Array.from(b)]
  const total = left.length + right.length
  return total === 0 ? 1 : (2 * matching(left, right)) / total
}

/** The closest of the words, or "" when none is close — `get_close_matches(…, n=1)`. */
export function closest(word: string, among: Iterable<string>, least = 0.6): string {
  let best = ""
  let score = 0
  for (const one of among) {
    const found = similarity(one, word)
    if (found < least) continue
    if (found > score || (found === score && one > best)) [best, score] = [one, found]
  }
  return best
}
