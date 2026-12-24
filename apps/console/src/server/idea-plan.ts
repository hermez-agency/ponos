/**
 * When ideas are looked for without being asked — the dialog and the calendar of
 * `web/planned.py`. The daemon does the passes (`apps/daemon/src/ideas.ts`) and reads the file
 * these settings are written in; it follows a save without being told.
 */

import {
  Invalid,
  localStamp,
  nextPass,
  scheduleProblem,
  scheduleSignature,
  isCovered,
  casefold,
  trim,
  upcomingPasses,
} from "@ponos/core"
import { type Config, IDEAS_SCHEDULES, IDEAS_SCOPES, WEEKDAYS, type Writable } from "@ponos/core/agent"
import { type ConfigChange, isShelved, lastPass, plannedPass, projectKey, ProjectSettings } from "@ponos/db"

import { text } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

/** How far ahead the calendar is laid out, and how many it is given at most. */
const HORIZON = 90 * 24 * 3_600_000
const MOST_SHOWN = 600

type Fields = Readonly<Record<string, unknown>>

/** What a key of the dialog may be, and how the settings page names it: a refusal says that name. */
interface Field {
  label: string
  choices?: readonly string[]
  /** A whole number, from the first to the second; 0 for no ceiling. */
  within?: readonly [least: number, most: number]
  flag?: true
}

const FIELDS: Readonly<Record<string, Field>> = {
  schedule: { label: "How often", choices: IDEAS_SCHEDULES },
  at: { label: "At what time" },
  day: { label: "On which day", choices: WEEKDAYS },
  every_hours: { label: "Every", within: [1, 0] },
  cron: { label: "Cron expression" },
  scope: { label: "Which projects", choices: IDEAS_SCOPES },
  workspace: { label: "Ideas for the workspace", flag: true },
  per_batch: { label: "Ideas per pass and per project", within: [1, 20] },
  skip_above: { label: "Skip a project that has this many new ideas", within: [0, 0] },
  notify: { label: "Tell me about new ideas", flag: true },
  model: { label: "Model that finds ideas" },
}

/** One value as the file may hold it, null to say nothing of it. What the loader would repair in silence is refused. */
function valueOf(key: string, { label, choices, within, flag }: Field, offered: unknown): Writable | null {
  if (offered === null) return null
  if (flag) {
    if (typeof offered !== "boolean") throw new Invalid(`${label}: yes or no`)
    return offered
  }
  if (within) {
    if (typeof offered !== "string" && !Number.isInteger(offered)) throw new Invalid(`${label}: a number`)
    const said = trim(String(offered))
    if (!/^[+-]?\d+$/.test(said)) throw new Invalid(`${label}: “${String(offered)}” is not a number`)
    const [number, [least, most]] = [Number(said), within]
    if (number < least) throw new Invalid(`${label}: ${least} at the least`)
    if (most && number > most) throw new Invalid(`${label}: ${most} at the most`)
    return number
  }
  const word = trim(text(offered))
  // The weekdays are spelled with a capital in the file.
  const said = key === "day" ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word
  if (said && choices && !choices.includes(said)) throw new Invalid(`${label}: one of ${choices.join(", ")}`)
  return said || null
}

function budgetOf(offered: unknown): Writable | null {
  const said = trim(text(offered))
  const amount = offered === null ? Number.NaN : Number(said)
  if (Number.isNaN(amount)) throw new Invalid(`The budget: “${offered === null ? "None" : said}” is not an amount`)
  if (amount < 0) throw new Invalid("The budget: 0 or more")
  return amount ? String(Number(amount.toPrecision(6))) : null
}

/** An hour or a cron line that could never fire is refused, rather than saved for `doctor` to name. */
function refuseUnreadable({ runner }: Config, given: Fields): void {
  const word = (key: "schedule" | "at" | "day" | "cron") => {
    return key in given ? trim(text(given[key])) : runner[`ideas_${key}`]
  }
  const schedule = word("schedule")
  if (schedule === "off") return
  if (!IDEAS_SCHEDULES.some((known) => known === schedule)) {
    throw new Invalid(`How often: one of ${IDEAS_SCHEDULES.join(", ")}`)
  }
  const wanted = { ...runner, ideas_schedule: schedule, ideas_at: word("at"), ideas_day: word("day"), ideas_cron: word("cron") }
  const problem = scheduleProblem(wanted)
  if (problem) throw new Invalid(problem)
}

/** The projects of the board, by name, and whether each is put away. */
function projectsOf({ pages }: PonosConsole) {
  return pages
    .query("projects")
    .map((page) => ({ id: projectKey(page.id), name: page.title || "(untitled project)", shelved: isShelved(page) }))
    .toSorted((one, other) => {
      const [a, b] = [one.name.toLowerCase(), other.name.toLowerCase()]
      return a < b ? -1 : Number(a > b)
    })
}

/** When the next pass falls, now for one that is due; null when none will. */
function upcoming({ board, config: { runner } }: PonosConsole, now: Date): Date | null {
  if (runner.ideas_schedule === "off" || scheduleProblem(runner)) return null
  const planned = plannedPass(board)
  if (planned?.signature !== scheduleSignature(runner)) return nextPass(runner, now)
  return planned.at > now ? planned.at : now
}

const minutes = (at: Date | null): string => (at ? localStamp(at, "minutes") : "")

/** The schedule, the projects it covers and the last pass, as the dialog reads them. */
export function ideaPlan(console: PonosConsole, now = new Date()) {
  const { board, config } = console
  const { runner } = config
  const said = new ProjectSettings(board).everyIdeas()
  const last = lastPass(board)
  return {
    settings: {
      schedule: runner.ideas_schedule,
      at: runner.ideas_at,
      day: runner.ideas_day,
      every_hours: runner.ideas_every_hours,
      cron: runner.ideas_cron,
      scope: runner.ideas_scope,
      workspace: runner.ideas_workspace,
      per_batch: runner.ideas_per_batch,
      skip_above: runner.ideas_skip_above,
      budget_usd: runner.ideas_budget_usd,
      notify: runner.ideas_notify,
      model: runner.ideas_model,
    },
    // One put away is offered no ideas: not a line of the dialog either.
    projects: projectsOf(console)
      .filter(({ shelved }) => !shelved)
      .map((project) => {
        const own = said.get(project.id) ?? null
        return { id: project.id, name: project.name, enabled: isCovered(runner, { ...project, own }), own }
      }),
    problem: scheduleProblem(runner),
    next: minutes(upcoming(console, now)),
    last: last && { ...last, skipped: Object.entries(last.skipped).map(([name, reason]) => ({ name, reason })) },
    // The daemon's to know, which says it nowhere a page could read.
    running: false,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
}

/** The passes to come, as the recurrences' calendar draws them: read there, and set here. */
export function ideaCalendar(console: PonosConsole, now = new Date()) {
  const { runner } = console.config
  const first = upcoming(console, now)
  const until = new Date(now.getTime() + HORIZON)
  return {
    active: first !== null,
    next: minutes(first),
    last: lastPass(console.board)?.at ?? "",
    upcoming: first ? upcomingPasses(runner, first, until, MOST_SHOWN).map(minutes) : [],
  }
}

/**
 * Write what the dialog sent, all of it or nothing. The projects ticked are the file's, and
 * replace what each said on its own page: the dialog shows them all, so what it sends back is
 * the whole truth — but for those put away, which it does not show, and which are kept.
 */
export function savedPlan(console: PonosConsole, given: Fields) {
  const { board, configFile, hub, watch } = console
  refuseUnreadable(console.config, given)
  const values = new Map<string, Writable | null>()
  for (const [key, field] of Object.entries(FIELDS)) if (key in given) values.set(key, valueOf(key, field, given[key]))
  if ("budget_usd" in given) values.set("budget_usd", budgetOf(given["budget_usd"]))
  const projects = projectsOf(console)
  const chosen = given["projects"] ?? null
  if (chosen !== null) {
    if (!Array.isArray(chosen)) throw new Invalid("The projects: a list")
    const before = console.config.runner.ideas_projects.split(",").map((one) => casefold(trim(one)))
    const away = projects.filter(({ id, name, shelved }) => shelved && [id, casefold(trim(name))].some((one) => before.includes(one)))
    values.set("projects", [...chosen.map((one) => projectKey(text(one))), ...away.map(({ id }) => id)].join(", ") || null)
  }
  const changes = [...values].map(([key, value]): ConfigChange => ({ table: "runner", key: `ideas_${key}`, value }))
  const saved = changes.length > 0 ? configFile.edit(changes) : []
  if (saved.length > 0) {
    hub.publish("settings", { saved })
    watch.nudge()
  }
  if (chosen !== null && console.config.runner.ideas_scope === "selected") {
    const settings = new ProjectSettings(board)
    const away = new Set(projects.flatMap(({ id, shelved }) => (shelved ? [id] : [])))
    for (const id of settings.everyIdeas().keys()) {
      if (!away.has(id)) settings.setIdeas(id, projects.find((one) => one.id === id)?.name ?? "", null)
    }
  }
  hub.publish("ideas", { settings: true })
  return { ...ideaPlan(console), saved }
}
