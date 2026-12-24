/**
 * The files Ponos keeps for the sessions: a charter, a contract, a brief — `library.py`.
 *
 * Dropped once and kept until somebody deletes it. The bytes are under the state directory,
 * never in a repository; the rest is a row: a name, a description, tags, and a scope —
 * every project, or the few that are listed.
 *
 * **Told, not copied.** A session is given the list, bounded, and reads a file with the tool
 * it reads source with. The list holds only what its project is in scope for.
 *
 * **Stored under a drawn name**, never the bare one it came with: a rename is a row edit,
 * and a name cannot walk out of the folder.
 */

import { randomBytes } from "node:crypto"
import { closeSync, createReadStream, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { ACCEPTED, accepted, extension, flat, head, length as counted, round, safeName, trim, UNNAMED } from "@ponos/core"
import { count, desc, eq, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { openPrivate, privateDir } from "./disk.ts"
import { quietly } from "./errors.ts"
import { list } from "./json.ts"
import { projectKey } from "./project-settings.ts"
import { libraryFiles } from "./schema.ts"

const PROMPT_LIMIT = 3000
/** The most the listing in a prompt names, whatever its length. */
const PROMPT_FILES = 40
const TAG_LIMIT = 12
const TAG_LENGTH = 30
const DESCRIPTION_LIMIT = 500

/** A file the library does not take, said in words for whoever dropped it. */
export class FileRefused extends Error {}

/** Past the limit: refused before a byte of it is kept. */
export class FileTooLarge extends FileRefused {}

export class NoSuchFile extends Error {
  constructor() {
    super("this file is not in the library any more")
  }
}

/** What a file is described with; tags as a list, or as typed between commas. */
export interface FileDetails {
  description?: string
  tags?: string | readonly string[]
  /** Empty is every project. */
  projects?: readonly string[]
}

type Row = typeof libraryFiles.$inferSelect

function shown(row: Row) {
  const [kind, type] = ACCEPTED[extension(row.name)] ?? ["document", "application/octet-stream"]
  return {
    ...row,
    tags: list(row.tags).map(String),
    projects: list(row.projects).map(String),
    kind,
    type: type.split(";", 1)[0] ?? type,
  }
}

export type LibraryFile = ReturnType<typeof shown>

function detailsOf({ description, tags, projects }: FileDetails) {
  const typed = typeof tags === "string" ? tags.split(",") : tags
  const kept = typed?.map((tag) => head(flat(tag).toLowerCase(), TAG_LENGTH)).filter(Boolean)
  const scope = projects?.map(projectKey).filter((project) => project && project !== "global")
  return {
    ...(description !== undefined && { description: head(flat(description), DESCRIPTION_LIMIT) }),
    ...(kept && { tags: JSON.stringify([...new Set(kept)].slice(0, TAG_LIMIT)) }),
    ...(scope && { projects: JSON.stringify([...new Set(scope)]) }),
  }
}

export function megabytes(size: number): string {
  if (size < 1024 * 1024) return `${Math.max(1, round(size / 1024))} KB`
  return `${(round((size * 10) / (1024 * 1024)) / 10).toFixed(1).replace(/\.0$/, "")} MB`
}

export class Library {
  readonly #board: Database
  readonly #folder: string

  constructor(board: Database, state: string) {
    this.#board = board
    this.#folder = join(state, "library")
  }

  pathOf(file: Pick<LibraryFile, "stored">): string {
    return join(this.#folder, file.stored)
  }

  /** The files, the latest touched first; `project` keeps what a session of it is told. */
  listing({ project = "", tag = "", search = "" } = {}): LibraryFile[] {
    const { updated, id } = libraryFiles
    const rows = quietly([], () =>
      this.#board.read((orm) => orm.select().from(libraryFiles).orderBy(desc(updated), desc(id)).all()),
    )
    const [wanted, label, needle] = [projectKey(project), trim(tag).toLowerCase(), trim(search).toLowerCase()]
    return rows
      .map(shown)
      .filter(
        (file) =>
          (!wanted || file.projects.length === 0 || file.projects.includes(wanted)) &&
          (!label || file.tags.includes(label)) &&
          `${file.name} ${file.description} ${file.tags.join(" ")}`.toLowerCase().includes(needle),
      )
  }

  get(id: number): LibraryFile {
    const row = this.#board.read((orm) => orm.select().from(libraryFiles).where(eq(libraryFiles.id, id)).get())
    if (!row) throw new NoSuchFile()
    return shown(row)
  }

  /** How many files the library holds, and how many bytes. */
  used(): { files: number; bytes: number } {
    const bytes = sql`COALESCE(SUM(${libraryFiles.size}), 0)`.mapWith(Number)
    const none = { files: 0, bytes: 0 }
    return quietly(none, () =>
      this.#board.read((orm) => orm.select({ files: count(), bytes }).from(libraryFiles).get() ?? none),
    )
  }

  /** Every tag in use, sorted. */
  tags(): string[] {
    return [...new Set(this.listing().flatMap((file) => file.tags))].toSorted()
  }

  /**
   * Keep the `length` bytes announced, or refuse them. What arrives is checked against what
   * was announced: a length that lied keeps nothing.
   */
  async save(
    name: string,
    source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
    length: number,
    limit: number,
    details: FileDetails = {},
  ): Promise<LibraryFile> {
    if (!accepted(name)) {
      const offered = Object.keys(ACCEPTED).toSorted().join(", ")
      throw new FileRefused(`“${name}” is not a kind of file the library takes — only ${offered}`)
    }
    if (length > limit) {
      const most = `the ${megabytes(limit)} a library file may be (web.library_max_mb)`
      throw new FileTooLarge(`“${name}” is ${megabytes(length)}, past ${most}`)
    }
    if (length <= 0) throw new FileRefused(`“${name}” is empty`)
    const safe = safeName(name)
    const kept = accepted(safe) ? safe : `${UNNAMED}.${extension(name)}`
    const stored = `${randomBytes(6).toString("hex")}-${kept}`
    const target = join(privateDir(this.#folder), stored)
    try {
      const size = await written(target, source, length)
      if (size < length) throw new FileRefused(`“${name}” arrived cut short (${size} of ${length} bytes)`)
      const now = stamp()
      const row = { name: kept, stored, size, created: now, updated: now, ...detailsOf(details) }
      return shown(this.#board.write((orm) => orm.insert(libraryFiles).values(row).returning().get()))
    } catch (error) {
      rmSync(target, { force: true })
      throw error
    }
  }

  /** Copy a file already on this machine, a conversation's attachment, into the library. */
  keepFile(path: string, name: string, limit: number, details: FileDetails = {}): Promise<LibraryFile> {
    return this.save(name, createReadStream(path), statSync(path).size, limit, details)
  }

  /** Rename, describe, tag or move a file between scopes. The bytes never move. */
  edit(id: number, { name, ...details }: FileDetails & { name?: string }): LibraryFile {
    return this.#board.write((orm) => {
      const current = this.get(id)
      const renamed = name === undefined ? current.name : safeName(name)
      // The type a file is served under follows its extension.
      if (extension(renamed) !== extension(current.name)) {
        throw new FileRefused(`a file keeps its extension (.${extension(current.name)}) when renamed`)
      }
      const changes = { ...(name !== undefined && { name: renamed }), ...detailsOf(details) }
      if (Object.keys(changes).length > 0) {
        orm.update(libraryFiles).set({ ...changes, updated: stamp() }).where(eq(libraryFiles.id, id)).run()
      }
      return this.get(id)
    })
  }

  delete(id: number): void {
    const current = this.get(id)
    this.#board.write((orm) => orm.delete(libraryFiles).where(eq(libraryFiles.id, id)).run())
    rmSync(this.pathOf(current), { force: true })
  }

  /** What a session of `project` is told, one line per file; without a project, what is for all. */
  forPrompt(project = ""): string[] {
    const files = this.listing({ project }).filter((file) => project || file.projects.length === 0)
    const told: string[] = []
    let used = 0
    for (const file of files.slice(0, PROMPT_FILES)) {
      const line = `${this.pathOf(file)} — ${file.name}${file.description ? ` — ${file.description}` : ""}`
      if (used + counted(line) > PROMPT_LIMIT) break
      told.push(line)
      used += counted(line)
    }
    const left = files.length - told.length
    return left ? [...told, `(${left} more files were left out to stay short)`] : told
  }
}

/** Write at most `length` bytes of the source; how many there were. */
async function written(
  path: string,
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  length: number,
): Promise<number> {
  const descriptor = openPrivate(path, "w")
  let size = 0
  try {
    for await (const chunk of source) {
      const part = chunk.subarray(0, length - size)
      writeFileSync(descriptor, part)
      size += part.length
      if (size >= length) break
    }
  } finally {
    closeSync(descriptor)
  }
  return size
}
