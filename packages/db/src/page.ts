/**
 * The words every part of the runner reads the board with — `store.py`.
 *
 * `ponos.db` holds the board: the tickets (`tickets.ts`, served by `ledger.ts`) and the
 * pages that are not tickets (`pages.ts`). Both hand over the same `Page`, whose
 * properties are plain values under the board's own column names. What the Python wrapped
 * each value in — `{"type": "select", "select": {"name": …}}` — was the shape of a board
 * service it no longer talks to, unwrapped again by every reader; nothing keeps it on the
 * disk, so it is not carried over.
 */

import {
  BLOCK_CODES,
  CI_LABELS,
  describeSubtype,
  EFFORTS,
  MODEL_FAMILIES,
  type Property,
  PROPERTIES,
  STATUSES,
  SUBTYPES,
  trim,
  TYPES,
} from "@ponos/core"

import { stamp } from "./clock.ts"

/** The board could not be read or written: whoever catches this asks “did the board answer?”. */
export class StoreError extends Error {}

/**
 * The board answered, and the page asked for is not on it. Told apart because asking
 * again changes nothing: the console says “not there” rather than offering to retry.
 */
export class Missing extends StoreError {}

export const COLLECTIONS = ["tickets", "projects", "agents", "schedules", "goals"] as const
export type Collection = (typeof COLLECTIONS)[number]

/** What a column holds. */
export type PropertyKind =
  | "title"
  | "rich_text"
  | "select"
  | "url"
  | "number"
  | "checkbox"
  | "date"
  | "relation"

export type PropertyValue = string | number | boolean | string[]

/** What a caller writes in a column; null and undefined are nothing. */
export type Writing = PropertyValue | Date | null | undefined

/** The two pictures a page carries beside its properties, neither of them a column. */
export const PICTURE_SLOTS = ["cover", "icon"] as const
export type PictureSlot = (typeof PICTURE_SLOTS)[number]
export type Picture = { url: string } | { emoji: string }

/** What a page's cover or icon is to become; null is the picture going away. */
export type NewPicture = Picture | { data: Uint8Array; type: string } | null

export interface Page {
  id: string
  url: string
  title: string
  /** Under the board's column names; a column with nothing in it is not here. */
  properties: Readonly<Record<string, PropertyValue>>
  created: string
  edited: string
  collection: Collection | "context"
  /** `PON-142`; "" for a page that is not a ticket. */
  public_id: string
  /** What the ticket delivered, "" for a page that is not one. */
  result: string
  cover: Picture | null
  icon: Picture | null
}

/**
 * One comment, and what it takes to answer it where it was written: `discussion` is its
 * thread, `author` how the runner tells its own words from yours.
 */
export interface Comment {
  id: string
  text: string
  at: string
  discussion: string
  author: string
}

/** The board's own shape, and the page every ticket starts from. */
export interface Workspace {
  context: string
  warnings: string[]
}

/** A property's value, null when the page has none. */
export function read(page: Page, name: string): PropertyValue | null {
  return Object.hasOwn(page.properties, name) ? (page.properties[name] ?? null) : null
}

/** A value as a column of that kind reads back, undefined for nothing. */
export function kept(kind: PropertyKind, value: Writing): PropertyValue | undefined {
  if (value === null || value === undefined) return undefined
  if (value instanceof Date) return stamp(value)
  switch (kind) {
    case "relation":
      return (Array.isArray(value) ? value : [String(value)]).filter(Boolean)
    case "checkbox":
      return Boolean(value)
    case "number":
      return typeof value === "number" ? value : undefined
    case "url":
      return String(value) || undefined
    case "title":
    case "rich_text":
      return trim(String(value))
    case "select":
    case "date":
      return String(value)
  }
}

const COLUMNS: Record<Collection, Partial<Record<Property, PropertyKind>>> = {
  tickets: {
    status: "select",
    agent: "rich_text",
    progress: "rich_text",
    session: "url",
    pull_request: "url",
    model: "select",
    effort: "select",
    priority: "number",
    cost: "number",
    duration: "number",
    due: "date",
    waiting: "checkbox",
    plan: "checkbox",
    type: "select",
    block: "select",
    ci: "select",
    subtype: "select",
    on: "rich_text",
    project: "relation",
    role: "relation",
    after: "relation",
    goal: "relation",
  },
  projects: {},
  agents: { model: "select" },
  // The recipe for a ticket and how often it is born: what you fill in, then the three
  // columns a pass writes back.
  schedules: {
    cadence: "select",
    at: "rich_text",
    day: "rich_text",
    active: "checkbox",
    next_run: "date",
    last_run: "date",
    model: "select",
    effort: "select",
    priority: "number",
    type: "select",
    subtype: "select",
    last_ticket: "relation",
    project: "relation",
    goal: "relation",
    on: "rich_text",
    validation: "select",
    workflow: "rich_text",
  },
  goals: {},
}

/** The columns no other part of the board shares, under the name they are kept with. */
const OWN: Partial<Record<Collection, Record<string, PropertyKind>>> = {
  projects: { Repository: "rich_text", Path: "rich_text", Shelved: "checkbox" },
  // The tickets point at the goal, never the other way round.
  goals: {
    Description: "rich_text",
    Critère: "rich_text",
    Échéance: "date",
    Statut: "select",
    Priorité: "number",
    Projets: "relation",
  },
}

/** Each collection's columns and what they hold: the one place the board is declared. */
export const SHAPE = Object.fromEntries(
  COLLECTIONS.map((collection) => {
    const shared = Object.entries(COLUMNS[collection]).map(([key, kind]) => [PROPERTIES[key as Property], kind])
    return [collection, { Name: "title", ...Object.fromEntries(shared), ...OWN[collection] }]
  }),
) as Record<Collection, Readonly<Record<string, PropertyKind>>>

/** The box on a project's page that puts it away: « Archivé » in the console. */
export const SHELVED = "Shelved"

export function isShelved(page: Page): boolean {
  return read(page, SHELVED) === true
}

/** The kind of a column; one the board does not declare is still one somebody typed: text. */
export function kindOfColumn(collection: Collection | "context", name: string): PropertyKind {
  if (collection === "context") return "rich_text"
  return SHAPE[collection][name] ?? "rich_text"
}

/** The values a select of the tickets offers, in the board's order; none for another column. */
export function options(name: string): string[] {
  const offered: Record<string, readonly string[]> = {
    [PROPERTIES.status]: STATUSES,
    [PROPERTIES.model]: MODEL_FAMILIES,
    [PROPERTIES.effort]: EFFORTS,
    // From the most harmless road to the most guarded one.
    [PROPERTIES.type]: [TYPES.writing, TYPES.diagnostic, TYPES.code, TYPES.external, TYPES.publication],
    [PROPERTIES.block]: BLOCK_CODES,
    [PROPERTIES.ci]: Object.values(CI_LABELS),
    [PROPERTIES.subtype]: SUBTYPES.map((key) => describeSubtype(key).option),
  }
  return Object.hasOwn(offered, name) ? [...(offered[name] ?? [])] : []
}

/** How many paragraphs a text holds, for the reports that count what they wrote. */
export function paragraphs(markdown: string): number {
  return markdown.split("\n\n").filter((part) => trim(part)).length
}
