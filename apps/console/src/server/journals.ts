/**
 * The journals: the runner's history, the session logs, and the runs of one ticket —
 * `web/journals.py`.
 *
 * Never written here: what a session did is what it did. A log is always named, never given as
 * a path, so that nothing outside the logs directory is read.
 */

import { createReadStream, statSync } from "node:fs"
import { join } from "node:path"
import { createInterface } from "node:readline"

import { describeEvent, modelVersionLabel, STATUS, type Step } from "@ponos/core"
import { getRun, getTicket, journalPath, journalTail, listRuns, logsDir, NotFound, runSteps, ticketOfLog } from "@ponos/db"

import { Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"
import { eventOf, logNames } from "./tail.ts"

const LOGS_LISTED = 40
const SECOND = 1_000_000_000n
/** What of a session is shown: its end. The count beside is of the whole. */
const STEPS_SHOWN = 1000
const LINES_AT_MOST = 2000

/** The newest session logs, of one ticket when its short id is given. */
export function sessionLogs({ state }: PonosConsole, short: string) {
  const folder = logsDir(state)
  const named = logNames(folder).toReversed().map((name) => ({ name, ticket: ticketOfLog(name) }))
  const logs = named.filter(({ ticket }) => !short || ticket === short).slice(0, LOGS_LISTED)
  return {
    logs: logs.flatMap((log) => {
      const file = statSync(join(folder, log.name), { bigint: true, throwIfNoEntry: false })
      if (!file) return []
      // Seconds and nanoseconds apart, as Python adds them: `mtimeMs` has lost the last digits.
      const at = Number(file.mtimeNs / SECOND) + Number(file.mtimeNs % SECOND) * 1e-9
      return [{ ...log, at, size: Number(file.size) }]
    }),
  }
}

/** One session, as the steps it was made of. */
export async function sessionLog({ state }: PonosConsole, name: string) {
  const path = join(logsDir(state), name)
  if (!name.endsWith(".jsonl") || !statSync(path, { throwIfNoEntry: false })?.isFile()) {
    const rotated = name.endsWith(".jsonl") && ticketOfLog(name)
    throw new NotFound(rotated ? `log removed by the rotation: ${name}` : `no such log: ${name}`)
  }
  const steps: Step[] = []
  let count = 0
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    const found = describeEvent(eventOf(line) ?? {})
    count += found.length
    steps.push(...found)
    if (steps.length > 2 * STEPS_SHOWN) steps.splice(0, steps.length - STEPS_SHOWN)
  }
  return { name, count, steps: steps.slice(-STEPS_SHOWN).map(({ label, detail, said }) => ({ label, detail, said })) }
}

/** The end of `ponos.log`, for whoever has no terminal at hand. */
export function serviceLog({ state }: PonosConsole, lines: number) {
  return { path: journalPath(state), lines: journalTail(state, Math.max(1, Math.min(lines, LINES_AT_MOST))) }
}

/** Every run of one ticket, the newest first. */
export function ticketRuns({ board }: PonosConsole, ticket: string) {
  const runs = listRuns(board, ticket)
  return { runs: runs.map((run) => ({ ...run, model_label: modelVersionLabel(run.reported || run.model || "") })) }
}

function runNamed({ board }: PonosConsole, id: number) {
  const run = getRun(board, id)
  if (!run) throw new NotFound(`no such run: ${id}`)
  return run
}

/** One page of a run's steps: its end, what came before `before`, or after `after`. */
export function stepsOf(console: PonosConsole, id: number, page: { before: number; after: number; limit?: number }) {
  const { ended_at } = runNamed(console, id)
  return { ...runSteps(console.board, id, page), ended: Boolean(ended_at) }
}

/**
 * « Start again from here »: the ticket of this run back to ready, its next session cut after
 * this step. Refused while the ticket is in progress: a branch asked under a session would be
 * taken by nobody until it ends.
 */
export async function forkRun(console: PonosConsole, id: number, position: number, message: string) {
  const { ticket } = runNamed(console, id)
  if (getTicket(console.board, ticket)?.status === STATUS.running) {
    throw new Refusal(409, "this ticket is in progress: stop it before starting again from one of its steps")
  }
  await console.daemon.fork(id, position, message)
  const { status } = await console.tickets.setStatus(ticket, "ready")
  return { ticket, run: id, position, status }
}
