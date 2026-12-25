/** What reads the board: `list`, `subtypes`, `schedules`, `diagnose`, `projects` — `commands/board.py`. */

import {
  firstLine,
  flat,
  head,
  isCode,
  kindOf,
  length,
  matchProject,
  pageTemplate,
  priorityScore,
  PROPERTIES,
  publicId,
  round,
  STATUS,
  SUBTYPES,
  subtype as subtypeNamed,
  subtypeFromPrefix,
  subtypeOf,
  trim,
  TYPES,
} from "@ponos/core"
import { Queue } from "@ponos/daemon/board/queue.js"
import { GitError } from "@ponos/daemon/git/repository.js"
import { baseWithoutCi } from "@ponos/daemon/github/checks.js"
import { NoRepository } from "@ponos/daemon/projects.js"
import { isBusy, launchSchedule, periodStart, schedulesOf } from "@ponos/daemon/recurrence.js"
import type { Runner } from "@ponos/daemon/runner.js"
import { listTickets, madeSince, type Schedule, StoreError, type TicketRecord } from "@ponos/db"

import type { Values } from "../arguments.ts"
import type { Here } from "../here.ts"
import { bad, complain, DIM, dim, GREEN, minute, ok, publicName, RED, RESET, say, title, warn, YELLOW } from "../terminal.ts"

/** “2026-09-14 09:00 — in 6 days”. */
function when(moment: Date, now: Date): string {
  const hours = (moment.getTime() - now.getTime()) / 3_600_000
  if (hours < 0) return `${minute(moment)} — overdue`
  return `${minute(moment)} — ${hours < 48 ? `in ${round(hours)} h` : `in ${Math.floor(hours / 24)} days`}`
}

const tag = (ticket: TicketRecord): string => (publicId(ticket) ? ` ${dim(publicId(ticket))}` : "")

const isUnresolved = (error: unknown): boolean =>
  error instanceof NoRepository || error instanceof GitError || error instanceof StoreError

export async function list(here: Here): Promise<number> {
  const runner = here.runner()
  const { ledger } = runner
  const { tickets, dated } = await new Queue(runner).read()
  // The validated column keeps a calendar of its own: what you accepted and dated is waiting to
  // go out, as a dated ready ticket is waiting to run.
  const now = new Date()
  const rows = dated.map(({ ticket, until }) => ({ ticket, until, note: "" }))
  for (const ticket of listTickets(here.board(), { status: STATUS.validated })) {
    const until = await runner.momentOf(ticket)
    if (until && until > now) rows.push({ ticket, until, note: " · validated" })
  }
  // And what is not written yet: a schedule is as much a thing about to happen.
  const births = (runner.config.runner.schedule ? schedulesOf(runner) : [])
    .flatMap((schedule) => (schedule.active && schedule.next && !schedule.problem ? [{ schedule, next: schedule.next }] : []))
    .toSorted((one, other) => one.next.getTime() - other.next.getTime())
  if (tickets.length + rows.length + births.length === 0) {
    say("No ticket ready.")
    return 0
  }
  if (tickets.length > 0) title(`${tickets.length} ticket(s) to handle, in the order they will run`)
  for (const [index, ticket] of tickets.entries()) {
    const named = await placeOf(runner, ticket)
    const badges = [ticket.priority === null ? "" : `priority ${priorityScore(ticket.priority)}`, ticket.model]
    say(`  ${index + 1}. ${ticket.title}${tag(ticket)}`)
    say(`     ${dim([...named, ...badges].filter(Boolean).join(" · "))}`)
    say(`     ${dim(ledger.page(ticket.id).url)}`)
  }
  if (rows.length > 0) title(`\n${rows.length} ticket(s) waiting for their date`)
  for (const { note, ticket, until } of rows.toSorted((one, other) => one.until.getTime() - other.until.getTime())) {
    say(`  ${ticket.title}${tag(ticket)}\n     ${dim(`${when(until, now)}${note}`)}`)
  }
  if (births.length > 0) title(`\n${births.length} ticket(s) not written yet`)
  for (const { next, schedule } of births) {
    const cadence = [schedule.cadence, schedule.day, schedule.at].filter(Boolean).join(" · ")
    say(`  ${schedule.name}\n     ${dim(`${when(next, now)} · ${cadence}`)}`)
  }
  return 0
}

/** The project of a ticket, and what a session does there. */
async function placeOf({ resolver }: Runner, { project }: TicketRecord): Promise<string[]> {
  if (!project) return ["?"]
  try {
    const found = await resolver.resolve(project)
    return [found.name, isCode(found) ? "code" : "document"]
  } catch (error) {
    if (!isUnresolved(error)) throw error
    return [`${YELLOW}project not found${RESET}`]
  }
}

/** The sub-types of the code tickets, and — with `--backfill` — the ones a title's prefix says. */
export function subtypes(here: Here, given: Values): number {
  if (given.flag("backfill")) return backfill(here, given)
  void here.config
  const tickets = listTickets(here.board()).filter(({ kind }) => kindOf(kind) === "code")
  const counts = new Map<string, number>()
  for (const { subtype } of tickets) counts.set(subtypeOf(subtype), (counts.get(subtypeOf(subtype)) ?? 0) + 1)
  title("Code tickets, by sub-type")
  for (const key of SUBTYPES) {
    const known = subtypeNamed(key)
    if (known) say(`  ${known.icon} ${known.option.padEnd(13)} ${counts.get(key) ?? 0}`)
  }
  const none = counts.get("") ?? 0
  say(`  ${dim(`  ${"(none)".padEnd(13)} ${none}`)}`)
  if (none > 0) {
    say(
      `  ${dim(
        "ponos subtypes --backfill fills the open ones whose title has a prefix; --all the done ones too, " +
          "which dates their closing today in the statistics",
      )}`,
    )
  }
  return 0
}

const ENDED: readonly string[] = [STATUS.done, STATUS.cancelled]

/**
 * The prefix and nothing else: a session per old ticket would cost more than the column is
 * worth. Writing on a done ticket is editing it, which dates its closing: only when asked.
 */
function backfill(here: Here, given: Values): number {
  const { ledger } = here.runner()
  const [dry, closed] = [given.flag("dry_run"), given.flag("all")]
  const filled = ledger.query("tickets").flatMap((page) => {
    const { properties } = page
    const said = (name: keyof typeof PROPERTIES) => String(properties[PROPERTIES[name]] ?? "")
    if (kindOf(said("type")) !== "code" || (!closed && ENDED.includes(said("status"))) || trim(said("subtype"))) return []
    const known = subtypeNamed(subtypeFromPrefix(page.title))
    return known ? [{ page, known }] : []
  })
  try {
    if (!dry) for (const { page, known } of filled) ledger.update(page.id, { [PROPERTIES.subtype]: known.option })
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    bad(`the board refused: ${error.message}`)
    return 1
  }
  title(`${filled.length} code ticket(s) ${dry ? "would be filled" : "filled"} from their prefix`)
  for (const { page, known } of filled) say(`  ${known.icon} ${known.option.padEnd(13)} ${page.title}`)
  return 0
}

/** What repeats, when it next happens, and how the last one went. */
export function schedules(here: Here, given: Values): number {
  const runner = here.runner()
  let rows: Schedule[]
  try {
    rows = schedulesOf(runner)
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    complain(`${RED}the board:${RESET} ${error.message}`)
    return 1
  }
  const run = given.text("run")
  if (run) return runSchedule(here, runner, rows, run, given.flag("force"))
  if (rows.length === 0) {
    say("Nothing repeats here yet — the schedules database is empty.")
    return 0
  }
  const now = new Date()
  title(`${rows.length} schedule(s)`)
  for (const schedule of rows) {
    const { active, at, cadence, day, last, lastTicket, name, next, problem, workflow } = schedule
    const hour = [day, at].filter(Boolean).join(" ")
    say(
      `  ${active ? `${GREEN}✓${RESET}` : `${DIM}·${RESET}`} ${name}  ` +
        `${DIM}${cadence || `${YELLOW}no cadence${RESET}`}${hour && ` · ${hour}`}${RESET}`,
    )
    if (problem) {
      say(`     ${YELLOW}${problem}${RESET}`)
      continue
    }
    if (!active) {
      say(`     ${dim("unticked — nothing is born")}`)
      continue
    }
    say(`     ${dim(`next ${next ? when(next, now) : "not computed yet"} · last ${last ? minute(last) : "never"}`)}`)
    if (workflow) say(`     ${dim(`launches a workflow — execution: ${isBusy(runner, schedule) ? "still open" : "none open"}`)}`)
    else if (lastTicket) say(`     ${dim(`last occurrence: ${isBusy(runner, schedule) ? "still open" : "finished"}`)}`)
  }
  if (!runner.config.runner.schedule) warn("runner.schedule = false — none of this runs")
  return 0
}

/** Make one schedule's ticket now, without waiting for its hour. */
function runSchedule(here: Here, runner: Runner, rows: readonly Schedule[], reference: string, force: boolean): number {
  const wanted = trim(reference).toLowerCase()
  const exact = rows.filter(({ name }) => name.toLowerCase() === wanted)
  const matches = exact.length > 0 ? exact : rows.filter(({ name }) => name.toLowerCase().includes(wanted))
  const [schedule] = matches
  if (!schedule) {
    bad(`no schedule named “${reference}”`)
    say(`    ${dim(rows.map(({ name }) => name).join(", ") || "the database is empty")}`)
    return 1
  }
  if (matches.length > 1) {
    warn(`${matches.length} schedules match “${reference}” — name one of them:`)
    for (const { name } of matches) say(`    ${name}`)
    return 1
  }
  const { name, page, problem, workflow } = schedule
  if (problem) {
    bad(`${name} — ${problem}`)
    return 1
  }
  const again = (why: string) => {
    warn(`${name} — ${why}`)
    say(`    ${dim(`ponos schedules --run “${name}” --force`)}`)
    return 1
  }
  // Two of them open at once, or two for one day, is what the rule exists to stop: `--force` is
  // how you say you meant it.
  if (!force && isBusy(runner, schedule)) return again(`its last ${workflow ? "execution" : "ticket"} is still open`)
  if (!force && madeSince(here.board(), page.id, periodStart(schedule))) {
    return again("an occurrence was already made for this period")
  }
  let entry
  try {
    entry = launchSchedule(runner, page.id)
  } catch (error) {
    // Kept with the schedule, which says it in the console: the Python says it nowhere here.
    bad(`${name} — ${firstLine(error)}`)
    return 1
  }
  const made = String(entry["ticket"])
  ok(workflow ? `${made} — workflow launched` : `${made} — created, waiting in “${STATUS.ready}”`)
  return 0
}

/** A symptom said at length is still the ticket's title, cut there; the whole of it is the mission. */
const SYMPTOM_TITLE = 120

/** « X does not work »: a diagnostic ticket, ready unless `--draft`. */
export function diagnose(here: Here, given: Values): number {
  const runner = here.runner()
  const { ledger, voice } = runner
  const symptom = flat((given.texts("symptom") ?? []).join(" "))
  if (!symptom) {
    bad('say what does not work: ponos diagnose "the emails do not go out"')
    return 2
  }
  const [draft, wanted] = [given.flag("draft"), given.text("project")]
  let project = ""
  if (wanted) {
    project = matchProject(wanted, ledger.query("projects").map(({ id, title: name }) => ({ id, title: name })))
    if (!project) {
      bad(`no project “${wanted}” (ponos projects lists those the tickets name)`)
      return 1
    }
  }
  const named = length(symptom) <= SYMPTOM_TITLE ? symptom : `${head(symptom, SYMPTOM_TITLE - 1)}…`
  let id: string
  try {
    id = ledger.create("tickets", named, {
      [PROPERTIES.status]: draft ? STATUS.draft : STATUS.ready,
      [PROPERTIES.type]: TYPES.diagnostic,
      ...(project && { [PROPERTIES.project]: [project] }),
    })
    ledger.append(id, pageTemplate(voice, symptom))
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    bad(`the diagnostic could not be created: ${error.message}`)
    return 1
  }
  const where = draft ? "in the drafts" : "ready: the runner starts it at its next place"
  ok(`diagnostic created (${publicName(here.board(), id)}), ${where} — ${named}`)
  return 0
}

export async function projects(here: Here): Promise<number> {
  const runner = here.runner()
  const named = runner.ledger.query("tickets").map(({ properties }) => properties[PROPERTIES.project])
  const seen = new Set(named.flatMap((held) => (Array.isArray(held) ? held : [])))
  if (seen.size === 0) {
    say("No project referenced by any ticket.")
    return 0
  }
  title(`Referenced projects (${seen.size})`)
  let failed = false
  for (const id of seen) {
    try {
      const { name, note, path } = await runner.resolver.resolve(id)
      const where = path ?? dim("document — no repository")
      // Resolved on a fallback: the repository is right, the page is not.
      if (note) warn(`${name} → ${where}\n    ${note}`)
      else ok(`${name} → ${where}`)
      const why = path ? await baseWithoutCi(runner.github, path) : ""
      if (why) warn(`${name}: ${why}`)
    } catch (error) {
      if (!isUnresolved(error)) throw error
      failed = true
      bad((error as Error).message.replaceAll("\n", "\n    "))
    }
  }
  return failed ? 1 : 0
}
