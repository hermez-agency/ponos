/**
 * What Ponos remembers from one session to the next: short facts — `memory.py`.
 *
 * A fact has a kind, a scope (everywhere, or one project) and where it came from.
 *
 * **Proposed is not accepted**, for the reason `notes.ts` gives; `auto_accept` lifts the wait
 * for somebody who would rather read afterwards. A refused proposal stays as a row, so the
 * same fact learned again next week does not ask again.
 *
 * **One memory, not two.** The console's assistant keeps files of its own, one per fact:
 * `importFiles` reads each once, recognised by its name and by its fact.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"

import { cleanFact, FACT_LIMIT, length, lines, MEMORY_KINDS, type MemoryKind, trim } from "@ponos/core"
import { claudeDir, expanded, type Installation } from "@ponos/core/agent"
import { and, desc, eq, inArray, like, ne, notInArray, sql } from "drizzle-orm"

import { stamp } from "./clock.ts"
import type { Database } from "./database.ts"
import { isDatabaseFailure, quietly } from "./errors.ts"
import { fingerprint } from "./fingerprint.ts"
import { projectKey } from "./project-settings.ts"
import { memories, memoryOptions } from "./schema.ts"

export const MEMORY_SOURCES = ["ticket", "chat", "manual"] as const
export type MemorySource = (typeof MEMORY_SOURCES)[number]
export const MEMORY_STATUSES = ["accepted", "proposed", "refused"] as const
export type MemoryStatus = (typeof MEMORY_STATUSES)[number]

/** What a prompt carries of them at most, in characters. */
export const MEMORY_PROMPT_LIMIT = 3000
/** A proposal queue that nobody reads must not grow for ever. */
const PROPOSED_LIMIT = 50

const AUTO_ACCEPT = "auto_accept"

/** What the assistant's files call their kinds. */
const FILE_KINDS = new Map<string, MemoryKind>([
  ["user", "person"],
  ["feedback", "preference"],
  ["project", "project"],
  ["reference", "reference"],
])

/** A memory that cannot be written, said for whoever asked. */
export class MemoryRefused extends Error {}

export type Memory = Omit<typeof memories.$inferSelect, "mark">

export interface NewMemory {
  text: string
  /** One of `MEMORY_KINDS`: any other is refused. */
  kind?: string
  /** A project's page id, "" for everywhere. */
  scope?: string
  source?: MemorySource
  /** The ticket or the conversation it came from. */
  ref?: string
}

/** The columns a memory is read back with: all but its fingerprint. */
const SHOWN = {
  id: memories.id,
  text: memories.text,
  kind: memories.kind,
  scope: memories.scope,
  source: memories.source,
  source_ref: memories.source_ref,
  status: memories.status,
  created: memories.created,
  updated: memories.updated,
}

const GONE = "this memory does not exist any more"

export class Memories {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  get autoAccept(): boolean {
    const row = quietly(undefined, () =>
      this.#board.read((orm) => orm.select().from(memoryOptions).where(eq(memoryOptions.name, AUTO_ACCEPT)).get()),
    )
    return row?.value === "1"
  }

  set autoAccept(value: boolean) {
    const row = { value: value ? "1" : "0" }
    this.#board.write((orm) =>
      orm
        .insert(memoryOptions)
        .values({ name: AUTO_ACCEPT, ...row })
        .onConflictDoUpdate({ target: memoryOptions.name, set: row })
        .run(),
    )
  }

  /**
   * The latest touched first. No `scope` is every one, "" the facts that hold everywhere; a
   * kind or a status nobody knows, as an address may name, finds nothing.
   */
  listing({ scope, kind = "", status = "", search = "" }: {
    scope?: string
    kind?: string
    status?: string
    search?: string
  } = {}): Memory[] {
    const needle = trim(search).replaceAll(/[\\%_]/g, String.raw`\$&`)
    return quietly([], () =>
      this.#board.read((orm) =>
        orm
          .select(SHOWN)
          .from(memories)
          .where(
            and(
              scope === undefined ? undefined : eq(memories.scope, projectKey(scope)),
              kind ? eq(memories.kind, kind) : undefined,
              status ? eq(memories.status, status) : undefined,
              needle ? sql`${memories.text} LIKE ${`%${needle}%`} ESCAPE '\\'` : undefined,
            ),
          )
          .orderBy(desc(memories.updated), desc(memories.id))
          .all(),
      ),
    )
  }

  get(id: number): Memory {
    const row = this.#board.read((orm) => orm.select(SHOWN).from(memories).where(eq(memories.id, id)).get())
    if (!row) throw new MemoryRefused(GONE)
    return row
  }

  /** The new row, null when the same fact is already there, whatever its status. */
  #insert({ text, kind = "preference", scope = "", source = "manual", ref = "" }: NewMemory, status: MemoryStatus) {
    const fact = cleanFact(text, FACT_LIMIT)
    if (!fact) throw new MemoryRefused("a memory cannot be empty")
    checkKind(kind)
    const [where, mark, now] = [projectKey(scope), fingerprint(fact), stamp()]
    return this.#board.write((orm) => {
      const same = and(eq(memories.scope, where), eq(memories.mark, mark))
      if (orm.select(SHOWN).from(memories).where(same).get()) return null
      const row = { text: fact, kind, scope: where, source, source_ref: ref, status, mark, created: now, updated: now }
      const made = orm.insert(memories).values(row).returning(SHOWN).get()
      if (status === "proposed") {
        const waiting = eq(memories.status, "proposed")
        const latest = orm
          .select({ id: memories.id })
          .from(memories)
          .where(waiting)
          .orderBy(desc(memories.id))
          .limit(PROPOSED_LIMIT)
          .all()
          .map((one) => one.id)
        orm.delete(memories).where(and(waiting, notInArray(memories.id, latest))).run()
      }
      return made
    })
  }

  /** A memory written by a person: accepted at once. */
  add(given: NewMemory): Memory {
    const made = this.#insert(given, "accepted")
    if (!made) throw new MemoryRefused("this memory is already known")
    return made
  }

  /** Put a fact to the person; null when it is empty, known, or was refused before. */
  propose(given: NewMemory): Memory | null {
    try {
      return this.#insert(given, this.autoAccept ? "accepted" : "proposed")
    } catch (error) {
      if (error instanceof MemoryRefused || isDatabaseFailure(error)) return null
      throw error
    }
  }

  #change(id: number, changes: Partial<typeof memories.$inferSelect>): Memory {
    return this.#board.write((orm) => {
      const row = { ...this.get(id), ...changes }
      if (changes.text !== undefined) {
        const mark = fingerprint(row.text)
        const same = and(eq(memories.scope, row.scope), eq(memories.mark, mark), ne(memories.id, id))
        if (orm.select(SHOWN).from(memories).where(same).get()) throw new MemoryRefused("this memory is already known")
        changes = { ...changes, mark }
      }
      orm.update(memories).set({ ...changes, updated: stamp() }).where(eq(memories.id, id)).run()
      return this.get(id)
    })
  }

  /** Rewrite a memory, whatever its status. */
  edit(id: number, { text, kind, scope }: { text?: string; kind?: string; scope?: string }): Memory {
    const fact = text === undefined ? undefined : cleanFact(text, FACT_LIMIT)
    if (fact === "") throw new MemoryRefused("a memory cannot be empty")
    if (kind !== undefined) checkKind(kind)
    return this.#change(id, {
      ...(fact !== undefined && { text: fact }),
      ...(kind !== undefined && { kind }),
      ...(scope !== undefined && { scope: projectKey(scope) }),
    })
  }

  accept(id: number): Memory {
    return this.#change(id, { status: "accepted" })
  }

  /** Throw a proposal away for good: the row stays, so it is not proposed again. */
  refuse(id: number): Memory {
    return this.#change(id, { status: "refused" })
  }

  /** Learned again, it is proposed again: only a refusal is remembered. */
  delete(id: number): void {
    const gone = this.#board.write((orm) => orm.delete(memories).where(eq(memories.id, id)).run())
    if (Number(gone.changes) === 0) throw new MemoryRefused(GONE)
  }

  /**
   * The accepted facts a session of `project` is told, one line each: its own, then those
   * that hold everywhere, the latest touched first. Bounded, and says how many it left out
   * rather than cutting one in half.
   */
  forPrompt(project = ""): string[] {
    const rows = quietly([], () =>
      this.#board.read((orm) =>
        orm
          .select(SHOWN)
          .from(memories)
          .where(and(eq(memories.status, "accepted"), inArray(memories.scope, [projectKey(project), ""])))
          .orderBy(sql`(${memories.scope} = '') ASC`, desc(memories.updated), desc(memories.id))
          .all(),
      ),
    )
    const told: string[] = []
    let used = 0
    for (const { kind, text } of rows) {
      const line = `[${kind}] ${text}`
      if (used + length(line) > MEMORY_PROMPT_LIMIT) break
      told.push(line)
      used += length(line)
    }
    const left = rows.length - told.length
    return left ? [...told, `(${left} more kept memories were left out to stay short)`] : told
  }

  // -- the assistant's files -----------------------------------------------

  /** The memory files of that folder not imported yet. */
  importable(folder: string): string[] {
    if (!existsSync(folder)) return []
    const read = quietly(null, () =>
      this.#board.read((orm) => orm.select().from(memoryOptions).where(like(memoryOptions.name, "file:%")).all()),
    )
    if (!read) return []
    const known = new Set(read.map(({ name }) => name))
    return readdirSync(folder)
      .filter((name) => name.endsWith(".md") && name !== "MEMORY.md" && !known.has(`file:${name}`))
      .toSorted()
      .map((name) => join(folder, name))
  }

  /**
   * Read those files into the table, once each; how many were new. One is marked as read even
   * when its fact was known, so that what is left to import reaches zero.
   */
  importFiles(folder: string): number {
    let taken = 0
    for (const path of this.importable(folder)) {
      const read = memoryFile(path)
      if (!read) continue
      const name = `file:${basename(path)}`
      if (this.#insert({ ...read, source: "chat", ref: name }, "accepted")) taken += 1
      this.#board.write((orm) => orm.insert(memoryOptions).values({ name, value: "1" }).onConflictDoNothing().run())
    }
    return taken
  }
}

/** Where Claude Code keeps the memory of a session opened in the workspace. */
export function memoryFolder(workspace: string, machine: Installation): string {
  const mangled = expanded(workspace, machine.home).replaceAll(/[^A-Za-z0-9]/g, "-")
  return join(claudeDir(machine), "projects", mangled, "memory")
}

/** The fact of one memory file: the description and the type of its frontmatter. */
function memoryFile(path: string): { text: string; kind: MemoryKind } | null {
  let all: string[]
  try {
    all = lines(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(path))).map((line) => trim(line))
  } catch {
    return null
  }
  if (all[0] !== "---") return null
  const end = all.indexOf("---", 1)
  const head = all.slice(1, end < 0 ? undefined : end)
  const said = (key: string) => trim(head.findLast((line) => line.startsWith(`${key}:`))?.slice(key.length + 1) ?? "")
  const text = cleanFact(trim(said("description"), "\"'"), FACT_LIMIT)
  return text ? { text, kind: FILE_KINDS.get(said("type")) ?? "preference" } : null
}

export function isMemoryKind(value: unknown): value is MemoryKind {
  return MEMORY_KINDS.some((kind) => kind === value)
}

function checkKind(kind: string): void {
  if (!isMemoryKind(kind)) throw new MemoryRefused(`a memory is one of: ${MEMORY_KINDS.join(", ")}`)
}
