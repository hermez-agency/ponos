/** The address, with these parameters changed — an empty one taken out. */
export function addressWith(pathname: string, searchStr: string, changes: Record<string, string>): string {
  const kept = searchStr
    .replace(/^\?/, "")
    .split("&")
    .filter((part) => part && !(part.split("=")[0] in changes))
  const added = Object.entries(changes)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
  return `${pathname}?${[...kept, ...added].join("&")}`
}
