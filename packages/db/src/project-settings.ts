/**
 * What a project decides for itself, above `config.toml` — `project_settings.py`.
 *
 * One row per project, one JSON object, the settings beside each other: a key this version
 * does not know is left where it is, and the row goes with its last key. Absent, a setting
 * is the file's to decide, which is not the same as a no.
 *
 * What cannot be read falls on the side that changes nothing — but for `validation`, which
 * throws: a project that asked to be read would otherwise be merged on the strength of the
 * file's switch. `forcedValidation` then answers "nobody".
 */

import {
  bare,
  type DiagnosticAccess,
  diagnosticAccess,
  type Kind,
  KINDS,
  type PlanRule,
  planRule,
  type PreviewSetting,
  previewSetting,
  trim,
} from "@ponos/core"
import { BROWSERS, forcesValidation, type Runner } from "@ponos/core/agent"
import { eq, sql } from "drizzle-orm"

import type { Database } from "./database.ts"
import { quietly } from "./errors.ts"
import { record } from "./json.ts"
import { StoreError } from "./page.ts"
import { projectSettings } from "./schema.ts"
import { getTicket } from "./tickets.ts"

export type ProjectBrowser = (typeof BROWSERS)[number]
export type Validation = Record<Kind, boolean>

/** A project's own word on its local CI: null hands the switch back to the file. */
export interface LocalCi {
  enabled: boolean | null
  command: string
}

/** The keys a project may hold, as the column spells them. */
type Setting =
  | "validation"
  | "ideas"
  | "local_ci"
  | "self_review"
  | "setup"
  | "preview"
  | "plan"
  | "browser"
  | "diagnostic"
  | "path"
  | "vault"
  | "notes"

/** A project's page id as the table keys it. */
export function projectKey(project: string): string {
  return bare(project).toLowerCase()
}

const word = (value: unknown): boolean | null => (typeof value === "boolean" ? value : null)
const line = (value: unknown): string => (typeof value === "string" ? trim(value) : "")

function granted(value: unknown): Record<string, string> {
  const held = typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : []
  return Object.fromEntries(held.map(([name, item]) => [name, String(item ?? "")]).filter(([name, item]) => name && item))
}

const texts = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one: unknown): one is string => typeof one === "string") : []

export class ProjectSettings {
  readonly #board: Database

  constructor(board: Database) {
    this.#board = board
  }

  // -- the row -------------------------------------------------------------

  #held(project: string): Record<string, unknown> {
    const id = projectKey(project)
    if (!id) return {}
    const row = this.#board.read((orm) =>
      orm.select().from(projectSettings).where(eq(projectSettings.project, id)).get(),
    )
    return record(row?.settings ?? "") ?? {}
  }

  #said(project: string, setting: Setting): unknown {
    return quietly(undefined, () => this.#held(project)[setting])
  }

  /** Every project that holds something, by name. */
  #every(): { id: string; name: string; held: Record<string, unknown> }[] {
    const rows = quietly([], () =>
      this.#board.read((orm) =>
        orm.select().from(projectSettings).orderBy(sql`${projectSettings.name} COLLATE NOCASE`).all(),
      ),
    )
    return rows.map(({ project, name, settings }) => ({ id: project, name, held: record(settings) ?? {} }))
  }

  /** One setting of one project, or none of it with `undefined`. */
  #set(project: string, name: string, setting: Setting, value: unknown): void {
    const id = projectKey(project)
    if (!id) throw new StoreError("only a project with a page can have settings of its own")
    this.#board.write((orm) => {
      const { [setting]: _, ...others } = this.#held(id)
      const held = value === undefined ? others : { ...others, [setting]: value }
      if (Object.keys(held).length === 0) {
        orm.delete(projectSettings).where(eq(projectSettings.project, id)).run()
        return
      }
      const row = { name, settings: JSON.stringify(held) }
      orm
        .insert(projectSettings)
        .values({ project: id, ...row })
        .onConflictDoUpdate({ target: projectSettings.project, set: row })
        .run()
    })
  }

  // -- validating without waiting ------------------------------------------

  /** Type by type, or null for the file's. Throws when the database does not read. */
  validation(project: string): Validation | null {
    const own = this.#held(project)["validation"]
    if (typeof own !== "object" || own === null || Array.isArray(own)) return null
    return validationOf({ ...own })
  }

  setValidation(project: string, name: string, values: Partial<Validation> | null): void {
    this.#set(project, name, "validation", values ? validationOf(values) : undefined)
  }

  /** The projects with their own, as saved. */
  owningValidation(): { id: string; name: string }[] {
    return this.#every().flatMap(({ id, name, held }) => {
      const own = held["validation"]
      return typeof own === "object" && own !== null && !Array.isArray(own) ? [{ id, name }] : []
    })
  }

  /**
   * Whose decision it is to validate that ticket without waiting for anybody, "" when it
   * waits for its review. The ticket's own word first, read now so that a change made
   * during its session is the one acted on; then the project's; then the file's.
   */
  forcedValidation(runner: Runner, kind: Kind | "", project: string, ticket = ""): "" | "ticket" | "project" | "global" {
    if (!kind) return ""
    return quietly("", () => {
      const asked = ticket ? getTicket(this.#board, ticket)?.validation : ""
      if (asked === "forced") return "ticket"
      if (asked === "free") return ""
      const own = this.validation(project)
      if (own) return own[kind] ? "project" : ""
      return forcesValidation(runner, kind) ? "global" : ""
    })
  }

  // -- a yes, a no, or the file's word -------------------------------------

  ideas(project: string): boolean | null {
    return word(this.#held(project)["ideas"])
  }

  setIdeas(project: string, name: string, value: boolean | null): void {
    this.#set(project, name, "ideas", value ?? undefined)
  }

  /** What each project that says its own word about ideas says, by project id. */
  everyIdeas(): Map<string, boolean> {
    return new Map(
      this.#every().flatMap(({ id, held }) => {
        const own = word(held["ideas"])
        return own === null ? [] : [[id, own] as const]
      }),
    )
  }

  selfReview(project: string): boolean | null {
    return word(this.#said(project, "self_review"))
  }

  setSelfReview(project: string, name: string, value: boolean | null): void {
    this.#set(project, name, "self_review", value ?? undefined)
  }

  localCi(project: string): LocalCi {
    const own = this.#said(project, "local_ci")
    const { enabled, command }: Record<string, unknown> = typeof own === "object" ? { ...own } : {}
    return { enabled: word(enabled), command: line(command) }
  }

  setLocalCi(project: string, name: string, { enabled, command }: LocalCi): void {
    const held = { ...(enabled !== null && { enabled }), ...(trim(command) && { command: trim(command) }) }
    this.#set(project, name, "local_ci", Object.keys(held).length > 0 ? held : undefined)
  }

  browser(project: string): ProjectBrowser | null {
    const own = this.#said(project, "browser")
    return BROWSERS.find((one) => one === own) ?? null
  }

  setBrowser(project: string, name: string, value: ProjectBrowser | null): void {
    this.#set(project, name, "browser", value ?? undefined)
  }

  // -- what the project says of itself -------------------------------------

  /** Where its repository is on this machine, "" when it says nothing. */
  path(project: string): string {
    return line(this.#said(project, "path"))
  }

  setPath(project: string, name: string, value: string): void {
    this.#set(project, name, "path", trim(value) || undefined)
  }

  /** The command run in each fresh worktree, "" for the repository's own `.ponos/setup.sh`. */
  setup(project: string): string {
    return line(this.#said(project, "setup"))
  }

  setSetup(project: string, name: string, command: string): void {
    this.#set(project, name, "setup", trim(command) || undefined)
  }

  owningSetup(): { id: string; name: string; command: string }[] {
    return this.#every().flatMap(({ id, name, held }) => {
      const command = line(held["setup"])
      return command ? [{ id, name, command }] : []
    })
  }

  /** The keys the vault gives its sessions, `{VARIABLE: item}`. */
  vault(project: string): Record<string, string> {
    return granted(this.#said(project, "vault"))
  }

  setVault(project: string, name: string, entries: Readonly<Record<string, string>>): void {
    const kept = granted(
      Object.fromEntries(Object.entries(entries).map(([variable, item]) => [trim(variable), trim(item)])),
    )
    this.#set(project, name, "vault", Object.keys(kept).length > 0 ? kept : undefined)
  }

  /** What each project that grants keys of its own grants, by its name. */
  everyVault(): Record<string, Record<string, string>> {
    return Object.fromEntries(
      this.#every()
        .map(({ name, held }) => [name, granted(held["vault"])] as const)
        .filter(([, entries]) => Object.keys(entries).length > 0),
    )
  }

  /** What `notes.ts` reads and writes. Throws when the database does not read. */
  notes(project: string): Record<"kept" | "proposed" | "dropped", string[]> {
    const own = this.#held(project)["notes"]
    const held: Record<string, unknown> = typeof own === "object" && own !== null ? { ...own } : {}
    return { kept: texts(held["kept"]), proposed: texts(held["proposed"]), dropped: texts(held["dropped"]) }
  }

  setNotes(project: string, name: string, notes: Readonly<Record<string, readonly string[]>>): void {
    const said = Object.entries(notes).filter(([, held]) => held.length > 0)
    this.#set(project, name, "notes", said.length > 0 ? Object.fromEntries(said) : undefined)
  }

  preview(project: string): PreviewSetting {
    return previewSetting(this.#said(project, "preview"))
  }

  setPreview(project: string, name: string, setting: PreviewSetting): void {
    this.#set(project, name, "preview", setting.command && setting.url ? setting : undefined)
  }

  plan(project: string): PlanRule {
    return planRule(this.#said(project, "plan"))
  }

  setPlan(project: string, name: string, { priority, subtypes }: PlanRule): void {
    const held = { ...(priority !== null && { priority }), ...(subtypes.length > 0 && { subtypes }) }
    this.#set(project, name, "plan", Object.keys(held).length > 0 ? held : undefined)
  }

  diagnostic(project: string): DiagnosticAccess {
    return diagnosticAccess(this.#said(project, "diagnostic"))
  }

  setDiagnostic(project: string, name: string, access: DiagnosticAccess): void {
    const { mcp, hosts, urls, ready } = access
    this.#set(project, name, "diagnostic", mcp.length || hosts.length || urls.length || ready ? access : undefined)
  }
}

function validationOf(values: Readonly<Record<string, unknown>>): Validation {
  return Object.fromEntries(KINDS.map((kind) => [kind, Boolean(values[kind])])) as Validation
}
