/**
 * What Ponos remembers from one session to the next, as it is listed — `memory.py`.
 *
 * A memory is one short fact: a kind, a scope (everywhere, or one project), where it came
 * from. **Proposed is not accepted**: a prompt that grew by itself would be the quiet way
 * for one wrong guess to steer every later session, so a person accepts each, unless
 * `auto_accept` lifts the rule.
 */

import { readdirSync } from "node:fs"

import { trim } from "@ponos/core"
import { and, desc, eq, like, sql } from "drizzle-orm"

import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { projectKey } from "./project-settings.ts"
import { memories, memoryOptions } from "./schema.ts"

export const MEMORY_KINDS = ["person", "preference", "project", "reference"] as const
/** The characters of one fact, and of all those a prompt carries. */
export const FACT_LIMIT = 300
export const MEMORY_PROMPT_LIMIT = 3000

export interface MemoryFilter {
  /** Undefined is every scope, "" the global ones. */
  scope?: string | undefined
  kind?: string
  status?: string
  search?: string
}

export type Memory = Omit<typeof memories.$inferSelect, "mark">

/** The memories, the latest touched first. */
export function listMemories(board: Database, { scope, kind = "", status = "", search = "" }: MemoryFilter = {}): Memory[] {
  const needle = trim(search).replace(/[\\%_]/g, String.raw`\$&`)
  const which = and(
    scope === undefined ? undefined : eq(memories.scope, projectKey(scope)),
    kind ? eq(memories.kind, kind) : undefined,
    status ? eq(memories.status, status) : undefined,
    needle ? sql`${memories.text} LIKE ${`%${needle}%`} ESCAPE '\\'` : undefined,
  )
  const rows = quietly([], () =>
    board.read((orm) => orm.select().from(memories).where(which).orderBy(desc(memories.updated), desc(memories.id)).all()),
  )
  return rows.map(({ mark: _mark, ...memory }) => memory)
}

/** Whether what a session proposes is remembered without being read first. */
export function autoAccepts(board: Database): boolean {
  return quietly(false, () => {
    const which = eq(memoryOptions.name, "auto_accept")
    return board.read((orm) => orm.select().from(memoryOptions).where(which).get())?.value === "1"
  })
}

/** The memory files of Claude Code in that folder which were not imported yet. */
export function importableMemories(board: Database, folder: string): string[] {
  let files: string[]
  try {
    files = readdirSync(folder).filter((name) => name.endsWith(".md") && name !== "MEMORY.md")
  } catch {
    return []
  }
  return quietly([], () => {
    const imported = like(memoryOptions.name, "file:%")
    const rows = board.read((orm) => orm.select().from(memoryOptions).where(imported).all())
    const known = new Set(rows.map((row) => row.name))
    return files.filter((name) => !known.has(`file:${name}`)).toSorted()
  })
}
