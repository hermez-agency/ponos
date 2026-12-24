/**
 * The patterns of `[guards] commands`, read as Python's `re` reads them.
 *
 * They were written for it, in files Ponos does not own, and the two languages part exactly
 * where a rule would silently stop refusing: `(?i)` is no pattern to JavaScript, its `$` does
 * not see past a last line break, its `\b` knows no accent. So a pattern is rewritten rather
 * than handed over.
 */

const WORD = String.raw`\p{L}\p{N}_`
const [START, END] = ["(?<![^])", "(?![^])"]
const EDGE = `(?<=[${WORD}])(?![${WORD}])|(?<![${WORD}])(?=[${WORD}])`
const INSIDE = `(?<=[${WORD}])(?=[${WORD}])|(?<![${WORD}])(?![${WORD}])`

/** What an escape is written as, out of a character class. */
const ESCAPES: Readonly<Record<string, string>> = {
  A: START,
  Z: END,
  B: `(?:${INSIDE})`,
  D: String.raw`\P{Nd}`,
  W: `[^${WORD}]`,
  a: String.raw`\x07`,
  b: `(?:${EDGE})`,
  d: String.raw`\p{Nd}`,
  w: `[${WORD}]`,
}
/** The same, in one. */
const ESCAPES_IN_CLASS: Readonly<Record<string, string>> = {
  D: String.raw`\P{Nd}`,
  W: String.raw`\W`,
  a: String.raw`\x07`,
  b: String.raw`\x08`,
  d: String.raw`\p{Nd}`,
  w: WORD,
}

const TOKENS = [
  String.raw`\\[^]`,
  String.raw`\[\^?\]?(?:\\[^]|[^\]\\])*\]`,
  String.raw`\(\?#[^)]*\)`,
  String.raw`\(\?P=\w+\)`,
  String.raw`\(\?P<`,
  String.raw`\(\?>`,
  String.raw`(?:[*+?]|\{\d*,?\d*\})\+`,
  String.raw`\{(?:\d+(?:,\d*)?|,\d+)\}`,
  "[.^$\\]{}]",
].join("|")
/** What `(?x)` lets a pattern hold for its reader alone. */
const ASIDE = String.raw`\s+|#[^\n]*`

function escape(character: string, inClass: boolean): string {
  const known = (inClass ? ESCAPES_IN_CLASS : ESCAPES)[character]
  if (known) return known
  if (/[\dfnrtvxusS]/.test(character)) return `\\${character}`
  if (/[a-z]/i.test(character)) throw new SyntaxError(`no such escape: \\${character}`)
  return /[\\^$.*+?()[\]{}|/]/.test(character) || (inClass && character === "-") ? `\\${character}` : character
}

/** A quantifier, its lower bound said and its possessive sign gone: it refuses no less. */
function quantifier(token: string): string {
  return token.replace(/(?<=.)\+$/, "").replace("{,", "{0,")
}

function characterClass(token: string): string {
  const [, open = "", first = "", body = ""] = /^(\[\^?)(\]?)([^]*)\]$/.exec(token) ?? []
  const written = body.replaceAll(/\\([^])/g, (_, character: string) => escape(character, true))
  return `${open}${first && String.raw`\]`}${written}]`
}

function rewritten(token: string, flags: string): string {
  if (token.startsWith("\\")) return escape(token.slice(1), false)
  if (token.startsWith("[")) return characterClass(token)
  if (token.startsWith("(?#") || /^[\s#]/.test(token)) return ""
  if (token === "(?P<") return "(?<"
  if (token.startsWith("(?P=")) return `\\k<${token.slice(4, -1)}>`
  if (token === "(?>") return "(?:"
  if (token === ".") return flags.includes("s") ? "[^]" : String.raw`[^\n]`
  if (token === "^") return flags.includes("m") ? String.raw`(?<![^\n])` : START
  if (token === "$") return flags.includes("m") ? String.raw`(?![^\n])` : String.raw`(?=\n?(?![^]))`
  return /^[\]{}]$/.test(token) ? `\\${token}` : quantifier(token)
}

/** The Python pattern as a `RegExp`; throws a `SyntaxError` for what is none. */
export function pythonPattern(source: string): RegExp {
  const [opening = "", flags = ""] = /^\(\?([aimsux]+)\)/.exec(source) ?? []
  const tokens = new RegExp(flags.includes("x") ? `${ASIDE}|${TOKENS}` : TOKENS, "g")
  const pattern = source.slice(opening.length).replaceAll(tokens, (token) => rewritten(token, flags))
  return new RegExp(pattern, flags.includes("i") ? "iu" : "u")
}

/** Whether a rule's pattern is in the command; one that is no pattern stands for its own words. */
export function hits(pattern: string, command: string): boolean {
  try {
    return pythonPattern(pattern).test(command)
  } catch {
    return command.includes(pattern)
  }
}
