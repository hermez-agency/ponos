/**
 * A path against the globs of a `.ponos.toml` — `generated._pattern`. A file of its own, for
 * the guards' hook: it starts at every tool call and loads nothing it does not need.
 */

const TOKENS = /\*\*\/|\*\*|\*|\?|[^*?]+/g

/** Whether `name` is what `glob` says, whole: `**` crosses folders, `*` and `?` do not. */
export function matches(glob: string, name: string): boolean {
  const pattern = glob.replaceAll(TOKENS, (token) => {
    if (token === "**/") return String.raw`(?:[^\n]*/)?`
    if (token === "**") return String.raw`[^\n]*`
    if (token === "*") return "[^/]*"
    return token === "?" ? "[^/]" : token.replaceAll(/[\\^$.+()[\]{}|]/g, String.raw`\$&`)
  })
  return new RegExp(`^${pattern}$`, "u").test(name)
}
