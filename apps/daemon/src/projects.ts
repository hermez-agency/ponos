/**
 * Matching a project of the board to a repository on disk — `projects.py`.
 *
 * Four ways, from the most explicit to the least: the path set in the project's settings,
 * the `Path` of its page, its `Repository` matched against the `origin` of the clones under
 * `workspace_root`, and that repository under the name GitHub has given it since. A way that
 * fails does not stop the next, and the project says which declaration was wrong
 * (`Project.note`). A project that declares none has no repository: its tickets are written
 * on the board.
 *
 * **What does not match is an error, never an invitation to guess.** A clone is taken on the
 * strength of its remote, not because its folder is named like the project, and never when
 * two answer to the same remote: a ticket committed to the wrong clone is lost somewhere
 * nobody looks.
 *
 * **Only the run about to work on a ticket downloads anything**, and only once every way of
 * finding an existing clone came up empty.
 *
 * A project put away (`isShelved`) still resolves and its tickets still run. One in the trash
 * does not: the board answers `Missing` for its page.
 */

import { readdirSync } from "node:fs"
import { readdir, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

import type { Project } from "@ponos/core"
import { expanded } from "@ponos/core/agent"
import { isDatabaseFailure, type Ledger, type Page, type ProjectSettings, read, StoreError } from "@ponos/db"

import { removeWhatWeCan } from "./files.ts"
import { clone } from "./git/clone.ts"
import { GitError, isRepository, isRepositoryName, real, referenceParts, remoteUrl, writing } from "./git/repository.ts"
import type { GitHub } from "./github/github.ts"

const SKIPPED = new Set(["node_modules", "vendor", ".git", "dist", "build", ".venv", "__pycache__"])
const DEEPEST = 4

/** A project was declared a repository, and nothing leads to it: every way tried is in the message. */
export class NoRepository extends Error {}

/** `owner/name`, lower case, from any shape of a reference. */
export function normalised(reference: string): string {
  return referenceParts(reference).slice(-2).join("/").toLowerCase()
}

/** What the page says under the first of those columns it carries, however their case was typed. */
function declared(page: Page, ...columns: string[]): string {
  const names = Object.keys(page.properties)
  for (const column of columns) {
    const name = names.find((one) => one.toLowerCase() === column)
    const value = name === undefined ? null : read(page, name)
    if (value !== null && String(value)) return String(value)
  }
  return ""
}

export const declaredPath = (page: Page): string => declared(page, "path")
export const declaredRepository = (page: Page): string => declared(page, "repository", "github", "repo")

/** What the board answers, or `otherwise` when it does not. */
function asked<T>(otherwise: T, question: () => T): T {
  try {
    return question()
  } catch (error) {
    if (error instanceof StoreError || isDatabaseFailure(error)) return otherwise
    throw error
  }
}

/** Whether a clone may be made there: nothing is, or an empty folder. */
function isFree(path: string): boolean {
  try {
    return readdirSync(path).length === 0
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "ENOENT"
  }
}

/** Links are followed: a workspace may be made of them. */
async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/** The repositories under a folder, dependencies left out; none is looked for inside another. */
export async function repositoriesUnder(folder: string, deepest = DEEPEST, depth = 0): Promise<string[]> {
  let names: string[]
  try {
    names = await readdir(folder)
  } catch {
    return []
  }
  if (names.includes(".git")) return [folder]
  if (depth === deepest) return []
  const found: string[] = []
  for (const name of names) {
    if (name.startsWith(".") || SKIPPED.has(name)) continue
    const path = join(folder, name)
    if (await isDirectory(path)) found.push(...(await repositoriesUnder(path, deepest, depth + 1)))
  }
  return found
}

/** What a caller already knows of a project it wants the clone of. */
export interface Whereabouts {
  path?: string
  github?: string
  /** Its page: without it, the project's own settings cannot be read. */
  page?: string
}

/** Made anew for each round: what it found under the root is only read once. */
export class Resolver {
  readonly #root: string
  readonly #github: GitHub
  readonly #settings: ProjectSettings
  readonly #board: Pick<Ledger, "page" | "text">
  #index: Promise<Map<string, string[]>> | null = null

  constructor({
    root,
    github,
    settings,
    board,
  }: {
    root: string
    github: GitHub
    settings: ProjectSettings
    board: Pick<Ledger, "page" | "text">
  }) {
    this.#root = root
    this.#github = github
    this.#settings = settings
    this.#board = board
  }

  /** The clones under the root whose `origin` is that repository. */
  async #clonesOf(remote: string): Promise<string[]> {
    this.#index ??= this.#indexed()
    return (await this.#index).get(remote) ?? []
  }

  async #indexed(): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>()
    for (const repository of await repositoriesUnder(this.#root)) {
      const remote = normalised(await remoteUrl(repository))
      if (remote) found.set(remote, [...(found.get(remote) ?? []), repository])
    }
    return found
  }

  /** Every clone found under the root that has an `origin`. */
  async repositories(): Promise<string[]> {
    this.#index ??= this.#indexed()
    return [...new Set([...(await this.#index).values()].flat())]
  }

  #several(remote: string, clones: readonly string[]): string {
    const where = clones.toSorted().join(", ")
    return `${remote} is the remote of ${clones.length} repositories under ${this.#root}: ${where}`
  }

  /** What is written on the project's page: standing instructions for every ticket of it. */
  brief(page: string): string {
    return asked("", () => this.#board.text(page))
  }

  /**
   * Where a project's clone is, or null. For whoever only shows it: nothing is asked of
   * GitHub, nothing is cloned, and a declaration that points nowhere is skipped.
   */
  async locate({ path = "", github = "", page = "" }: Whereabouts): Promise<string | null> {
    for (const given of [this.#settings.path(page), path]) {
      const place = expanded(given, homedir())
      if (given && isRepository(place)) return place
    }
    const [only, ...others] = github ? await this.#clonesOf(normalised(github)) : []
    return only && others.length === 0 ? only : null
  }

  /** Whether that project says it has a repository, wherever its clone is. */
  declares(id: string): boolean {
    const page = asked(null, () => this.#board.page(id))
    return page !== null && Boolean(this.#settings.path(id) || declaredPath(page) || declaredRepository(page))
  }

  /**
   * The project behind that page, and the repository its tickets run on. `fetch` allows the
   * last resort, cloning a declared repository this machine does not have: only the run about
   * to work on a ticket asks for it.
   */
  async resolve(id: string, { fetch = false } = {}): Promise<Project> {
    const page = this.#board.page(id)
    const name = page.title || id
    const github = declaredRepository(page)
    /** Declarations that are somebody's mistake: the note of a project found another way. */
    const wrong: string[] = []
    const project = (path: string | null, note = "", cloned = ""): Project => {
      return { name, path, page_id: id, github, brief: this.brief(id), note, cloned }
    }

    const paths = [
      ["the path set in the project's Settings", this.#settings.path(id)],
      ["the project's Path property", declaredPath(page)],
    ] as const
    for (const [source, given] of paths) {
      if (!given) continue
      const path = expanded(given, homedir())
      if (isRepository(path)) return project(path, corrected(`from ${source}`, wrong))
      wrong.push(`${path}, from ${source}, is not a git repository`)
    }
    if (!github) {
      // A page that names a repository means one: answering on the page instead would be a
      // silent change of kind.
      if (wrong.length > 0) throw nowhere(name, wrong)
      return project(null)
    }

    const remote = normalised(github)
    const [only, ...copies] = await this.#clonesOf(remote)
    if (only && copies.length === 0) return project(only, corrected(`by its origin remote, ${remote}`, wrong))
    if (only) throw nowhere(name, [...wrong, this.#several(remote, [only, ...copies])])

    const source = "the project's Repository property"
    const missing = `${remote}, from ${source}, matches no origin remote under ${this.#root}`
    // Only GitHub knows what it renamed a repository to, and it is the one way that leaves
    // the machine: asked last.
    const today = await this.#github.currentName(remote)
    const current = normalised(today)
    const [renamed, ...others] = current && current !== remote ? await this.#clonesOf(current) : []
    if (renamed && others.length === 0) {
      const stale = `${source} says ${remote}, which GitHub has renamed ${current}`
      return project(renamed, corrected(`by its origin remote, ${current}`, [...wrong, stale]))
    }
    if (renamed) throw nowhere(name, [...wrong, missing, this.#several(current, [renamed, ...others])])

    const tried = [...wrong, missing, renaming(remote, current)]
    if (!fetch || !isRepositoryName(remote)) throw nowhere(name, tried)
    const wanted = today || remote
    try {
      const { path, made } = await this.#fetched(wanted)
      if (!made) return project(path, corrected(`by its origin remote, ${current || remote}`, wrong))
      const cloned = `\`${wanted}\` was nowhere under ${this.#root} — cloned into ${path}.`
      return project(path, corrected(`by cloning ${wanted} into ${path}`, wrong), cloned)
    } catch (error) {
      if (!(error instanceof GitError)) throw error
      throw nowhere(name, [...tried, error.message])
    }
  }

  /**
   * Where the clone of `owner/name` is, made under the root when there is none; `made` says
   * so, for a caller whose next step fails to take it back.
   */
  async bring(repository: string): Promise<{ path: string; made: boolean }> {
    checkName(repository)
    const [only, ...copies] = await this.#clonesOf(normalised(repository))
    if (only && copies.length > 0) throw new GitError(this.#several(normalised(repository), [only, ...copies]))
    return only ? { path: only, made: false } : this.#fetched(repository)
  }

  /**
   * That repository under the root, in the folder its own name makes: the one everybody
   * looks for. A folder already there with another origin is somebody's work, and a clone
   * that fails leaves nothing. One at a time for each folder: two tickets of a new project
   * start together.
   */
  #fetched(repository: string): Promise<{ path: string; made: boolean }> {
    checkName(repository)
    const folder = repository.slice(repository.indexOf("/") + 1)
    const path = join(this.#root, folder)
    return writing(join(real(this.#root), folder), async () => {
      if (!isFree(path)) {
        const origin = isRepository(path) ? await remoteUrl(path) : ""
        if (origin && normalised(origin) === normalised(repository)) return { path, made: false }
        const held = origin ? `the origin ${origin}` : "no git origin"
        throw new GitError(`${path} exists already, with ${held}, not ${repository}: it is not cloned over`)
      }
      try {
        await clone(this.#github, repository, path)
      } catch (error) {
        removeWhatWeCan(path)
        throw error
      }
      this.#index = null
      return { path, made: true }
    })
  }
}

/** Nothing else is handed to `gh` or `git`: a project's page is anybody's to edit. */
function checkName(repository: string): void {
  if (!isRepositoryName(repository)) {
    throw new GitError(`'${repository}' is not a GitHub repository name, owner/name`)
  }
}

/** The note on a repository found `how`, past declarations that are wrong; "" when none is. */
function corrected(how: string, wrong: readonly string[]): string {
  if (wrong.length === 0) return ""
  const why = wrong.join("; ")
  const advice = "Correct it: the fallback is what its tickets run on."
  return `Repository found ${how}, but a more explicit declaration is wrong: ${why}. ${advice}`
}

function renaming(remote: string, current: string): string {
  if (!current) return "GitHub gave no other name for it (no such repository, or gh not usable here)"
  if (current === remote) return "GitHub knows it by that name and no other"
  return `GitHub renamed it ${current}, which matches no origin remote either`
}

function nowhere(name: string, tried: readonly string[]): NoRepository {
  const reasons = tried.map((reason) => `  · ${reason}\n`).join("")
  return new NoRepository(
    `“${name}”: no repository could be found —\n${reasons}` +
      `Set the path of "${name}" in the project's Settings tab, correct the project's Path or ` +
      "Repository property, or clear both to make it a document project.",
  )
}
