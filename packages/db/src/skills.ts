/**
 * The skills Ponos gives to its sessions, kept in `ponos.db` — `skills.py`.
 *
 * In the database rather than in a folder: a few small files, written by the console and read
 * by the runner, in the same transaction as the row that describes them, and with no folder
 * name to check against a `..`. The `SKILL.md` is a file like the others; the row's name and
 * description are only its copy, for the list.
 */

import { posix } from "node:path"

import { trim } from "@ponos/core"
import { and, count, eq, ne } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { quietly } from "./errors.ts"
import { list } from "./json.ts"
import { projectKey } from "./project-settings.ts"
import { skillFiles, skills } from "./schema.ts"
import {
  ARCHIVE_LIMITS,
  checkedFiles,
  checkSize,
  composeSkill,
  readSkill,
  SKILL_MAIN,
  skillDescription,
  type SkillFiles,
  skillName,
  skillOf,
  skillPath,
  SkillRefused,
} from "./skill-file.ts"
import { NotAnArchive, zipEntries } from "./zip.ts"

export class NoSuchSkill extends Error {
  constructor(message = "cette skill n'existe plus") {
    super(message)
  }
}

/** A scope as the console sends it: every session, or a project, or several. */
export type SkillScope = string | readonly string[] | null

function scopeOf(scope: SkillScope): string[] {
  if (scope === null || scope === "" || scope === "global") return []
  const given = typeof scope === "string" ? [scope] : scope
  return [...new Set(given.filter((one) => trim(one)).map((one) => projectKey(trim(one))))].toSorted()
}

function shown(row: typeof skills.$inferSelect, files: number) {
  return { ...row, scope: list(row.scope).map(String), files }
}
export type Skill = ReturnType<typeof shown>

export interface NewSkill {
  name: string
  description: string
  body: string
  scope?: SkillScope
  enabled?: boolean
  /** What goes beside it; a `SKILL.md` among them gives the rest of the frontmatter. */
  files?: SkillFiles
}

/** Whether a skill is for that project: on, and for all or for it. */
export function skillApplies({ enabled, scope }: Pick<Skill, "enabled" | "scope">, project: string): boolean {
  return enabled && (scope.length === 0 || scope.includes(projectKey(project)))
}

export class Skills {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  /** By name, each with how many files go beside its `SKILL.md`. */
  listing(): Skill[] {
    return quietly([], () =>
      this.#board.read((orm) => {
        const beside = orm
          .select({ skill: skillFiles.skill, files: count() })
          .from(skillFiles)
          .where(ne(skillFiles.path, SKILL_MAIN))
          .groupBy(skillFiles.skill)
          .all()
        const counts = new Map(beside.map(({ skill, files }) => [skill, files]))
        const rows = orm.select().from(skills).orderBy(skills.name).all()
        return rows.map((row) => shown(row, counts.get(row.id) ?? 0))
      }),
    )
  }

  get(id: number) {
    return this.#board.read((orm) => {
      const row = orm.select().from(skills).where(eq(skills.id, id)).get()
      if (!row) throw new NoSuchSkill()
      const files = this.files(id)
      const markdown = Buffer.from(files.get(SKILL_MAIN) ?? []).toString()
      files.delete(SKILL_MAIN)
      const attached = Array.from(files, ([path, content]) => ({ path, size: content.length }))
      return { ...shown(row, attached.length), markdown, body: readSkill(markdown).body, attached }
    })
  }

  /** Every file of a skill, the `SKILL.md` with them. */
  files(id: number): Map<string, Uint8Array> {
    const rows = this.#board.read((orm) =>
      orm.select().from(skillFiles).where(eq(skillFiles.skill, id)).orderBy(skillFiles.path).all(),
    )
    return new Map(rows.map(({ path, content }) => [path, content]))
  }

  readFile(id: number, path: string): Uint8Array {
    const found = this.files(id).get(skillPath(path))
    if (!found) throw new NoSuchSkill("ce fichier n'existe plus")
    return found
  }

  #write(orm: Orm, skill: number, files: SkillFiles): void {
    for (const [path, bytes] of files) {
      const content = Buffer.from(bytes)
      const target = [skillFiles.skill, skillFiles.path]
      orm.insert(skillFiles).values({ skill, path, content }).onConflictDoUpdate({ target, set: { content } }).run()
    }
    checkSize(Array.from(this.files(skill).values(), (content) => content.length))
  }

  #free(orm: Orm, name: string, but = 0): void {
    const taken = orm.select().from(skills).where(and(eq(skills.name, name), ne(skills.id, but))).get()
    if (taken) throw new SkillRefused(`une skill s'appelle déjà « ${name} »`)
  }

  create({ enabled = true, scope = null, files = new Map(), ...given }: NewSkill) {
    const [name, description] = [skillName(given.name), skillDescription(given.description)]
    const beside = checkedFiles(files)
    const main = Buffer.from(beside.get(SKILL_MAIN) ?? []).toString()
    beside.set(SKILL_MAIN, Buffer.from(composeSkill(main, { name, description, body: given.body })))
    const now = stamp()
    return this.#board.write((orm) => {
      this.#free(orm, name)
      const row = { name, description, enabled, scope: JSON.stringify(scopeOf(scope)), created: now, updated: now }
      const { id } = orm.insert(skills).values(row).returning().get()
      this.#write(orm, id, beside)
      return this.get(id)
    })
  }

  /** Change what is given. */
  update(id: number, changes: Partial<Omit<NewSkill, "files">>) {
    return this.#board.write((orm) => {
      const current = this.get(id)
      const name = changes.name === undefined ? current.name : skillName(changes.name)
      const description = skillDescription(changes.description ?? current.description)
      this.#free(orm, name, id)
      const markdown = composeSkill(current.markdown, { name, description, body: changes.body ?? current.body })
      const scope = JSON.stringify(changes.scope === undefined ? current.scope : scopeOf(changes.scope))
      const enabled = changes.enabled ?? current.enabled
      orm.update(skills).set({ name, description, enabled, scope, updated: stamp() }).where(eq(skills.id, id)).run()
      this.#write(orm, id, new Map([[SKILL_MAIN, Buffer.from(markdown)]]))
      return this.get(id)
    })
  }

  delete(id: number): void {
    this.#board.write((orm) => {
      orm.delete(skillFiles).where(eq(skillFiles.skill, id)).run()
      orm.delete(skills).where(eq(skills.id, id)).run()
    })
  }

  /** A file beside the `SKILL.md`, made or replaced. */
  putFile(id: number, path: string, content: Uint8Array) {
    const files = checkedFiles(new Map([[path, content]]))
    if (files.has(SKILL_MAIN)) {
      throw new SkillRefused("le SKILL.md se modifie dans l'éditeur, pas comme un fichier joint")
    }
    return this.#touched(id, (orm) => this.#write(orm, id, files))
  }

  removeFile(id: number, path: string) {
    const clean = skillPath(path)
    if (clean === SKILL_MAIN) throw new SkillRefused("le SKILL.md ne se retire pas : supprimez la skill")
    return this.#touched(id, (orm) => {
      orm.delete(skillFiles).where(and(eq(skillFiles.skill, id), eq(skillFiles.path, clean))).run()
    })
  }

  #touched(id: number, work: (orm: Orm) => void) {
    return this.#board.write((orm) => {
      this.get(id)
      work(orm)
      orm.update(skills).set({ updated: stamp() }).where(eq(skills.id, id)).run()
      return this.get(id)
    })
  }

  /** A skill out of a folder. One of the same name is refused, never overwritten. */
  importFiles(files: SkillFiles, scope: SkillScope = null) {
    return this.create({ ...skillOf(files), scope })
  }

  /** A skill out of a `.zip`. */
  importArchive(data: Uint8Array, scope: SkillScope = null) {
    const files = new Map<string, Uint8Array>()
    try {
      const entries = zipEntries(data)
      const bytes = entries.reduce((total, { size }) => total + size, 0)
      if (entries.length > ARCHIVE_LIMITS.files || bytes > ARCHIVE_LIMITS.bytes) {
        throw new SkillRefused("cette archive est trop grosse pour une skill")
      }
      for (const { name, size, read } of entries) {
        if (name.startsWith("__MACOSX/") || posix.basename(name) === ".DS_Store") continue
        if (size > ARCHIVE_LIMITS.file) {
          throw new SkillRefused(`« ${name} » dépasse ${ARCHIVE_LIMITS.file / 1_000_000} Mo`)
        }
        files.set(name, read())
      }
    } catch (error) {
      if (error instanceof NotAnArchive) throw new SkillRefused("ce n'est pas une archive .zip", { cause: error })
      throw error
    }
    return this.importFiles(files, scope)
  }
}
