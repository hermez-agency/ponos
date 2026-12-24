/**
 * « Sans projet »: the project of a ticket that has none, and a project named rather
 * than pointed at — `projectless.py`.
 *
 * A ticket written with a project's **name** where its identifier belongs used to be
 * kept as written, and blocked at its first pass on « no such page ». So the name is
 * read here, once, for every door at once: `resolveProject` takes a name (whatever
 * its case and accents) or an identifier, keeps the identifier, and refuses a name
 * nobody has with the list of those that exist.
 *
 * A ticket written with **no project at all** has one: a page of the projects
 * collection under a fixed identifier, which never has a repository and cannot be
 * deleted. Making that page, and renaming it, is the database's to do (PON-870).
 */

import { bare } from "./ids.ts"
import type { Language } from "./said.ts"
import { casefold, flat, said, trim, unaccented } from "./text.ts"
import { understood } from "./voice.ts"

/** Thirty-two hexadecimal characters, as every page id: read like any other. */
export const PROJECTLESS_ID = "00000000000000000000000000000001"

export const PROJECTLESS_NAMES: Record<Language, string> = { en: "Unknown", fr: "Sans projet" }

/** A project's page, as a name is looked for among them. */
export interface NamedPage {
  id: string
  title: string
}

/** A project named that no page answers to, and the names that do. */
export class UnknownProject extends Error {
  readonly given: string
  readonly known: readonly string[]

  constructor(message: string, given: string, known: readonly string[]) {
    super(message)
    this.name = "UnknownProject"
    this.given = given
    this.known = known
  }
}

/** What the page is called in that language. */
export function projectlessName(language: unknown): string {
  return PROJECTLESS_NAMES[understood(language)]
}

/** Whether a page id is « Sans projet »'s. */
export function isProjectless(pageId: string | null | undefined): boolean {
  return bare(pageId).toLowerCase() === PROJECTLESS_ID
}

/** Thirty-two hexadecimal characters, dashes left aside: a page id, not a name. */
export function isIdentifier(value: string | null | undefined): boolean {
  return /^[0-9a-f]{32}$/i.test(bare(value))
}

/**
 * A name as two spellings of it compare: no case, no accents, single spaces. And one
 * apostrophe: a phone types "’" where a keyboard types "'".
 */
export function foldName(text: unknown): string {
  return casefold(unaccented(flat(said(text).replace(/[’‘]/g, "'"))))
}

/** The one project a relation names, whatever shape the caller wrote it in. */
export function firstProject(value: unknown): string {
  const related: unknown[] = Array.isArray(value) ? value : [value]
  return related.map((one) => trim(said(one))).find(Boolean) ?? ""
}

/** The id of the page a name or an id designates, "" when none. */
export function matchProject(given: string, pages: Iterable<NamedPage>): string {
  const wanted = foldName(given)
  if (!wanted) return ""
  if (Object.values(PROJECTLESS_NAMES).some((name) => foldName(name) === wanted)) return PROJECTLESS_ID
  for (const { id, title } of pages) {
    if (foldName(title) === wanted || bare(id).toLowerCase() === bare(given).toLowerCase()) return bare(id)
  }
  return ""
}

/**
 * The identifier a ticket keeps for the project it was given.
 *
 * Nothing is « Sans projet ». An identifier is kept as it is, even one no page
 * answers to any more: a project deleted since is the deletion's to deal with, not a
 * reason to refuse every later write of the ticket. A name nobody has throws
 * `UnknownProject`, said by `refusal` when the caller has words for it. `pages` is
 * only asked when a name has to be read.
 */
export function resolveProject(
  given: unknown,
  pages: () => Iterable<NamedPage>,
  refusal?: (given: string, known: readonly string[]) => string,
): string {
  const text = firstProject(given)
  if (!text) return PROJECTLESS_ID
  if (isIdentifier(text)) return bare(text)
  const listed = Array.from(pages())
  const found = matchProject(text, listed)
  if (found) return found
  const known = listed.filter((page) => !isProjectless(page.id)).map((page) => page.title)
  throw new UnknownProject(
    refusal?.(text, known) ??
      `unknown project: ${text} — projects available: ${known.join(", ") || "—"}`,
    text,
    known,
  )
}
