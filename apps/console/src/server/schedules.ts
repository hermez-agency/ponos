/**
 * What comes back on its own, as something you can change — `web/schedules.py`: the list, one
 * opened, one written.
 *
 * The console writes only what a schedule is written in, never what a pass writes back
 * (`Next`, `Last`): one you could edit is an occurrence you could make happen twice.
 */

import {
  allowedEffort,
  bare,
  cadenceOf,
  describeSubtype,
  givenEffort,
  givenPriority,
  givenValidation,
  Invalid,
  isProjectless,
  KINDS,
  type Kind,
  kindOf,
  localDay,
  localStamp,
  madeBySchedule,
  type MadeTicket,
  nextOccurrence,
  type Property,
  PROPERTIES,
  round,
  scheduleActivity,
  sortableTimestamp,
  subtype as subtypeNamed,
  subtypeOf,
  SUBTYPES,
  trim,
  TYPES,
} from "@ponos/core"
import {
  birthsBySchedule,
  getWorkflow,
  lastRunOf,
  nodeSettings,
  NotFound,
  occurrencesOf,
  ProjectSettings,
  readSchedule,
  reviewed,
  type Schedule,
  ticketsOfSchedule,
  unreviewedSchedules,
  upcomingOf,
  type Workflow,
  type Writing,
} from "@ponos/db"

import { Refusal, text } from "./answers.ts"
import { goalIndex } from "./board.ts"
import type { PonosConsole } from "./console.ts"
import { ideaCalendar } from "./idea-plan.ts"
import { touching } from "./touches.ts"
import type { BoardTicket } from "./watch.ts"

type Fields = Readonly<Record<string, unknown>>

const CALENDAR = ["cadence", "at", "day"] as const
const isKind = (word: string): word is Kind => KINDS.some((kind) => kind === word)

const minutes = (at: Date | null): string => (at ? localStamp(at, "minutes") : "")

/** What a row is drawn from beside itself, read once for all of them. */
interface Around {
  projects: ReadonlyMap<string, string>
  goals: ReturnType<typeof goalIndex>
  toReview: ReadonlySet<string>
  tickets: readonly ReturnType<typeof seen>[]
  settings: ProjectSettings
  now: Date
}

/** A ticket of the board as last drawn, and what a row says of it. */
function seen({ id, column, block, cost, ...said }: BoardTicket) {
  const [title, created] = [text(said["title"]), text(said["created"])]
  // Blocked for somebody's answer, rather than for Ponos.
  const asks = column === "blocked" && (block as { action?: unknown } | null)?.action === "answer"
  const ended = column === "done" || column === "cancelled" ? column : "running"
  const outcome = column === "blocked" ? (asks ? "blocked" : "failed") : ended
  const brief = { id, public_id: text(said["public_id"]), title, column, outcome, created }
  return { id, title, created, asks, cost: Number(cost ?? 0), brief }
}

const number = (value: unknown) => (typeof value === "number" ? value : null)

/** The same, as the page of the schedule that made it lists it. */
function made({ id, column, cost, duration, ...said }: BoardTicket): MadeTicket {
  const word = (key: string) => text(said[key])
  return {
    id,
    short: word("short"),
    public_id: word("public_id"),
    title: word("title"),
    url: word("url"),
    status: word("status"),
    column,
    created: word("created"),
    cost: number(cost),
    duration: number(duration),
    pull_request: word("pull_request"),
  }
}

export class Schedules {
  readonly #console: PonosConsole
  readonly #launching = new Set<string>()

  constructor(console: PonosConsole) {
    this.#console = console
  }

  // -- reading ---------------------------------------------------------------

  rows(): ReturnType<Schedules["row"]>[] {
    const { board, drawing, pages } = this.#console
    const around = {
      projects: new Map(this.#console.projects().map(({ id, name }) => [id, name])),
      goals: goalIndex(pages.query("goals")),
      toReview: unreviewedSchedules(board),
      tickets: drawing.drawn.map(seen),
      settings: new ProjectSettings(board),
      now: new Date(),
    }
    // In the order of the board: that order is somebody's.
    return pages.query("schedules").map((page) => this.row(readSchedule(page), around))
  }

  /**
   * The schedules, and why none may fire: `runner.schedule`. The form's choices, and the
   * passes that find ideas, drawn on the same calendar and set elsewhere.
   */
  all() {
    return {
      enabled: this.#console.config.runner.schedule,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      database: true,
      schedules: this.rows(),
      ideas_pass: ideaCalendar(this.#console),
      choices: {
        type: KINDS.map((kind) => ({ value: kind, label: TYPES[kind] })),
        subtype: SUBTYPES.map((key) => ({ value: key, label: describeSubtype(key).label })),
      },
    }
  }

  /** One, with the brief that is copied under every ticket it makes: twenty rows do not read twenty pages. */
  one(id: string) {
    return { ...this.#row(id), body: this.#console.pages.text(id) }
  }

  #row(id: string) {
    const row = this.rows().find((one) => one.id === bare(id))
    if (!row) throw new NotFound(`no schedule with id ${bare(id)}`)
    return row
  }

  /**
   * What one made: its tickets, its passes, and their figures. A birth from before the lines
   * were kept is one the history says, under the schedule's page or the name it had.
   */
  activity(id: string) {
    const { board, drawing } = this.#console
    const row = this.#row(id)
    const occurrences = occurrencesOf(board, id)
    const born = birthsBySchedule(board).filter(({ schedule, name }) => (schedule ? schedule === row.id : name === row.name))
    return scheduleActivity({
      name: row.name,
      tickets: drawing.served(true).tickets.map(made),
      recorded: [...born, ...occurrences].map(({ ticket }) => ticket).concat(row.ticket).filter(Boolean),
      occurrences,
      launched: ticketsOfSchedule(board, id),
    })
  }

  row(schedule: Schedule, around: Around) {
    const { board } = this.#console
    const { projects, goals, toReview, now } = around
    const id = bare(schedule.page.id)
    const workflow = schedule.workflow ? getWorkflow(board, schedule.workflow) : null
    const last = schedule.workflow ? lastRunOf(board, id) : null
    // One that launches a workflow is for its project, whatever the row still says of an earlier one.
    const launched = workflow && !isProjectless(workflow.project) ? workflow.project : ""
    const project = bare(schedule.workflow ? launched : schedule.project)
    const goal = goals.get(bare(schedule.goal))
    return {
      ...(schedule.workflow && {
        workflow: schedule.workflow,
        workflow_name: workflow?.name ?? "",
        workflow_lost: !workflow,
        ...(last && { last_run: { id: last.id, status: last.status, created: last.created_at, ended: last.ended_at } }),
      }),
      id,
      name: schedule.name,
      url: schedule.page.url,
      cadence: schedule.cadence,
      at: schedule.at,
      day: schedule.day,
      active: schedule.active,
      next: minutes(upcomingOf(schedule, now)),
      last: minutes(schedule.last),
      ticket: bare(schedule.lastTicket),
      project: projects.get(project) ?? "",
      project_id: project,
      model: schedule.model,
      effort: schedule.effort,
      priority: schedule.priority,
      on: schedule.on,
      validation: schedule.validation,
      type: kindOf(schedule.kind),
      subtype: subtypeOf(schedule.subtype),
      problem: schedule.problem,
      goal: goal?.name ?? "",
      goal_id: bare(schedule.goal),
      // Deleted or over: its tickets are born without one.
      goal_lost: schedule.goal !== "" && !goal?.active,
      review: toReview.has(id),
      unreviewed: this.#unreviewed(schedule, workflow, around.settings),
      ...this.#standing(schedule, around),
    }
  }

  /** Whether its tickets are validated unread: its own word first, then the project's or the file's. */
  #unreviewed(schedule: Schedule, workflow: Workflow | null, settings: ProjectSettings): boolean {
    const { runner } = this.#console.config
    // The tickets are the workflow's, each born with the word of its step: one of them unread is enough.
    if (schedule.workflow) {
      const steps = workflow?.graph.nodes.filter(({ type }) => type === "prompt").map(nodeSettings) ?? []
      return steps.some(({ kind, validation }) => {
        if (validation) return validation === "forced"
        return settings.forcedValidation(runner, kind || "code", workflow?.project ?? "") !== ""
      })
    }
    if (schedule.validation === "forced") return true
    if (schedule.validation === "free") return false
    return settings.forcedValidation(runner, kindOf(schedule.kind) || "code", schedule.project) !== ""
  }

  /**
   * What its tickets came to, from the board as last drawn, which a list is not worth reading
   * again for: nothing is said before the first drawing.
   */
  #standing({ lastTicket, name, page }: Schedule, { tickets, now }: Around) {
    if (tickets.length === 0) return {}
    const { board } = this.#console
    const recorded = [
      ...occurrencesOf(board, page.id).map(({ ticket }) => ticket),
      ...ticketsOfSchedule(board, page.id),
      lastTicket,
    ]
    const mine = madeBySchedule(name, tickets, recorded.filter(Boolean)).toSorted(
      (one, other) => sortableTimestamp(other.created).getTime() - sortableTimestamp(one.created).getTime(),
    )
    const month = localStamp(now).slice(0, 7)
    const costs = mine.filter(({ created }) => localDay(created).startsWith(month)).map(({ cost }) => cost)
    const [latest, waits] = [mine[0], mine.find(({ asks }) => asks)]
    return {
      month_cost: round(costs.reduce((sum, cost) => sum + cost, 0) * 100) / 100,
      ...(latest && { latest: latest.brief }),
      ...(waits && { waiting: waits.brief }),
    }
  }

  // -- its life ----------------------------------------------------------------

  /** Off the board and into its trash: no pass reads it any more, and what it made is not touched. */
  delete(id: string): { id: string; name: string } {
    return touching(this.#console, { kind: "schedule", action: "deleted", id }, () => this.#delete(id))
  }

  #delete(id: string): { id: string; name: string } {
    const { board, hub, pages } = this.#console
    const { name } = this.#row(id)
    pages.trash(id)
    reviewed(board, id)
    hub.publish("schedules", { deleted: bare(id) })
    return { id: bare(id), name }
  }

  /** Run one now, once however many times the button is pressed: a double click makes no second ticket. */
  async launch(id: string) {
    const { daemon, hub } = this.#console
    const wanted = bare(id)
    if (this.#launching.has(wanted)) throw new Refusal(409, "this schedule is already being launched")
    this.#launching.add(wanted)
    try {
      const launched = await daemon.launchSchedule(wanted)
      hub.publish("schedules", { launched: wanted })
      return launched
    } finally {
      this.#launching.delete(wanted)
    }
  }

  // -- writing ---------------------------------------------------------------

  /** A new one, unticked whatever the form said: you look at it, then you turn it on. */
  create(given: Fields): { id: string; name: string } {
    return touching(this.#console, { kind: "schedule", action: "created", id: ({ id }) => id }, () => this.#create(given))
  }

  #create(given: Fields): { id: string; name: string } {
    const name = trim(text(given["name"]))
    if (!name) throw new Invalid("a schedule needs a name")
    const written = this.#written({ ...given, active: false })
    const id = this.#console.pages.create("schedules", name, { [PROPERTIES.active]: false })
    this.#write(id, given, written)
    return { id: bare(id), name }
  }

  save(id: string, given: Fields): { id: string } {
    return touching(this.#console, { kind: "schedule", action: "modified", id }, () => this.#save(id, given))
  }

  #save(id: string, given: Fields): { id: string } {
    const written = this.#written(given)
    if (Object.keys(written).length === 0 && !("body" in given)) throw new Invalid("nothing to change")
    this.#write(id, given, { ...written, ...this.#moved(id, given) })
    if (given["active"]) reviewed(this.#console.board, id)
    return { id: bare(id) }
  }

  #write(id: string, given: Fields, written: Readonly<Record<string, Writing>>): void {
    const { hub, pages } = this.#console
    pages.update(id, written)
    // Replaced, not appended: a second save must not stack.
    if ("body" in given) pages.replace(id, text(given["body"]))
    hub.publish("schedules", { saved: id })
    // A goal's page lists the schedules that serve it.
    if ("goal" in given) hub.publish("goals", { saved: text(given["goal"]) })
  }

  /** The columns the form fills in, as the board spells them; everything else in it is left aside. */
  #written(given: Fields): Record<string, Writing> {
    const { board } = this.#console
    const said = (key: string) => trim(text(given[key]))
    /** As it was typed: a cadence nobody can read is said on the row, not refused. */
    const typed = (key: string) => () => text(given[key])
    const read: Partial<Record<Property, () => Writing>> = {
      cadence: typed("cadence"),
      at: typed("at"),
      day: typed("day"),
      active: () => Boolean(given["active"]),
      model: typed("model"),
      priority: () => givenPriority(given["priority"]),
      on: typed("on"),
      type: () => {
        const kind = said("type")
        if (kind && !isKind(kind)) throw new Invalid(`unknown type “${kind}”`)
        return isKind(kind) ? TYPES[kind] : ""
      },
      subtype: () => {
        const known = subtypeNamed(said("subtype"))
        if (!known && said("subtype")) throw new Invalid(`unknown sub-type “${said("subtype")}”`)
        return known?.option ?? ""
      },
      // Capped as it is written: the form shows what its tickets will run on.
      effort: () => allowedEffort(givenEffort(given["effort"])),
      workflow: () => {
        const wanted = said("workflow")
        if (wanted && !getWorkflow(board, wanted)) throw new Invalid("this workflow no longer exists")
        return wanted
      },
      validation: () => givenValidation(said("validation").toLowerCase()),
      project: () => (given["project"] ? [text(given["project"])] : []),
      goal: () => (given["goal"] ? [text(given["goal"])] : []),
    }
    const values = Object.entries(read).flatMap(([key, value]): [string, Writing][] => {
      return key in given ? [[PROPERTIES[key as Property], value()]] : []
    })
    const name = said("name")
    return { ...Object.fromEntries(values), ...(name && { Name: name }) }
  }

  /**
   * `Next` follows the cadence, the hour or the day that changes, or the schedule would fire
   * once more at the old hour: the first moment strictly after now. One that has none yet is
   * left without, for the pass to give.
   */
  #moved(id: string, given: Fields): Record<string, Writing> {
    if (!CALENDAR.some((key) => key in given)) return {}
    const row = readSchedule(this.#console.pages.page(id))
    if (!row.next) return {}
    const word = (key: (typeof CALENDAR)[number]) => (key in given ? text(given[key]) : row[key])
    const next = nextOccurrence({ cadence: cadenceOf(word("cadence")), at: word("at"), day: word("day") }, new Date())
    return next ? { [PROPERTIES.next_run]: localStamp(next) } : {}
  }
}
