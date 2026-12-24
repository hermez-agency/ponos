/**
 * A skill as Claude Code reads one: a folder with a `SKILL.md` whose frontmatter names it —
 * the reading half of `skills.py`. What is refused is said in the console, in French as the
 * Python says it.
 */

import { posix } from "node:path"

import { flat, trim, trimEnd } from "@ponos/core"

import { parsed } from "./json.ts"

export const SKILL_MAIN = "SKILL.md"
/** In a folder Ponos put down, and nowhere else: what tells it from the repository's own. */
export const SKILL_MARKER = ".ponos-skill"

const FILE_LIMIT = 1_000_000
const SKILL_LIMIT = 5_000_000
const FILES_LIMIT = 100

/** A skill, or a file of one, that is not taken. */
export class SkillRefused extends Error {}

export type SkillFiles = ReadonlyMap<string, Uint8Array>

/** The lines of the frontmatter, none without one, and the body. */
function cut(markdown: string): { head: string[]; body: string } {
  const text = markdown.replaceAll("\r\n", "\n")
  const all = text.split("\n")
  const end = all.findIndex((line, index) => index > 0 && trimEnd(line) === "---")
  if (all[0] !== "---" || end < 0) return { head: [], body: text }
  return { head: all.slice(1, end), body: all.slice(end + 1).join("\n").replace(/^\n+/, "") }
}

const KEY = /^([A-Za-z][\p{L}\p{N}_-]*)\s*:\s*(.*)$/u
const BLOCK = [">", "|", ">-", "|-", ">+", "|+"]

function unquoted(value: string): string {
  if (value.length < 2 || value.at(0) !== value.at(-1)) return value
  if (value.startsWith('"')) {
    const read = parsed(value)
    return read === undefined ? value.slice(1, -1) : String(read)
  }
  return value.startsWith("'") ? value.slice(1, -1).replaceAll("''", "'") : value
}

/** The first-level keys of a frontmatter, `key: value` with its indented lines. */
function fields(head: readonly string[]): Map<string, string> {
  const found = new Map<string, string[]>()
  let parts: string[] | undefined
  for (const line of head) {
    const [, key = "", value = ""] = KEY.exec(line) ?? []
    if (key) found.set(key, (parts = BLOCK.includes(trim(value)) ? [] : [trim(value)]))
    else parts?.push(trim(line))
  }
  return new Map([...found].map(([key, said]) => [key, unquoted(trim(said.filter(Boolean).join(" ")))]))
}

export interface SkillText {
  name: string
  description: string
  body: string
}

export function readSkill(markdown: string): SkillText {
  const { head, body } = cut(markdown)
  const found = fields(head)
  return { name: found.get("name") ?? "", description: found.get("description") ?? "", body }
}

/** The `SKILL.md` with that name, description and body, the rest of its frontmatter kept. */
export function composeSkill(markdown: string, { name, description, body }: SkillText): string {
  let skipping = false
  const kept = cut(markdown).head.filter((line) => {
    const [, key] = KEY.exec(line) ?? []
    if (key) skipping = key === "name" || key === "description"
    return !skipping
  })
  const head = [`name: ${name}`, `description: ${JSON.stringify(flat(description))}`, ...kept]
  return `---\n${head.join("\n")}\n---\n\n${trim(body, "\n")}\n`
}

/** A path relative to the skill's folder, safe to write: never `..`, absolute nor git's. */
export function skillPath(path: string): string {
  const spelled = path.replaceAll("\\", "/")
  const parts = spelled.split("/").filter((part) => part !== "" && part !== ".")
  if (spelled.startsWith("/") || parts.length === 0 || parts.includes("..") || parts.includes(".git")) {
    throw new SkillRefused(`« ${path} » n'est pas un chemin de la skill`)
  }
  if (parts.at(-1) === SKILL_MARKER) throw new SkillRefused(`« ${SKILL_MARKER} » est réservé à Ponos`)
  return parts.join("/")
}

export function skillName(given: string): string {
  const name = trim(given)
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
    throw new SkillRefused("le nom d'une skill est en minuscules, chiffres et tirets (64 caractères au plus)")
  }
  return name
}

export function skillDescription(given: string): string {
  const description = flat(given)
  if (!description) {
    throw new SkillRefused("une skill dit à quoi elle sert : sa description ne peut pas être vide")
  }
  return description
}

export function checkedFiles(files: SkillFiles): Map<string, Uint8Array> {
  return new Map(
    Array.from(files, ([path, content]) => {
      if (content.length > FILE_LIMIT) throw new SkillRefused(`« ${path} » dépasse ${FILE_LIMIT / 1_000_000} Mo`)
      return [skillPath(path), content]
    }),
  )
}

export function checkSize(sizes: readonly number[]): void {
  if (sizes.length <= FILES_LIMIT && sizes.reduce((total, size) => total + size, 0) <= SKILL_LIMIT) return
  throw new SkillRefused(
    `une skill tient dans ${FILES_LIMIT} fichiers et ${SKILL_LIMIT / 1_000_000} Mo au plus`,
  )
}

/** What an archive may unfold to before it is even opened. */
export const ARCHIVE_LIMITS = { files: FILES_LIMIT * 4, bytes: SKILL_LIMIT * 4, file: FILE_LIMIT }

const depth = (path: string): number => path.split("/").length

/**
 * A skill out of a folder: the shallowest `SKILL.md` says where it starts, so that the folder
 * chosen may be the skill or the one that holds it. Its name is the frontmatter's, else its
 * folder's.
 */
export function skillOf(given: SkillFiles): SkillText & { files: Map<string, Uint8Array> } {
  const files = new Map(Array.from(given, ([path, content]) => [skillPath(path), content]))
  const main = [...files.keys()]
    .filter((path) => posix.basename(path) === SKILL_MAIN)
    .reduce((top, path) => (!top || depth(path) < depth(top) ? path : top), "")
  if (!main) throw new SkillRefused(`il n'y a pas de ${SKILL_MAIN} dans ce dossier`)
  const root = main.slice(0, -SKILL_MAIN.length)
  const inside = new Map(
    Array.from(files)
      .filter(([path]) => path.startsWith(root))
      .map(([path, content]) => [path.slice(root.length), content]),
  )
  const read = readSkill(Buffer.from(inside.get(SKILL_MAIN) ?? []).toString())
  const name = read.name || posix.basename(root)
  if (!name) throw new SkillRefused("cette skill n'a pas de nom : ajoutez `name:` à son frontmatter")
  if (!read.description) {
    throw new SkillRefused("cette skill n'a pas de description : ajoutez `description:` au frontmatter")
  }
  return { ...read, name, files: inside }
}
