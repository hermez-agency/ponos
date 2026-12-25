/**
 * What a project declares about its own tickets, in the shapes `ponos.db` keeps:
 * `planning.Rule`, `preview.Setting` and `diagnostic.Access`.
 *
 * Read leniently, because it is read at every ticket and what an older version kept must
 * still read: a part that does not have the shape of what it says is left out. Only
 * `checkedAccess` refuses, when somebody saves.
 */

import { Invalid } from "./invalid.ts"
import { HIGHEST_PRIORITY, LOWEST_PRIORITY } from "./priority.ts"
import { type Subtype, SUBTYPES } from "./subtypes.ts"
import { flat, said, trim, trimEnd } from "./text.ts"

function fields(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? { ...value } : {}
}

/** When a project ticks « Plan d'abord » by itself: either is enough, neither ticks nothing. */
export interface PlanRule {
  /** The lowest score planned first, null for no threshold. */
  priority: number | null
  subtypes: Subtype[]
}

export function planRule(value: unknown): PlanRule {
  const { priority, subtypes } = fields(value)
  const inRange = typeof priority === "number" && priority >= LOWEST_PRIORITY && priority <= HIGHEST_PRIORITY
  const named: unknown[] = Array.isArray(subtypes) ? subtypes : []
  return {
    priority: inRange ? Math.trunc(priority) : null,
    subtypes: [...new Set(named)].filter((key): key is Subtype => SUBTYPES.some((one) => one === key)),
  }
}

/** Whether a ticket of that score and that sub-type starts with a plan. */
export function plansFirst({ priority, subtypes }: PlanRule, score: number, subtype: Subtype | ""): boolean {
  return (priority !== null && score >= priority) || (subtype !== "" && subtypes.includes(subtype))
}

/** What is started to photograph a project's pages; without a command and an address, nothing is. */
export interface PreviewSetting {
  command: string
  url: string
  pages: string[]
}

/** How many pages one preview visits. */
export const MAX_PREVIEW_PAGES = 6

export function previewSetting(value: unknown): PreviewSetting {
  const { command, url, pages } = fields(value)
  const address = typeof url === "string" ? trim(url) : ""
  if (typeof command !== "string" || !/^https?:\/\/(?:[^/?#]*@)?[^/?#:@]/i.test(address)) {
    return { command: "", url: "", pages: ["/"] }
  }
  const listed = (Array.isArray(pages) ? pages : [])
    .flatMap((page: unknown) => (typeof page === "string" && trim(page) ? [trim(page)] : []))
    .slice(0, MAX_PREVIEW_PAGES)
  return { command: trim(command), url: trimEnd(address, "/"), pages: listed.length > 0 ? listed : ["/"] }
}

/** A machine a diagnostic may open a shell on, and the vault entry that opens it. */
export interface DiagnosticHost {
  address: string
  entry: string
  label: string
}

/** What a project lets its diagnostics reach, and where their fix tickets land. */
export interface DiagnosticAccess {
  mcp: string[]
  hosts: DiagnosticHost[]
  urls: string[]
  /** Fix tickets straight in Ready rather than in the drafts. */
  ready: boolean
}

/** No more of each than a person types by hand. */
const MOST = 20
const ADDRESS = /^(?:[A-Za-z0-9._-]+@)?[A-Za-z0-9.-]+(?::\d{1,5})?$/
const ENTRY = /^[A-Za-z_][A-Za-z0-9_]*$/
const SERVER = /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}$/

/** What somebody saves about a project, refused in words they can act on. */
export class DeclarationRefused extends Invalid {}

function isWebAddress(text: string): boolean {
  return /^https?:\/\/[^\s/]+/.test(text) && !text.includes(" ")
}

function texts(value: unknown): string[] {
  const parts: unknown[] = typeof value === "string" ? value.split(/[,\n]/) : Array.isArray(value) ? value : []
  return [...new Set(parts.map((part) => trim(said(part))))].filter(Boolean).slice(0, MOST)
}

function hostOf(value: unknown): DiagnosticHost {
  const { address, entry, label } = fields(value)
  return { address: trim(said(address)), entry: trim(said(entry)), label: flat(said(label)) }
}

function hostProblem({ address, entry }: DiagnosticHost): string {
  if (!ADDRESS.test(address)) return `“${address}” is not an SSH address (user@host)`
  return entry && !ENTRY.test(entry) ? `“${entry}” is not the name of a vault entry` : ""
}

export function diagnosticAccess(value: unknown): DiagnosticAccess {
  const { mcp, hosts, urls, ready } = fields(value)
  return {
    mcp: texts(mcp).filter((name) => SERVER.test(name)),
    hosts: (Array.isArray(hosts) ? hosts : [])
      .map(hostOf)
      .filter((host) => !hostProblem(host))
      .slice(0, MOST),
    urls: texts(urls).filter(isWebAddress),
    ready: ready === true,
  }
}

/** The same, refused with the reason when one part of it is wrong. */
export function checkedAccess(value: unknown): DiagnosticAccess {
  const { mcp, hosts, urls } = fields(value)
  const server = texts(mcp).find((name) => !SERVER.test(name))
  if (server !== undefined) throw new DeclarationRefused(`“${server}” is not the name of an MCP server`)
  const url = texts(urls).find((one) => !isWebAddress(one))
  if (url !== undefined) throw new DeclarationRefused(`“${url}” is not an http or https address`)
  if (hosts && !Array.isArray(hosts)) throw new DeclarationRefused("hosts is a list")
  for (const host of Array.isArray(hosts) ? hosts : []) {
    const problem = hostProblem(hostOf(host))
    if (problem) throw new DeclarationRefused(problem)
  }
  return diagnosticAccess(value)
}
