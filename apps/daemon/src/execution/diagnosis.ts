/**
 * A diagnostic that found its cause: its fix tickets created, its report written, closed —
 * `diagnosis.py`.
 *
 * In an order that keeps the board honest at every step. The tickets first, each after the
 * diagnostic and after the fixes it names, so that one created in Ready cannot start before the
 * report it is built on is on the page. Then the report. Then the diagnostic goes to done, not
 * to review: no gesture is left to make on it, and its tickets are where the next decision is.
 */

import { join } from "node:path"

import { firstLine, pageTemplate, PROPERTIES, STATUS, titleOf } from "@ponos/core"
import type { HistoryEntry } from "@ponos/db"

import { type Fix, fixMission, readFixes, Unreadable } from "../fixes.ts"
import { diagnosticPrompt, type EntryVariables } from "../prompts/diagnostic.ts"
import { isRefusal } from "../reports/desk.ts"
import type { Outcome } from "../session/outcome.ts"
import { ANSWER } from "./answer.ts"
import type { ExecutionDesk, RunningJob } from "./desk.ts"
import { opened } from "./given.ts"
import { keptFolder } from "./kept.ts"
import { deliverText } from "./text.ts"

/** How many fix tickets the report names: a longer series is read on the board. */
const LISTED = 10

/** The variables the vault entries of its project's SSH hosts become; one the vault lacks is left out. */
export function hostVariables(desk: ExecutionDesk, { project }: RunningJob): EntryVariables {
  const wanted = new Set(desk.settings.diagnostic(project.page_id).hosts.map(({ entry }) => entry).filter(Boolean))
  if (wanted.size === 0) return new Map()
  const held = opened(desk, "the vault of Ponos cannot be read", [], () => desk.vault.entries())
  return new Map(held.filter(({ name }) => wanted.has(name)).map(({ name, variables }) => [name, variables]))
}

export function diagnosticTold(desk: ExecutionDesk, job: RunningJob): string {
  if (job.kind !== "diagnostic") return ""
  return diagnosticPrompt(desk.settings.diagnostic(job.project.page_id), hostVariables(desk, job))
}

/** The report and the fix tickets of one that ended well. */
export async function diagnosed(
  desk: ExecutionDesk,
  job: RunningJob,
  outcome: Outcome,
  content: string,
): Promise<HistoryEntry> {
  const { say, voice } = desk
  const { project, workdir } = job
  let fixes: Fix[]
  try {
    fixes = readFixes(workdir)
  } catch (error) {
    if (!(error instanceof Unreadable)) throw error
    say(`    ! ${error.message}`)
    return refused(desk, job, outcome, error.message)
  }
  const column = desk.settings.diagnostic(project.page_id).ready ? STATUS.ready : STATUS.draft
  const { failure, titles } = openFixes(desk, job, fixes, column)
  const listed = titles.slice(0, LISTED).join(", ") + (titles.length > LISTED ? ", …" : "")
  let made = ""
  if (titles.length > 0) made = voice.say("diagnostic-fixes", { count: titles.length, column, titles: listed })
  else if (!failure) made = voice.say("diagnostic-no-fix")
  const note = voice.paragraphs(made, failure && voice.say("diagnostic-fix-failed", { error: failure }))
  return deliverText(desk, job, outcome, content, { file: join(workdir, ANSWER), note })
}

/**
 * Create them in order: what was, and why the rest was not. A board that refuses one stops the
 * series there, since the next may well come after it.
 */
function openFixes(
  { ledger, say, voice }: ExecutionDesk,
  { ticket }: RunningJob,
  fixes: readonly Fix[],
  status: string,
): { titles: string[]; failure: string } {
  const made: { id: string; title: string }[] = []
  const titles = () => made.map(({ title }) => title)
  for (const fix of fixes) {
    const earlier = fix.after.flatMap((place) => made[place]?.id ?? [])
    try {
      const id = ledger.create("tickets", fix.title, {
        [PROPERTIES.status]: status,
        [PROPERTIES.type]: fix.kind,
        [PROPERTIES.after]: [ticket.id, ...earlier],
        ...(ticket.project && { [PROPERTIES.project]: [ticket.project] }),
        ...(fix.subtype && { [PROPERTIES.subtype]: fix.subtype }),
        ...(fix.priority !== null && { [PROPERTIES.priority]: fix.priority }),
      })
      ledger.append(id, pageTemplate(voice, fixMission(voice, fix, ledger.page(ticket.id).url || titleOf(ticket))))
      made.push({ id, title: fix.title })
    } catch (error) {
      if (!isRefusal(error)) throw error
      const failure = firstLine(error)
      say(`    ! the fix ticket “${fix.title}” could not be created: ${failure}`)
      return { titles: titles(), failure }
    }
    say(`    + fix ticket: ${fix.title} (${status})`)
  }
  return { titles: titles(), failure: "" }
}

/** A cause found, and fix tickets nobody can read: blocked, and nothing created. */
function refused(desk: ExecutionDesk, job: RunningJob, outcome: Outcome, problem: string): HistoryEntry {
  const { voice } = desk
  return desk.fail(job.ticket, {
    code: "session.no-answer",
    reason: voice.say("diagnostic-fixes-unreadable"),
    detail: problem,
    blocked: true,
    question: voice.say("diagnostic-fixes-unreadable-question", { problem }),
    note: desk.filed(job, outcome, keptFolder(desk, job)),
    outcome,
  })
}
