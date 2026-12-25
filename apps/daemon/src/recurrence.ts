/**
 * The schedules whose moment has come, turned into tickets — `recurrence.py`.
 *
 * No second execution engine: only **one more source of tickets**. What a schedule makes is an
 * ordinary ticket, in the same ready column, for the same session. Four rules:
 *
 * - **Catching up is one occurrence, the missed ones dropped**: a laptop turned back on after
 *   three days must not set off an avalanche. The next moment is computed from *now*.
 * - **Overlapping is skipped, and said**: while the last ticket is still going, no other is
 *   made, or a schedule stuck on a question would fill the board with twins.
 * - **The occurrence is taken before it is acted on**: a crash in between loses one, where the
 *   other order would make two. One that could not be taken is not acted on.
 * - **The timezone is this machine's**, as for a date written on a ticket.
 */

import {
  allowedEffort,
  allowedModel,
  bare,
  DEFAULT_PRIORITY,
  firstLine,
  Invalid,
  localStamp,
  missionOf,
  nextOccurrence,
  pageTemplate,
  type Property,
  PROPERTIES,
  publicId,
  STATUS,
  trim,
} from "@ponos/core"
import {
  getTicket,
  getWorkflow,
  goingRunsOf,
  type HistoryEntry,
  isShelved,
  launchWorkflow,
  NotFound,
  occurred,
  readSchedule,
  recordOutcome,
  type Schedule,
  takeSlot,
  workflowStepsOf,
  type Writing,
} from "@ponos/db"

import type { Desk } from "./desk.ts"
import { goalOf } from "./goals.ts"
import { isRefusal, type ReportsDesk } from "./reports/desk.ts"

export type RecurrenceDesk = Pick<Desk, "board" | "config" | "dryRun" | "say" | "voice"> & Pick<ReportsDesk, "ledger">

/** The statuses that end an occurrence: a schedule waits neither for a question nor for a crash. */
const OVER: readonly string[] = [STATUS.done, STATUS.blocked, STATUS.cancelled]

export function schedulesOf({ ledger }: Pick<RecurrenceDesk, "ledger">): Schedule[] {
  return ledger.query("schedules").map(readSchedule)
}

/** What was born of the schedules now due, each written into the history. A board that refuses costs a line. */
export function bornOfSchedules(desk: RecurrenceDesk): HistoryEntry[] {
  if (!desk.config.runner.schedule) return []
  let schedules: Schedule[]
  try {
    schedules = schedulesOf(desk)
  } catch (error) {
    if (!isRefusal(error)) throw error
    desk.say(`  ! the schedules could not be read: ${firstLine(error)}`)
    return []
  }
  const born = schedules.flatMap((schedule) => {
    // One nobody can read holds nobody up: `doctor` names it.
    if (!schedule.active || schedule.problem) return []
    const entry = recur(desk, schedule, new Date())
    return entry ? [entry] : []
  })
  for (const entry of born) recordOutcome(desk.board, entry)
  return born
}

function recur(desk: RecurrenceDesk, schedule: Schedule, now: Date): HistoryEntry | null {
  const { board, say } = desk
  const { name, next, page } = schedule
  const upcoming = nextOccurrence(schedule, now)
  if (!next) {
    // “Weekly, Monday” written on a Tuesday must not make a ticket now.
    if (upcoming && mark(desk, schedule, { next_run: upcoming })) {
      say(`  ⧗ ${name} — first occurrence ${localStamp(upcoming, "minutes").slice(0, 16).replace("T", " ")}`)
    }
    return null
  }
  if (next > now || !upcoming) return null
  if (desk.dryRun) {
    say(`  (dry run) ${name} — due: would create a ticket`)
    return null
  }
  if (!mark(desk, schedule, { next_run: upcoming, last_run: now })) return null
  // The write above is read-then-write: two passes that read the same late moment both get
  // through it, and only one takes the slot.
  if (!takeSlot(board, page.id, next)) return null
  const skipped = (told: string, reason: string) => {
    say(`  · ${name} — ${told}`)
    occurred(board, page.id, "skipped", { reason })
    return null
  }
  if (isPutAway(desk, schedule)) {
    return skipped("its project is archived, no ticket made", "its project is archived")
  }
  if (isBusy(desk, schedule)) {
    const what = `its last ${schedule.workflow ? "execution" : "ticket"} is still open`
    const reason = schedule.workflow ? what : `${what} (${bare(schedule.lastTicket)})`
    return skipped(`${what}, no second one made`, reason)
  }
  return give(desk, schedule, false)
}

/**
 * One occurrence now, whatever the clock says: “Run now” of the console. The planned one still
 * happens, only the last moves; a paused schedule launches too, which is how one is tried. A
 * failure is thrown, since there is somebody to tell.
 */
export function launchSchedule(desk: RecurrenceDesk, id: string): HistoryEntry {
  const schedule = schedulesOf(desk).find(({ page }) => bare(page.id) === bare(id))
  if (!schedule) throw new NotFound(`no schedule with id ${bare(id)}`)
  if (schedule.problem) throw new Invalid(schedule.problem)
  const entry = give(desk, schedule, true)
  if (!entry) throw new Error(`${schedule.name} made nothing`)
  // After the ticket: a last run that moved for one that was never made would be a lie.
  mark(desk, schedule, { last_run: new Date() })
  recordOutcome(desk.board, entry)
  return entry
}

/** Is the project its tickets are for archived? One that cannot be read is said by the ticket that tries it. */
function isPutAway({ board, ledger }: RecurrenceDesk, { project, workflow }: Schedule): boolean {
  const id = workflow ? (getWorkflow(board, workflow)?.project ?? "") : project
  if (!id) return false
  try {
    return isShelved(ledger.page(id))
  } catch (error) {
    if (!isRefusal(error)) throw error
    return false
  }
}

/** Is the last occurrence still going? A ticket somebody deleted is not, or it would wedge its schedule. */
export function isBusy({ board }: RecurrenceDesk, { lastTicket, page, workflow }: Schedule): boolean {
  if (!workflow) {
    const last = lastTicket ? getTicket(board, lastTicket) : null
    return last !== null && !OVER.includes(last.status)
  }
  return goingRunsOf(board, page.id).some(({ id }) => {
    const underWay = [...workflowStepsOf(board, id).values()].filter(({ status }) => status === "running")
    // An execution all of whose nodes wait on a blocked ticket is a blocked ticket.
    return underWay.length === 0 || underWay.some(({ ticket }) => getTicket(board, ticket)?.status !== STATUS.blocked)
  })
}

/** The start of the hour, or of the day, an occurrence made now belongs to. */
export function periodStart({ cadence }: Pick<Schedule, "cadence">, now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), cadence === "Hourly" ? now.getHours() : 0)
}

/** What the schedule makes, or null, said, when it could not; thrown instead when somebody `asked`. */
function give(desk: RecurrenceDesk, schedule: Schedule, asked: boolean): HistoryEntry | null {
  const { workflow } = schedule
  try {
    return workflow ? execution(desk, schedule, asked) : ticketOf(desk, schedule, asked)
  } catch (error) {
    const gone = workflow !== "" && error instanceof NotFound
    const reason = gone ? "its workflow was deleted" : firstLine(error)
    occurred(desk.board, schedule.page.id, "failed", { reason })
    if (asked) throw new Error(reason, { cause: error })
    const what = workflow ? "the workflow could not be launched" : "the ticket could not be created"
    desk.say(`  ! ${schedule.name} — ${what}: ${reason}`)
    return null
  }
}

function execution({ board, say }: RecurrenceDesk, { name, page, workflow }: Schedule, asked: boolean): HistoryEntry {
  const run = launchWorkflow(board, workflow, { schedule: page.id })
  occurred(board, page.id, asked ? "launched" : "born", { title: run.name, run: run.id })
  say(`  ✳ ${name} — workflow ${run.name} launched by a schedule`)
  return { ticket: run.name, id: "", run: run.id, status: "scheduled", from: name, schedule: bare(page.id) }
}

/**
 * One ticket, in ready: a line saying where it came from, then the schedule's own page, copied
 * rather than linked, so that its history shows what was asked for that day. Its type goes with
 * it: a long brief would be classified as writing, and its pull request never opened.
 */
function ticketOf(desk: RecurrenceDesk, schedule: Schedule, asked: boolean): HistoryEntry {
  const { board, ledger, say, voice } = desk
  const { cadence, name, page, project } = schedule
  const now = localStamp(new Date()).replace("T", " ")
  const moment = now.slice(0, cadence === "Hourly" ? 16 : 10)
  const title = `${name} — ${moment}`
  // Before anything is written: a ticket that is all title would run on nothing at all.
  const mission = missionOf(ledger.text(page.id))
  const values: Partial<Record<Property, Writing>> = {
    status: STATUS.ready,
    project: project ? [project] : null,
    // A schedule is not a person at the console: neither Fable nor the `max` effort is its to give.
    model: allowedModel(schedule.model),
    effort: allowedEffort(schedule.effort),
    type: schedule.kind,
    subtype: schedule.subtype,
    on: schedule.on,
    priority: schedule.priority ?? DEFAULT_PRIORITY,
    // One that is over is not served, and the ticket is born without it.
    goal: goalOf(ledger, schedule.goal).name ? [schedule.goal] : null,
  }
  const given = Object.entries(values).filter(([, value]) => value !== null && value !== "")
  const id = ledger.create(
    "tickets",
    title,
    Object.fromEntries(given.map(([key, value]) => [PROPERTIES[key as Property], value])),
  )
  if (schedule.validation === "forced" || schedule.validation === "free") {
    ledger.change(id, { validation: schedule.validation })
  }
  // Linked before its body is written, which the board may refuse: the next occurrence would make a twin.
  mark(desk, schedule, { last_ticket: [id] })
  occurred(board, page.id, asked ? "launched" : "born", { ticket: id, title })
  const origin = voice.say("born-of-schedule", { name, stamp: moment, url: page.url })
  try {
    ledger.append(id, pageTemplate(voice, trim(mission) ? `${origin}\n\n${mission}` : origin))
  } catch (error) {
    if (!isRefusal(error)) throw error
    say(`  ! ${title} — created, but its body was refused: ${firstLine(error)}`)
  }
  const born = getTicket(board, id)
  const number = born && publicId(born)
  say(`  ✳ ${number ? `${title} (${number})` : title} — created by a schedule, ready`)
  return { ticket: title, id, status: "scheduled", from: name, schedule: bare(page.id) }
}

/** Write back onto a schedule; whether it landed, and so whether to go on. */
function mark(
  { dryRun, ledger, say }: RecurrenceDesk,
  { name, page }: Schedule,
  values: Partial<Record<Property, Date | string[]>>,
): boolean {
  if (dryRun) return true
  const written = Object.entries(values).map(([key, value]) => {
    return [PROPERTIES[key as Property], value instanceof Date ? localStamp(value) : value]
  })
  try {
    ledger.update(page.id, Object.fromEntries(written))
    return true
  } catch (error) {
    if (!isRefusal(error)) throw error
    say(`  ! ${name} — the board refused the write: ${firstLine(error)}`)
    return false
  }
}
