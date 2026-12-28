/* A ticket's title as its card says it: without the name of its project, which
 * the card's header says right above.
 *
 * A ticket created now is written without it (`naming.unprefixed`, in the
 * runner). The ones from before keep it in `ponos.db`, and so do a recurrence's,
 * whose title is what ties them to it: only the card hides it. The rule is
 * written twice, and `packages/core/test/titles.json` holds both to the same answers. */

// A space has to follow: « Ponos-desktop » and « ponos://open » are words.
const SEPARATOR = /^\s*[—–:-]\s+(?=\S)/

export function unprefixed(title: string, project?: string): string {
  const name = (project ?? "").trim()
  if (!name || title.slice(0, name.length).toLowerCase() !== name.toLowerCase()) return title
  const rest = title.slice(name.length)
  const found = SEPARATOR.exec(rest)
  return found ? rest.slice(found[0].length) : title
}
