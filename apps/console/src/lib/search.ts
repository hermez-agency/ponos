/* The query string, handed back exactly as it was written.
 *
 * TanStack reparses the search into an object and writes it back out before
 * anybody reads `searchStr`. Its default writer would turn
 * `view=console/tickets/list` into `view=console%2Ftickets%2Flist` — and
 * react-resource-view says which menu entry is lit by comparing the address to
 * the links it built, character for character. So the string the object was
 * read from is kept beside it and is what goes back out — and an object the
 * router built itself is written the way the package writes, slashes left as
 * slashes. */
const written = new WeakMap<object, string>()

export function parseSearch(searchStr: string): Record<string, string> {
  const search = Object.fromEntries(new URLSearchParams(searchStr))
  written.set(search, !searchStr || searchStr.startsWith("?") ? searchStr : `?${searchStr}`)
  return search
}

export function stringifySearch(search: Record<string, unknown>): string {
  const kept = written.get(search)
  if (kept !== undefined) return kept
  const query = Object.entries(search)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value)).replace(/%2F/gi, "/")}`)
    .join("&")
  return query ? `?${query}` : ""
}
