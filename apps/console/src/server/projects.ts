/**
 * The projects: their list, their pages, and what is written on them — `web/projects.py`.
 *
 * A project is a page written by hand, so it is read the way a hand writes it — "Repository",
 * "repository", or the bare "github" — and written back under the name the page already
 * carries: a second column beside the one somebody filled in would change nothing anybody
 * can see.
 */

import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { join } from "node:path"

import { bare, Invalid, isProjectless, isSite, trim, Voice } from "@ponos/core"
import { expanded } from "@ponos/core/agent"
import { isShelved, type Page, projectKey, ProjectSettings, read, SHELVED, StoreError, type Writing } from "@ponos/db"

import { NotThere, Refusal, text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { shownPicture } from "./pictures.ts"
import { touching } from "./touches.ts"

/** The names a value is found under, the first being the one a page made here is given. */
export const COLUMNS = {
  repository: ["Repository", "repository", "github", "repo"],
  path: ["Path", "path"],
  description: ["Description", "description"],
  site: ["URL", "url", "Site", "site", "Website"],
} as const
export type ProjectColumn = keyof typeof COLUMNS

type Fields = Readonly<Record<string, unknown>>

/** The first of these columns the page fills in, as text. */
function first(page: Page, column: ProjectColumn): string {
  const values = COLUMNS[column].map((name) => read(page, name))
  return String(values.find((value) => value !== null && String(value) !== "") ?? "")
}

/** One project, as a list says it. One that names a repository or a folder is code. */
export function projectRow(page: Page) {
  const [repository, path] = [first(page, "repository"), first(page, "path")]
  return {
    id: bare(page.id),
    name: page.title || "(untitled project)",
    kind: repository || path ? "code" : "document",
    url: page.url,
    repository,
    path,
    description: first(page, "description"),
    site: first(page, "site"),
    cover: shownPicture(page, "cover"),
    icon: shownPicture(page, "icon"),
    ...(isShelved(page) && { shelved: true }),
    ...(isProjectless(page.id) && { builtin: true }),
  }
}

export type ProjectRow = ReturnType<typeof projectRow> & { configured: string; source: string }

/** Every project by name, each with the path its settings give it. None when the board does not read. */
export function projectRows({ board, pages }: PonosConsole): ProjectRow[] {
  let found: Page[]
  try {
    found = pages.query("projects")
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    return []
  }
  const settings = new ProjectSettings(board)
  const sorted = found
    .map((page) => ({ ...projectRow(page), configured: settings.path(page.id), source: "board" }))
    .map((row) => ({ row, by: row.name.toLowerCase() }))
    .toSorted((one, other) => (one.by < other.by ? -1 : Number(one.by > other.by)))
  return sorted.map(({ row }) => row)
}

export function projectList(console: PonosConsole) {
  return { projects: projectRows(console), workspace_root: console.config.runner.workspace_root }
}

export function projectNamed(console: PonosConsole, id: string): ProjectRow {
  const wanted = bare(id)
  const row = projectRows(console).find((one) => one.id === wanted)
  if (!row) throw new NotThere(`no project with id ${wanted}`)
  return row
}

/** What an asking of the daemon comes to, or `otherwise` when none runs. */
export async function orWithout<T>(otherwise: T, asked: () => Promise<T>): Promise<T> {
  try {
    return await asked()
  } catch (error) {
    if (error instanceof Refusal && error.status === 503) return otherwise
    throw error
  }
}

/**
 * Where the clone is: what the project declares, when a repository is there, else the one
 * clone of its repository under the workspace, which the daemon looks for.
 */
async function located({ daemon, machine }: PonosConsole, row: ProjectRow): Promise<string> {
  for (const given of [row.configured, row.path]) {
    const place = given && expanded(given, machine.home)
    if (place && existsSync(join(place, ".git"))) return place
  }
  const { repository } = row
  return repository ? orWithout("", () => daemon.locate({ github: repository })) : ""
}

/** A short name for a text, to tell whether it is still the one that was read. */
const digest = (said: string) => createHash("sha1").update(trim(said)).digest("hex").slice(0, 16)

/** One project, as the list says it, plus its brief and where its clone is. */
export async function projectView(console: PonosConsole, id: string) {
  const row = projectNamed(console, id)
  const content = console.pages.text(row.id)
  return { ...row, located: await located(console, row), content, version: digest(content) }
}

/** The brief as the editor opens it. `version` comes back as `base` when it is saved. */
export function projectBrief({ pages }: PonosConsole, id: string) {
  const content = pages.text(id)
  return { content, version: digest(content), losses: {} }
}

export const spoken = (value: unknown): string => text(value).split(/\s+/).filter(Boolean).join(" ")

/** The name of the column this page already carries for it, however its case was typed. */
function columnOf(page: Page, column: ProjectColumn): string {
  const carried = Object.keys(page.properties)
  const found = COLUMNS[column].map((name) => carried.find((one) => one.toLowerCase() === name.toLowerCase()))
  return found.find((name) => name !== undefined) ?? COLUMNS[column][0]
}

/** What was sent, as the page's columns: refused whole when any of it is wrong. */
function written(page: Page, given: Fields, voice: Voice): Record<string, Writing> {
  const { kind } = given
  const values: Record<string, Writing> = {}
  const write = (column: ProjectColumn, value: string) => {
    values[columnOf(page, column)] = value
  }
  const where = ["repository", "path"] as const
  if (isProjectless(page.id) && (kind === "code" || where.some((key) => trim(text(given[key]))))) {
    throw new Invalid(voice.say("projectless-no-repository"))
  }
  for (const key of where) if (key in given) write(key, text(given[key]))
  if (kind === "document") for (const key of where) write(key, "")
  if (kind === "code" && !where.some((key) => (key in given ? trim(text(given[key])) : first(page, key)))) {
    throw new Invalid(voice.say("project-needs-repository"))
  }
  if ("description" in given) write("description", spoken(given["description"]))
  if ("site" in given) {
    const site = trim(text(given["site"]))
    if (site && !isSite(site)) throw new Invalid(voice.say("project-site-invalid", { given: site }))
    write("site", site)
  }
  const name = trim(text(given["name"]))
  if (name) values["Name"] = name
  if ("shelved" in given) {
    // Another word from the trash; and the tickets without a project go to this one.
    if (isProjectless(page.id) && given["shelved"]) throw new Invalid(voice.say("projectless-not-shelved"))
    values[SHELVED] = Boolean(given["shelved"])
  }
  return values
}

/**
 * Change one project's page: its name, its sentence, its site, its repository, its folder,
 * its brief, whether it is put away. A type is no column: "document" empties the repository
 * and the folder, "code" is refused with neither. A brief written over another than the one
 * it was opened from (`base`) is refused.
 */
export function saveProject(console: PonosConsole, id: string, given: Fields) {
  return touching(console, { kind: "project", action: "modified", id }, () => saved(console, id, given))
}

async function saved(console: PonosConsole, id: string, given: Fields) {
  const { config, hub, pages } = console
  const values = written(pages.page(id), given, new Voice(config.runner.language))
  const rewritten = "content" in given
  if (Object.keys(values).length === 0 && !rewritten) throw new Invalid("nothing to change")
  if (rewritten && "base" in given && digest(pages.text(id)) !== given["base"]) {
    throw new Refusal(409, "this brief changed in the board since it was opened")
  }
  pages.update(id, values)
  if (rewritten) pages.replace(id, text(given["content"]))
  hub.publish("projects", { saved: id })
  return projectView(console, id)
}

/** The project's name for what is kept beside its settings, "" for one the board does not have. */
export function nameKept(console: PonosConsole, id: string): string {
  return projectRows(console).find((row) => row.id === projectKey(id))?.name ?? ""
}
