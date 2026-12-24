/**
 * The skills Ponos gives a session, put where Claude Code looks for them: its worktree — the
 * disk half of `skills.py`.
 *
 * **What the repository brings wins**: a folder of that name without our marker is its own, and
 * is not touched. Ours ignores itself, so that a `git add -A` never commits it.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { readSkill, SKILL_MAIN, SKILL_MARKER, skillApplies, skillPath, type Skills } from "@ponos/db"

import { isFolder } from "./files.ts"

const FOLDER = join(".claude", "skills")

function entries(folder: string): string[] {
  try {
    return readdirSync(folder).toSorted()
  } catch {
    return []
  }
}

export interface RepositorySkill {
  /** Its folder's. */
  name: string
  title: string
  description: string
}

/** The skills a repository brings. */
export function skillsInRepository(root: string): RepositorySkill[] {
  const folder = join(root, FOLDER)
  return entries(folder).flatMap((name) => {
    try {
      const { name: title, description } = readSkill(readFileSync(join(folder, name, SKILL_MAIN), "utf8"))
      return [{ name, title: title || name, description }]
    } catch {
      return []
    }
  })
}

export interface Placed {
  placed: string[]
  /** The repository has one of that name. */
  keptFromRepository: string[]
}

const isOurs = (folder: string): boolean => existsSync(join(folder, SKILL_MARKER))

/** Put the skills of that project in its worktree; one of ours it no longer gets is taken away. */
export function installSkills(skills: Skills, worktree: string, project: string): Placed {
  const base = join(worktree, FOLDER)
  const wanted = skills.listing().filter((skill) => skillApplies(skill, project))
  const names = new Set(wanted.map(({ name }) => name))
  for (const name of entries(base)) {
    if (!names.has(name) && isOurs(join(base, name))) rmSync(join(base, name), { recursive: true, force: true })
  }
  const done: Placed = { placed: [], keptFromRepository: [] }
  for (const { id, name } of wanted) {
    const target = join(base, name)
    if (isFolder(target) && !isOurs(target)) {
      done.keptFromRepository.push(name)
      continue
    }
    rmSync(target, { recursive: true, force: true })
    for (const [path, content] of skills.files(id)) {
      const where = join(target, skillPath(path))
      mkdirSync(dirname(where), { recursive: true })
      writeFileSync(where, content)
    }
    writeFileSync(join(target, ".gitignore"), "*\n")
    writeFileSync(join(target, SKILL_MARKER), "Posé par Ponos (Contexte › Skills).\n")
    done.placed.push(name)
  }
  return done
}
