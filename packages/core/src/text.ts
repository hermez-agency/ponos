/**
 * Text, cut and compared the way the Python runner does it.
 *
 * What is written on a board, in `config.toml` or in a comment today was written
 * by Python, and is read back by comparing strings. JavaScript splits, trims and
 * counts almost the same way — almost being a title cut one character earlier
 * because an emoji counts for two, or a half rounded up rather than to the even.
 * Those differences are settled here once.
 */

/** What `str.isspace` calls a space: JavaScript's `\s` misses four of them, and adds the BOM. */
const SPACE = String.raw`\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000`
const LEADING = new RegExp(`^[${SPACE}]+`)
const TRAILING = new RegExp(`[${SPACE}]+$`)
const RUN = new RegExp(`[${SPACE}]+`)
// oxlint-disable-next-line no-control-regex -- the separators Python splits lines at
const LINE_END = /\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/

/** A letter, a digit or an underscore, in any alphabet: Python's `\w`, for a character class. */
export const WORD = String.raw`\p{L}\p{N}_`

export function trimEnd(text: string, characters?: string): string {
  if (characters === undefined) return text.replace(TRAILING, "")
  const kept = Array.from(text)
  while (kept.length > 0 && characters.includes(kept.at(-1) ?? "")) kept.pop()
  return kept.join("")
}

export function trimStart(text: string, characters?: string): string {
  if (characters === undefined) return text.replace(LEADING, "")
  const kept = Array.from(text)
  const first = kept.findIndex((character) => !characters.includes(character))
  return first < 0 ? "" : kept.slice(first).join("")
}

/** `str.strip`: spaces, or any of `characters`, off both ends. */
export function trim(text: string, characters?: string): string {
  return trimEnd(trimStart(text, characters), characters)
}

/** `str.split()`: the words, whatever is between them. */
export function words(text: string): string[] {
  const bare = trim(text)
  return bare ? bare.split(RUN) : []
}

/** The text on one line, one space between its words. */
export function flat(text: string): string {
  return words(text).join(" ")
}

/** `str.splitlines()`: an ending line break opens no empty line. */
export function lines(text: string): string[] {
  const found = text.split(LINE_END)
  if (found.at(-1) === "") found.pop()
  return found
}

/** How many characters, an emoji counting for one. */
export function length(text: string): number {
  return Array.from(text).length
}

/** The first characters of a text, an emoji counting for one. */
export function head(text: string, count: number): string {
  return Array.from(text).slice(0, count).join("")
}

/** `str.casefold()`, for the letters two spellings of a name really differ by. */
export function casefold(text: string): string {
  return text.toLowerCase().replaceAll("ß", "ss").replaceAll("ς", "σ")
}

/**
 * The text without its accents, its letters otherwise as they were. The variation
 * selectors an emoji is written with are not accents, whatever Unicode files them as.
 */
export function unaccented(text: string): string {
  return text.normalize("NFKD").replace(/(?![\ufe00-\ufe0f])\p{Mn}/gu, "")
}

/** What ASCII can say of a text: accents dropped, and with them every other alphabet. */
export function ascii(text: string): string {
  // oxlint-disable-next-line no-control-regex -- the whole of ASCII is the point
  return text.normalize("NFKD").replace(/[^\x00-\x7f]/g, "")
}

/** `round()`: a half goes to the even number, as every figure already written did. */
export function round(value: number): number {
  const low = Math.floor(value)
  const rest = value - low
  if (rest !== 0.5) return rest < 0.5 ? low : low + 1
  return low % 2 === 0 ? low : low + 1
}

/** `round(value, digits)`: the nearest decimal, a half that is exactly one going to the even digit. */
export function rounded(value: number, digits: number): number {
  const isHalf = Math.abs(value * 2 ** (digits + 1)) % 2 === 1
  return isHalf ? round(value * 10 ** digits) / 10 ** digits : Number(value.toFixed(digits))
}

/** `f"{value:.2f}"`. Two decimals are only ever halfway for an odd number of eighths. */
export function cents(value: number): string {
  const eighths = value * 8
  if (Number.isInteger(eighths) && eighths % 2 !== 0) return (round(value * 100) / 100).toFixed(2)
  return value.toFixed(2)
}

/** A value as text, nothing being an empty one. */
export function said(value: unknown): string {
  if (value === null || value === undefined || value === false || value === 0) return ""
  return String(value)
}
