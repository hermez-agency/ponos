/**
 * A value of the file, written as Python wrote it.
 *
 * Some settings read any value as text, and a refused one is quoted back. Both were
 * Python's `str` and `repr`: `[1, 2.0]` is a chat `"1,2.0"`, and the line somebody
 * searched the guide for is `web.port = 'eighty'`. TOML's whole numbers arrive here as
 * `bigint` — the only way to tell `12` from `12.0` once parsed.
 */

const ESCAPES = new Map([
  ["\\", "\\\\"],
  ["\n", "\\n"],
  ["\r", "\\r"],
  ["\t", "\\t"],
])

function quotedText(text: string): string {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'"
  const written = Array.from(text, (character) => {
    if (character === quote) return `\\${quote}`
    const escape = ESCAPES.get(character)
    if (escape) return escape
    if (character === " " || !/[\p{C}\p{Z}]/u.test(character)) return character
    const code = character.codePointAt(0) ?? 0
    const digits = code.toString(16)
    if (code < 0x100) return `\\x${digits.padStart(2, "0")}`
    return code < 0x10000 ? `\\u${digits.padStart(4, "0")}` : `\\U${digits.padStart(8, "0")}`
  })
  return quote + written.join("") + quote
}

/** `repr` of a float: always a point or an exponent, the exponent from 1e16 on. */
function decimal(value: number): string {
  if (Number.isNaN(value)) return "nan"
  if (!Number.isFinite(value)) return value > 0 ? "inf" : "-inf"
  if (value === 0) return Object.is(value, -0) ? "-0.0" : "0.0"
  const size = Math.abs(value)
  if (size >= 1e16 || size < 1e-4) {
    const [digits, exponent = "+0"] = value.toExponential().split("e")
    return `${digits}e${exponent.charAt(0)}${exponent.slice(1).padStart(2, "0")}`
  }
  const text = String(value)
  return text.includes(".") ? text : `${text}.0`
}

export function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date)
}

/** `repr(value)`. */
export function repr(value: unknown): string {
  if (typeof value === "string") return quotedText(value)
  if (typeof value === "boolean") return value ? "True" : "False"
  if (typeof value === "number") return decimal(value)
  if (value === null || value === undefined) return "None"
  if (Array.isArray(value)) return `[${value.map(repr).join(", ")}]`
  if (isTable(value)) {
    return `{${Object.entries(value)
      .map(([key, item]) => `${repr(key)}: ${repr(item)}`)
      .join(", ")}}`
  }
  // A date, as the file spells it: no setting is one, it is only ever quoted back.
  return value instanceof Date ? value.toISOString() : String(value)
}

/** `str(value)`. */
export function str(value: unknown): string {
  return typeof value === "string" ? value : repr(value)
}
