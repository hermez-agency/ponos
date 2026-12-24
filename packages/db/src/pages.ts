/**
 * The pages that are not tickets: projects, agents, goals, schedules, and the standing
 * context — `pages.py`.
 *
 * **Properties are kept flat, under the board's own names**: one JSON object a page, read
 * back with the kind `SHAPE` declares for the column.
 *
 * **Nothing is ever deleted.** `trash` sets a flag; every read leaves the page out.
 *
 * **Pictures are files.** One uploaded from the console is written beside `ponos.db`, and
 * the page keeps its `file://` address.
 */

import { randomUUID } from "node:crypto"
import { readdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

import { bare, isHeading, lines, PROPERTIES, said, STATUSES, trim } from "@ponos/core"
import { and, asc, eq, sql } from "drizzle-orm"

import { preciseStamp } from "./clock.ts"
import type { Database, Orm } from "./database.ts"
import { privateDir, writePrivate } from "./disk.ts"
import {
  type Collection,
  type Comment,
  kept,
  kindOfColumn,
  Missing,
  type NewPicture,
  type Page,
  paragraphs,
  type Picture,
  type PictureSlot,
  type PropertyValue,
  read,
  StoreError,
  type Workspace,
  type Writing,
} from "./page.ts"
import { boardComments, boardPages } from "./schema.ts"

/** The one page that is in no collection, by the name it answers to. */
export const CONTEXT_PAGE = "context"

/** The name the runner's own words are signed with. */
export const RUNNER_NAME = "ponos"

/** What a browser can show, and nothing it would run: no SVG, which is a document. */
const PICTURES: Readonly<Record<string, string>> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
}

type Row = typeof boardPages.$inferSelect

export function newId(): string {
  return randomUUID().replaceAll("-", "")
}

/** A JSON object of a column; empty for whatever does not read as one. */
export function loads(text: string): Record<string, unknown> {
  try {
    const found: unknown = JSON.parse(text || "{}")
    return typeof found === "object" && found !== null && !Array.isArray(found) ? { ...found } : {}
  } catch {
    return {}
  }
}

/**
 * A stored cover or icon. A URL is somebody else's image, or a `file://` one of ours; a
 * short line with neither a dot nor a slash is an emoji, and only an icon may be one.
 */
function picture(slot: PictureSlot, value: string): Picture | null {
  const text = trim(value)
  if (/^(https?|file):\/\//.test(text)) return { url: text }
  if (slot === "icon" && text && Array.from(text).length <= 16 && !/[./\\]/.test(text)) return { emoji: text }
  return null
}

function pageOf(row: Row): Page {
  const collection = row.collection as Page["collection"]
  const properties: Record<string, PropertyValue> = { Name: trim(row.title) }
  for (const [name, value] of Object.entries(loads(row.properties))) {
    const held = kept(kindOfColumn(collection, name), value as Writing)
    if (held !== undefined) properties[name] = held
  }
  return {
    id: row.id,
    url: `ponos://page/${row.id}`,
    title: trim(row.title),
    properties,
    created: row.created,
    edited: row.edited,
    collection,
    public_id: "",
    result: "",
    cover: picture("cover", row.cover),
    icon: picture("icon", row.icon),
  }
}

/** Property values, reduced to what the JSON object holds: a relation bare, a date ISO. */
function valuesOf(collection: Page["collection"], values: Readonly<Record<string, Writing>>): Record<string, PropertyValue> {
  const found: Record<string, PropertyValue> = {}
  for (const [name, value] of Object.entries(values)) {
    const held = kept(kindOfColumn(collection, name), value)
    if (held !== undefined) found[name] = Array.isArray(held) ? held.map(bare) : held
  }
  return found
}

/** The part of a page headed by one of `titles` and all after it replaced; appended without one. */
export function withSection(body: string, titles: readonly string[], markdown: string): string {
  const all = lines(trim(body))
  const cut = all.findIndex((line) => isHeading(line, titles))
  const above = trim(all.slice(0, cut < 0 ? all.length : cut).join("\n"))
  return trim(`${above}\n\n${trim(markdown)}`)
}

export class Pages {
  readonly #board: Database
  readonly #mask: (text: string) => string

  /** `mask` is the vault's: the database is a door like the others. */
  constructor(board: Database, mask: (text: string) => string) {
    this.#board = board
    this.#mask = mask
  }

  // -- reading -------------------------------------------------------------

  query(collection: Collection, where: (page: Page) => boolean = () => true): Page[] {
    const rows = this.#board.read((orm) =>
      orm
        .select()
        .from(boardPages)
        .where(and(eq(boardPages.collection, collection), eq(boardPages.trashed, false)))
        .orderBy(asc(boardPages.created), asc(boardPages.id))
        .all(),
    )
    return rows.map(pageOf).filter(where)
  }

  page(id: string): Page {
    return pageOf(this.#board.read((orm) => this.#row(orm, id)))
  }

  /** A page's body: already Markdown, so already what an agent reads. */
  text(id: string): string {
    return trim(this.#board.read((orm) => this.#row(orm, id)).body)
  }

  /** Every value that column carries, after the ones the board declares. */
  options(collection: Collection, name: string): string[] {
    const declared: string[] = name === PROPERTIES.status ? [...STATUSES] : []
    const carried = this.query(collection).map((page) => read(page, name))
    return [...new Set([...declared, ...carried.filter((value) => typeof value === "string" && value !== "")])] as string[]
  }

  /** The discussion of one page, oldest first. */
  comments(id: string): Comment[] {
    const rows = this.#board.read((orm) =>
      orm
        .select()
        .from(boardComments)
        .where(eq(boardComments.page, bare(id)))
        .orderBy(sql`rowid`)
        .all(),
    )
    return rows.map(({ id: comment, at, author, discussion, body }) => ({ id: comment, at, author, discussion, text: body }))
  }

  workspace(): Workspace {
    const context = this.context()
    const warnings = context ? [] : ["the standing context is empty — nothing about you reaches the agent"]
    return { context, warnings }
  }

  #row(orm: Orm, id: string): Row {
    if (!bare(id)) throw new StoreError("no page id to look for")
    const row = orm
      .select()
      .from(boardPages)
      .where(and(eq(boardPages.id, bare(id)), eq(boardPages.trashed, false)))
      .get()
    if (!row) throw new Missing(`no such page: ${id}`)
    return row
  }

  // -- writing -------------------------------------------------------------

  /** A new page in a collection, and its identifier. */
  create(collection: Collection, title: string, values: Readonly<Record<string, Writing>> = {}, id = ""): string {
    const [identifier, now] = [bare(id) || newId(), preciseStamp()]
    const properties = JSON.stringify(valuesOf(collection, values))
    this.#board.write((orm) =>
      orm
        .insert(boardPages)
        .values({ id: identifier, collection, title: trim(title), properties, created: now, edited: now })
        .run(),
    )
    return identifier
  }

  /** Write properties by name. The title is one like the others. */
  update(id: string, values: Readonly<Record<string, Writing>>): void {
    if (Object.keys(values).length === 0) return
    this.#change(id, (row) => {
      const { Name: title = row.title, ...rest } = valuesOf(row.collection as Page["collection"], values)
      return { title: said(title), properties: JSON.stringify({ ...loads(row.properties), ...rest }) }
    })
  }

  #change(id: string, change: (row: Row) => Partial<Row> | null): void {
    this.#board.write((orm) => {
      const row = this.#row(orm, id)
      const changed = change(row)
      if (!changed) return
      orm
        .update(boardPages)
        .set({ ...changed, edited: preciseStamp() })
        .where(eq(boardPages.id, row.id))
        .run()
    })
  }

  /** A page's cover or icon, written beside the database, and the page as it now is. */
  setPicture(id: string, slot: PictureSlot, given: NewPicture): Page {
    this.#change(id, (row) => {
      const folder = join(dirname(this.#board.location), "pictures")
      if (given && "emoji" in given && slot !== "icon") throw new StoreError("a cover is an image, not an emoji")
      const suffix = given && "data" in given ? PICTURES[trim(given.type.split(";", 1)[0] ?? "").toLowerCase()] : ""
      if (suffix === undefined) {
        throw new StoreError(`${(given && "type" in given && given.type) || "that file"} is not an image this board keeps`)
      }
      privateDir(folder)
      for (const name of readdirSync(folder)) {
        if (name.startsWith(`${row.id}.${slot}.`)) rmSync(join(folder, name), { force: true })
      }
      if (!given) return { [slot]: "" }
      if ("url" in given) return { [slot]: given.url }
      if ("emoji" in given) return { [slot]: given.emoji }
      const target = join(folder, `${row.id}.${slot}${suffix}`)
      writePrivate(target, given.data)
      return { [slot]: pathToFileURL(target).href }
    })
    return this.page(id)
  }

  /** Take a page off the board: flagged, not removed. */
  trash(id: string): void {
    this.#board.write((orm) =>
      orm.update(boardPages).set({ trashed: true }).where(eq(boardPages.id, this.#row(orm, id).id)).run(),
    )
  }

  /** Add to a page's body; how many paragraphs that was. */
  append(id: string, markdown: string): number {
    return this.#rewrite(id, markdown, (body) => trim(`${body}\n\n${trim(markdown)}`))
  }

  /** Make a page's body say this and nothing else. */
  replace(id: string, markdown: string): number {
    return this.#rewrite(id, markdown, () => trim(markdown))
  }

  /** The body's last part rewritten, what is above it kept. */
  replaceSection(id: string, titles: readonly string[], markdown: string): number {
    return this.#rewrite(id, markdown, (body) => withSection(body, titles, markdown))
  }

  #rewrite(id: string, markdown: string, change: (body: string) => string): number {
    if (bare(id) === CONTEXT_PAGE) {
      this.setContext(change(this.context()))
    } else {
      this.#change(id, (row) => {
        const body = change(row.body)
        return body === trim(row.body) ? null : { body: this.#mask(body) }
      })
    }
    return paragraphs(markdown)
  }

  /** Say something on a page, into a thread or opening one. */
  comment(id: string, text: string, discussion = ""): void {
    const identifier = newId()
    this.#board.write((orm) => {
      const { id: page } = this.#row(orm, id)
      const words = { at: preciseStamp(), author: RUNNER_NAME, body: this.#mask(text) }
      orm
        .insert(boardComments)
        .values({ id: identifier, page, discussion: discussion || identifier, ...words })
        .run()
    })
  }

  // -- the standing context ------------------------------------------------

  context(): string {
    const row = this.#board.read((orm) =>
      orm.select({ body: boardPages.body }).from(boardPages).where(eq(boardPages.id, CONTEXT_PAGE)).get(),
    )
    return trim(row?.body ?? "")
  }

  setContext(text: string): void {
    const [body, now] = [this.#mask(trim(text)), preciseStamp()]
    this.#board.write((orm) =>
      orm
        .insert(boardPages)
        .values({ id: CONTEXT_PAGE, collection: "context", title: "Context", body, created: now, edited: now })
        .onConflictDoUpdate({ target: boardPages.id, set: { body, edited: now } })
        .run(),
    )
  }
}
