/**
 * Pull requests stopped by a base that is red itself — the base half of `delivery.py`.
 *
 * The same check red on the newest commit of the base is not the pull request's doing, and a
 * session sent after it would only pay to find that out. The ticket is set aside until the
 * base is green again, and the repair of the base is opened once, however many wait for it.
 */

import { type Project, subtype } from "@ponos/core"
import {
  createTicket,
  forgetBaseWait,
  forgetRebases,
  getTicket,
  type HistoryEntry,
  type ListedTicket, type TicketRecord,
  repairing,
  repairOf,
  StoreError,
  waitForBase,
  waitingForBase,
} from "@ponos/db"
import { firstLine } from "@ponos/core"

import { baseFailures, type Failure, failingOn } from "../github/checks.ts"
import type { DeliveryDesk } from "./desk.ts"
import { repositoryOf } from "./line.ts"

/** Ahead of ordinary work, since other tickets wait on it, and behind what was said urgent. */
export const REPAIR_PRIORITY = 75

/** Where a pull request stopped by its base stands. */
export interface Stopped {
  ticket: ListedTicket
  project: Project
  url: string
  base: string
}

/** Set it aside until its base is green; the title of the ticket that repairs the base. */
export async function setAside(desk: DeliveryDesk, stopped: Stopped): Promise<string> {
  const { ticket, url, base } = stopped
  const failures = await baseFailures(desk.github, url, base)
  waitForBase(desk.board, ticket.id, { base, url, names: failures.map((one) => one.name) })
  return repair(desk, stopped, failures)
}

/**
 * The ticket that repairs a red base: the one already open, else a new one. A second is only
 * opened once the first is done or blocked: a base still red after a repair deserves a new
 * look. Nothing here waits for anything, so two pull requests cannot open one each.
 */
function repair(desk: DeliveryDesk, { ticket, project, url, base }: Stopped, failures: readonly Failure[]): string {
  const { board, voice } = desk
  const repository = repositoryOf(url)
  const open = opened(desk, repository, base)
  if (open) return open.title
  if (desk.dryRun) return ""
  const name = project.name || repository
  const title = voice.say("repair-title", { base, project: name })
  const jobs = failures.map((one) => `- \`${one.name}\`${one.link ? ` — ${one.link}` : ""}`).join("\n") || "-"
  try {
    const made = createTicket(board, title, {
      status: "ready",
      priority: REPAIR_PRIORITY,
      kind: "code",
      subtype: subtype("bug")?.option ?? "",
      project: ticket.project,
      mission: voice.say("repair-body", { base, project: name, jobs, url }),
    })
    repairing(board, repository, base, made.id)
  } catch (error) {
    if (!(error instanceof StoreError)) throw error
    desk.say(`    ! the repair of ${base} could not be opened: ${firstLine(error)}`)
    return ""
  }
  desk.say(`  ✳ ${title} — opened, ready`)
  return title
}

function opened({ board }: DeliveryDesk, repository: string, base: string): TicketRecord | null {
  const known = repairOf(board, repository, base)
  const found = known ? getTicket(board, known) : null
  return found && found.status !== "done" && found.status !== "blocked" ? found : null
}

/**
 * Is that validated ticket still set aside for a red base? A base that cannot be read counts
 * as green: the merge is asked, and GitHub answers for it.
 */
export async function waitsForBase(desk: DeliveryDesk, ticket: ListedTicket, url: string): Promise<boolean> {
  const waited = waitingForBase(desk.board, ticket.id)
  if (!waited) return false
  const { base } = waited
  const failing = await failingOn(desk.github, url, base)
  if (waited.names.some((name) => failing.includes(name))) {
    desk.say(`  · ${ticket.title} — ${base} is still red, left aside`)
    return true
  }
  forgetBaseWait(desk.board, ticket.id)
  desk.comment(ticket, desk.voice.say("base-green-again", { base }))
  return false
}

/** Back to validated with the line on its card, and no question: nobody has one to answer. */
export async function leftForBase(desk: DeliveryDesk, stopped: Stopped, notes: readonly string[]): Promise<HistoryEntry> {
  const { voice } = desk
  const { ticket, url, base } = stopped
  const opening = await setAside(desk, stopped)
  forgetRebases(desk.board, ticket.id)
  const line = voice.say("base-red")
  desk.say(`    ⏸ ${ticket.title} — ${line}, left validated`)
  desk.set(ticket, { status: "validated", progress: voice.brief(line) })
  const held = voice.say("base-red-held", { base, repair: opening || "-" })
  desk.comment(ticket, voice.report(voice.verdict("waiting", line), held, url, ...notes))
  return { ticket: ticket.title, id: ticket.id, status: "waiting", reason: "merge.base-red" }
}
