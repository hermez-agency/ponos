/** What a column holds as JSON, read without ever failing: a broken one is nothing. */

export function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** An object, null for anything else. */
export function record(text: string): Record<string, unknown> | null {
  const found = parsed(text)
  return typeof found === "object" && found !== null && !Array.isArray(found) ? { ...found } : null
}

/** A list, empty for anything else. */
export function list(text: string): unknown[] {
  const found = parsed(text)
  return Array.isArray(found) ? found : []
}
