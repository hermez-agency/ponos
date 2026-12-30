/**
 * The task, the project, the goal and the workflow a client names, as a person would: by a name or an id,
 * whatever its case and accents. One nobody has is refused with those there are.
 */

import { bare, foldName, head, length, trim } from "@ponos/core"
import { parsePublicId } from "@ponos/db"

import type { Card } from "../board.ts"
import type { PonosConsole } from "../console.ts"
import { type ProjectRow, projectRows } from "../projects.ts"
import { workflowsView } from "../views.ts"
import { ToolError } from "./tool.ts"

/** The most a list hands over. */
export const LISTED_MOST = 200
/** A shorter start of an id would name a task by chance. */
const SHORTEST_START = 6

const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name).join(", ") || "aucun"

export function projectOf(console: PonosConsole, reference: string): ProjectRow {
  const wanted = trim(reference)
  const rows = projectRows(console)
  const found = rows.find(({ id, name }) => bare(wanted).toLowerCase() === id || foldName(wanted) === foldName(name))
  if (!found) throw new ToolError(`Aucun projet « ${wanted} ». Projets connus : ${names(rows)}.`)
  return found
}

/** Its id, "" for no project said. */
export function projectIdOf(console: PonosConsole, reference = ""): string {
  return reference ? projectOf(console, reference).id : ""
}

/** The goals, counted on a board read now. */
export function goalsNow(console: PonosConsole) {
  console.drawing.read()
  return console.goals.all()
}

export function goalOf(console: PonosConsole, reference: string) {
  const wanted = trim(reference)
  const { goals } = goalsNow(console)
  const found = goals.find(({ id, name }) => bare(wanted).toLowerCase() === id || wanted.toLowerCase() === name.toLowerCase())
  if (!found) throw new ToolError(`Aucun objectif « ${wanted} ». Objectifs connus : ${names(goals)}.`)
  return found
}

/** Its id, "" for no goal said. */
export function goalIdOf(console: PonosConsole, reference = ""): string {
  return trim(reference) ? goalOf(console, reference).id : ""
}

/** The id of the workflow a schedule launches, "" for none said: two may have one name, which then names neither. */
export function workflowIdOf(console: PonosConsole, reference = ""): string {
  const wanted = trim(reference)
  if (!wanted) return ""
  const { workflows } = workflowsView(console)
  const exact = workflows.filter(({ id }) => id === bare(wanted).toLowerCase())
  const [found, another] = exact.length > 0 ? exact : workflows.filter(({ name }) => foldName(name) === foldName(wanted))
  if (!found) throw new ToolError(`Aucun workflow « ${wanted} ». Workflows connus : ${names(workflows)}.`)
  if (another) throw new ToolError(`« ${wanted} » désigne plusieurs workflows : donner l'identifiant (list_workflows).`)
  return found.id
}

/** The board's card for a task, found by its public, long or short id. */
export function cardOf(console: PonosConsole, reference: string): Card {
  const { tickets } = console.drawing.read()
  const none = () => new ToolError(`Aucune tâche « ${reference} ».`)
  const named = parsePublicId(reference)
  if (named) {
    const found = tickets.find((card) => card.public_id === `${named.prefix}-${named.number}`)
    if (!found) throw none()
    return found
  }
  const wanted = bare(reference).toLowerCase().replace(/[^0-9a-f]/g, "")
  if (!wanted) throw new ToolError("Donner l'identifiant d'une tâche, tel que list_tasks le renvoie.")
  const exact = tickets.filter((card) => card.id === wanted || card.short === wanted)
  const starting = wanted.length >= SHORTEST_START ? tickets.filter((card) => card.id.startsWith(wanted)) : []
  const [found, another] = exact.length > 0 ? exact : starting
  if (!found) throw none()
  if (another) throw new ToolError(`« ${reference} » désigne plusieurs tâches : donner l'identifiant long.`)
  return found
}

export const titleOf = ({ title }: Pick<Card, "title">) => title || "(sans titre)"

/** A card of the board, as a task: what any board says, and nothing of how it is kept. */
export function taskShown(card: Card) {
  return {
    id: card.id,
    short: card.short,
    public_id: card.public_id,
    title: titleOf(card),
    project: card.project,
    goal: card.goal,
    status: card.column,
    waiting_for_you: card.column === "blocked",
    type: card.type,
    priority: card.priority,
    pull_request: card.pull_request,
    cost_usd: card.cost,
    scheduled: card.scheduled,
    after: card.after.map(({ id, public_id, title, column }) => ({ id: public_id || id, title, status: column })),
    created: card.created,
    edited: card.edited,
  }
}

/** A text cut to what one answer carries. */
export function shortened(text: string, limit: number): string {
  return length(text) <= limit ? text : `${head(text, limit).trimEnd()}…`
}
