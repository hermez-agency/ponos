/**
 * What a ticket is done for, and how far each goal has gone — `web/goals.py`.
 *
 * How far is counted from the tickets, never kept: no column says it, and the board drawn
 * already does, column by column. Which tickets serve a goal is written on their side, one
 * write each: one the board refuses is said, and the others are still written.
 */

import { bare, givenPriority, Invalid, lines, priorityScore, PROPERTIES, trim } from "@ponos/core"
import { NotFound, type Page, read, StoreError, type Writing } from "@ponos/db"

import { text } from "./answers.ts"
import { goalIndex, projectIndex } from "./board.ts"
import type { PonosConsole } from "./console.ts"
import { touching } from "./touches.ts"

type Fields = Readonly<Record<string, unknown>>

/** Each column under the names it is found by, the board's own first: a goal was once written by hand. */
const COLUMNS = {
  description: ["Description", "description"],
  criterion: ["Critère", "Criterion", "critère"],
  due: ["Échéance", "Due", "échéance"],
  status: ["Statut", "Status", "statut"],
  priority: ["Priorité", "Priority", "priorité"],
}
const PROJECTS = "Projets"

function cell(page: Page, column: keyof typeof COLUMNS): string {
  return COLUMNS[column].map((name) => String(read(page, name) ?? "")).find(Boolean) ?? ""
}

/** A list of the form, as bare ids. */
function ids(value: unknown): string[] {
  if (!value) return []
  if (!Array.isArray(value)) throw new Invalid("Input should be a valid list")
  return value.map((one) => bare(text(one))).filter(Boolean)
}

export class Goals {
  readonly #console: PonosConsole

  constructor(console: PonosConsole) {
    this.#console = console
  }

  all() {
    const { drawing, pages, schedules } = this.#console
    const found = pages.query("goals").filter(({ title }) => title)
    const index = goalIndex(found)
    const projects = projectIndex(pages.query("projects"))
    const serving = Map.groupBy(drawing.served(true).tickets, (ticket) => text(ticket["goal_id"]))
    const recurring = Map.groupBy(schedules.rows(), ({ goal_id }) => goal_id)
    return {
      goals: found.map((page) => {
        const id = bare(page.id)
        const { active = true, projects: linked = [] } = index.get(id) ?? {}
        const known = linked.flatMap((one) => projects.get(one) ?? [])
        const tickets = serving.get(id) ?? []
        const ranked = cell(page, "priority")
        const counted = Map.groupBy(tickets, ({ column }) => column)
        return {
          id,
          name: page.title,
          url: page.url,
          description: cell(page, "description"),
          criterion: cell(page, "criterion"),
          due: cell(page, "due"),
          status: cell(page, "status"),
          active,
          priority: ranked ? priorityScore(ranked) : null,
          projects: known.map(({ name }) => name),
          project_ids: known.map((project) => project.id),
          tickets: Object.fromEntries([...counted].map(([column, held]) => [column, held.length])),
          linked: tickets.map((ticket) => ({
            id: ticket.id,
            short: text(ticket["short"]),
            public_id: text(ticket["public_id"]),
            title: text(ticket["title"]),
            column: ticket.column,
          })),
          recurrences: (recurring.get(id) ?? []).map((row) => ({ id: row.id, name: row.name, active: row.active })),
        }
      }),
      statuses: pages.options("goals", "Statut"),
      configured: true,
    }
  }

  /** A new one, written with the rest of its form: one whose form is refused leaves nothing behind. */
  create(given: Fields) {
    return touching(this.#console, { kind: "goal", action: "created", id: ({ id }) => id }, () => this.#create(given))
  }

  #create(given: Fields) {
    const name = trim(text(given["name"]))
    if (!name) throw new Invalid("a goal needs a name")
    const { pages } = this.#console
    const id = pages.create("goals", name)
    try {
      return { ...this.#save(id, { ...given, name }), name }
    } catch (error) {
      pages.trash(id)
      throw error
    }
  }

  save(id: string, given: Fields) {
    return touching(this.#console, { kind: "goal", action: "modified", id }, () => this.#save(id, given))
  }

  #save(id: string, given: Fields) {
    const { hub, pages, watch } = this.#console
    const written = this.#written(given)
    if (Object.keys(written).length === 0 && !("tickets" in given)) throw new Invalid("nothing to change")
    pages.update(id, written)
    const served = "tickets" in given ? this.#serve(bare(id), ids(given["tickets"])) : { written: [], failed: [] }
    // The cards name their goal.
    watch.nudge()
    hub.publish("goals", { saved: bare(id) })
    return { id: bare(id), ...served }
  }

  /** In the trash, where it can be brought back; the tickets that served it read as serving none. */
  delete(id: string) {
    return touching(this.#console, { kind: "goal", action: "deleted", id }, () => this.#delete(id))
  }

  #delete(id: string) {
    const { hub, pages, watch } = this.#console
    const goal = pages.query("goals").find((page) => page.title && bare(page.id) === bare(id))
    if (!goal) throw new NotFound(`no goal with id ${bare(id)}`)
    pages.trash(id)
    watch.nudge()
    hub.publish("goals", { deleted: bare(id) })
    return { id: bare(id), name: goal.title }
  }

  #written(given: Fields): Record<string, Writing> {
    const name = trim(text(given["name"]))
    if ("name" in given && !name) throw new Invalid("a goal needs a name")
    const words = (["description", "criterion", "due", "status"] as const).filter((key) => key in given)
    return {
      ...Object.fromEntries(words.map((key) => [COLUMNS[key][0], text(given[key])])),
      // The form sends every field back: an empty priority is one nobody gave.
      ...(trim(text(given["priority"])) && { [COLUMNS.priority[0] ?? ""]: givenPriority(given["priority"]) }),
      ...("projects" in given && { [PROJECTS]: ids(given["projects"]) }),
      ...(name && { Name: name }),
    }
  }

  /**
   * Make exactly these tickets the ones that point at the goal. One that pointed elsewhere is
   * moved, and one no longer listed is released only while it still points here.
   */
  #serve(goal: string, wanted: readonly string[]) {
    const { pages, tickets } = this.#console
    if (!pages.query("goals").some((page) => bare(page.id) === goal)) throw new NotFound(`no goal with id ${goal}`)
    const pointing = new Map(
      tickets.ledger.query("tickets").map((page) => {
        const linked = read(page, PROPERTIES.goal)
        return [bare(page.id), bare(String((Array.isArray(linked) ? linked[0] : linked) ?? ""))]
      }),
    )
    const taken = [...new Set(wanted)].filter((id) => pointing.get(id) !== goal).toSorted()
    const released = [...pointing].filter(([id, held]) => held === goal && !wanted.includes(id)).map(([id]) => id).toSorted()
    const written: string[] = []
    const failed: { id: string; error: string }[] = []
    for (const id of [...taken, ...released]) {
      try {
        tickets.ledger.update(id, { [PROPERTIES.goal]: taken.includes(id) ? [goal] : [] })
        written.push(id)
      } catch (error) {
        if (!(error instanceof StoreError)) throw error
        failed.push({ id, error: lines(error.message)[0] ?? "" })
      }
    }
    return { written, failed }
  }
}
