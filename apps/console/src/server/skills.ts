/**
 * The skills Ponos gives its sessions, as the page lists and writes them — the skills of
 * `web/configuration.py`.
 *
 * The repositories' own are shown beside, read only: one of the same name wins over ours, and
 * the page says so. Only the daemon knows where a project is cloned; without one, none is shown.
 */

import { ARCHIVE_LIMITS, projectKey, type SkillFiles, SkillRefused, Skills } from "@ponos/db"

import { text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { orWithout, projectRows } from "./projects.ts"

type Fields = Readonly<Record<string, unknown>>

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

function bytes(data: unknown, refusal: string): Uint8Array {
  if (typeof data !== "string" || !BASE64.test(data)) throw new SkillRefused(refusal)
  return Buffer.from(data, "base64")
}

/** `[{path, data}]`, data in base64. */
function filesOf(given: unknown): SkillFiles {
  if (!Array.isArray(given)) throw new SkillRefused("des fichiers : une liste de {path, data}")
  const refusal = "un fichier envoyé est illisible"
  return new Map(
    given.map((one: { path?: unknown; data?: unknown } | null) => {
      if (typeof one !== "object" || one?.path === undefined) throw new SkillRefused(refusal)
      return [text(one.path), bytes(one.data, refusal)]
    }),
  )
}

function scopeOf(given: unknown): string | string[] | null {
  if (given === undefined || given === null || typeof given === "string") return given ?? null
  if (Array.isArray(given)) return given.map(text)
  throw new SkillRefused("la portée d'une skill est « toutes les sessions » ou des projets")
}

export async function skillsView(console: PonosConsole) {
  const rows = projectRows(console)
  const named = new Map(rows.map((row) => [projectKey(row.id), row]))
  const code = rows.filter(({ kind }) => kind === "code")
  const declared = code.map(({ id, configured, path, repository }) => ({ id, path: configured || path, github: repository }))
  const found = await orWithout([], () => console.daemon.repositorySkills(declared))
  const repositories = found.flatMap(({ project, root, skills }) => {
    const { name: project_name = "", repository = "" } = named.get(projectKey(project)) ?? {}
    return skills.map(({ name, description }) => ({ name, description, project, project_name, repository: repository || root }))
  })
  const skills = new Skills(console.board).listing().map((skill) => {
    const { name, scope } = skill
    const twins = repositories.filter((one) => one.name === name && (scope.length === 0 || scope.includes(projectKey(one.project))))
    return {
      ...skill,
      scope_names: scope.map((key) => named.get(key)?.name ?? key),
      conflicts: twins.map(({ project, project_name }) => ({ project, project_name })),
    }
  })
  return { skills, repositories, file_limit: ARCHIVE_LIMITS.file }
}

/** Something written, and every open page told. */
function kept<Written extends { id: number }>({ hub }: PonosConsole, written: Written): Written {
  hub.publish("skills", { id: written.id })
  return written
}

export function addSkill(console: PonosConsole, given: Fields) {
  const [name, description, body] = [text(given["name"]), text(given["description"]), text(given["body"])]
  const skill = { name, description, body, scope: scopeOf(given["scope"]), enabled: given["enabled"] !== false }
  return kept(console, new Skills(console.board).create(skill))
}

export function changeSkill(console: PonosConsole, id: number, given: Fields) {
  const words = (["name", "description", "body"] as const).filter((key) => typeof given[key] === "string")
  const { enabled } = given
  const changes = {
    ...Object.fromEntries(words.map((key) => [key, text(given[key])])),
    ...("scope" in given && { scope: scopeOf(given["scope"]) }),
    ...(typeof enabled === "boolean" && { enabled }),
  }
  return kept(console, new Skills(console.board).update(id, changes))
}

export function deleteSkill(console: PonosConsole, id: number): { ok: true } {
  new Skills(console.board).delete(id)
  kept(console, { id })
  return { ok: true }
}

export function attachToSkill(console: PonosConsole, id: number, given: Fields) {
  const skills = new Skills(console.board)
  for (const [path, content] of filesOf(given["files"])) skills.putFile(id, path, content)
  return kept(console, skills.get(id))
}

export function detachFromSkill(console: PonosConsole, id: number, path: string) {
  return kept(console, new Skills(console.board).removeFile(id, path))
}

/** One read from a folder (`files`) or from a `.zip` (`archive`, in base64). */
export function importSkill(console: PonosConsole, given: Fields) {
  const [skills, scope, archive] = [new Skills(console.board), scopeOf(given["scope"]), given["archive"]]
  if (typeof archive !== "string") return kept(console, skills.importFiles(filesOf(given["files"]), scope))
  return kept(console, skills.importArchive(bytes(archive, "l'archive envoyée est illisible"), scope))
}
