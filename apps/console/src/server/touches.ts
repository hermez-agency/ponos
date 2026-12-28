/**
 * What a conversation's assistant touched on the board, told by the console and not guessed
 * from its words — `web/touches.py`. The page draws a card for each under the answer.
 *
 * - **A write is a touch only when somebody said where it came from.** The console is used by
 *   hand while a turn runs, and a card a person drags is not the assistant's: only a request
 *   that names its conversation (`X-Ponos-Chat`), or a tool of the MCP server, has an origin.
 * - **The card is taken at the write**: a deleted ticket has no page to read afterwards.
 */

import { bare } from "@ponos/core"
import { getWorkflow } from "@ponos/db"

import { ticketCard } from "./board.ts"
import type { PonosConsole } from "./console.ts"
import { originNow } from "./origin.ts"
import { projectRows } from "./projects.ts"

/** From the weakest to the strongest: an item touched twice in a turn keeps the stronger. */
const ACTIONS = ["modified", "created", "deleted"] as const
export type Action = (typeof ACTIONS)[number]
export type Kind = "ticket" | "schedule" | "project" | "goal" | "workflow"

export interface Card {
  kind: Kind
  id: string
  action: Action
  ref: string
  title: string
  project: string
  icon: object
  status: string
}

/** One card per item: the strongest action, the latest words. */
export function merged(held: Card[], card: Card): void {
  const at = held.findIndex(({ id, kind }) => id === card.id && kind === card.kind)
  const before = held[at]
  if (!before) held.push(card)
  else held[at] = ACTIONS.indexOf(card.action) >= ACTIONS.indexOf(before.action) ? card : { ...card, action: before.action }
}

const NO_ICON = { kind: "" }

/** The card of an item as it stands; null for one that is nowhere to be found. */
function cardOf(console: PonosConsole, kind: Kind, id: string, action: Action): Card | null {
  const card = { kind, id, action, ref: "", title: "", project: "", icon: NO_ICON, status: "" }
  const named = <Row extends { id: string }>(rows: readonly Row[]) => rows.find((row) => row.id === id)
  if (kind === "ticket") {
    const { column, project, project_icon: icon, public_id: ref, title } = ticketCard(console, id)
    return { ...card, ref, title, project, icon, status: column }
  }
  if (kind === "project") {
    const row = named(projectRows(console))
    return row ? { ...card, title: row.name, icon: row.icon } : null
  }
  if (kind === "goal") {
    const page = console.pages.query("goals").find((one) => bare(one.id) === id)
    return page ? { ...card, title: page.title } : null
  }
  const of = (project: string) => projectRows(console).find((one) => one.id === project)
  if (kind === "workflow") {
    const found = getWorkflow(console.board, id)
    if (!found) return null
    const project = of(found.project)
    return { ...card, title: found.name, project: project?.name ?? "", icon: project?.icon ?? NO_ICON }
  }
  const row = named(console.schedules.all().schedules)
  if (!row) return null
  const project = of(row.project_id)
  return { ...card, title: row.name, project: row.project, icon: project?.icon ?? NO_ICON }
}

/** A card that cannot be drawn is not worth the write it is about. */
function quietly(console: PonosConsole, kind: Kind, id: string, action: Action): Card | null {
  if (!id) return null
  try {
    return cardOf(console, kind, bare(id), action)
  } catch (error) {
    console.journal(`touches: no card for ${kind} ${id}`, error instanceof Error ? error : undefined)
    return null
  }
}

interface Touched<T> {
  kind: Kind
  action: Action
  /** The item, or how to find it in what the write answered when it did not exist before. */
  id: string | ((made: Awaited<T>) => string)
}

/** Do a write, and say what it touched to the conversation that asked for it, if one did. */
export function touching<T>(console: PonosConsole, { action, id, kind }: Touched<T>, write: () => T): T {
  const origin = originNow()
  if (!origin) return write()
  const deleted = action === "deleted"
  const before = deleted && typeof id === "string" ? quietly(console, kind, id, action) : null
  const tell = (made: Awaited<T>) => {
    const card = deleted ? before : quietly(console, kind, typeof id === "string" ? id : id(made), action)
    if (card) console.chats.touch(card, origin)
    return made
  }
  const done = write()
  if (done instanceof Promise) return done.then(tell) as T
  tell(done as Awaited<T>)
  return done
}
