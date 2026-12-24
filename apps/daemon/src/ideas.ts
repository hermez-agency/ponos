/**
 * Finding ideas on a schedule — `web/planned.py`, and what it calls of `web/ideas.py`.
 *
 * The Python does it from the console, which already held the board in memory. The board is in
 * `ponos.db` for both now, and the daemon is the one that runs sessions: ideas are found
 * whether or not a console is served.
 *
 * **A pass is taken before it is done.** The next moment is written first, so that a daemon
 * restarted in the middle of one does not pay for it twice, and one that was off for a week
 * runs a single one. The first moment of a schedule just written is waited for, never fired.
 *
 * **A project is skipped, never failed.** Too many ideas still unsorted, the budget spent, a
 * session that did not start: it is remembered on the pass, and stepped over. The budget is
 * read between two projects: a session stopped halfway is paid for and gives nothing.
 */

import { randomUUID } from "node:crypto"
import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import {
  allowedModel,
  bare,
  firstLine,
  freshIdeas,
  IDEA_TICKETS,
  ideaEstimate,
  ideaPrompt,
  type IdeaSources,
  IDEAS_TIMEOUT_MINUTES,
  Invalid,
  isCovered,
  localStamp,
  nextPass,
  parseIdeas,
  round,
  SCORE_CEILING_USD,
  scheduleProblem,
  scheduleSignature,
  type State,
  STATUS,
} from "@ponos/core"
import {
  type IdeaPass,
  knownIdeas,
  listIdeas,
  listTickets,
  logFile,
  type Page,
  planPass,
  plannedPass,
  privateDir,
  recordIdeas,
  recordPass,
  stateDir,
} from "@ponos/db"

import { type AsideDesk, isMishap } from "./aside.ts"
import type { Desk } from "./desk.ts"
import { activeGoals } from "./goals.ts"
import { declaredPath, declaredRepository, isShelved, type Resolver } from "./projects.ts"
import { providerEnvironment } from "./provider.ts"
import type { Allowance } from "./reports/allowance.ts"
import { holdCredits } from "./reports/credits.ts"
import { isRefusal } from "./reports/desk.ts"
import { announce } from "./reports/tell.ts"
import { paid } from "./session/paid.ts"

const LANGUAGES = { en: "English", fr: "French" }
const READMES = ["README.md", "README", "readme.md", "README.rst", "README.txt"]

export interface IdeasDesk extends Omit<AsideDesk, "agentOf" | "bodyOf" | "claimed"> {
  readonly settings: Desk["settings"]
  readonly resolver: Pick<Resolver, "brief" | "locate">
  readonly allowance: Pick<Allowance, "waitingForCredits">
  isPaused: () => boolean
}

/** The credits ran out under a batch: there is no next one either. */
class OutOfCredit extends Error {}

const nameOf = ({ title }: Page): string => title || "(untitled project)"
const byName = (one: Page, other: Page): number => {
  const [a, b] = [nameOf(one).toLowerCase(), nameOf(other).toLowerCase()]
  return a < b ? -1 : Number(a > b)
}

/** One look at the clock: the pass that is due, done; null when none is. */
export async function lookForIdeas(desk: IdeasDesk, now = new Date()): Promise<IdeaPass | null> {
  const { board, config, dryRun, say } = desk
  if (dryRun) return null
  const { runner } = config
  const signature = scheduleSignature(runner)
  const upcoming = scheduleProblem(runner) ? null : nextPass(runner, now)
  const planned = plannedPass(board)
  if (!upcoming) {
    if (planned) planPass(board, signature, null)
    return null
  }
  if (planned?.signature !== signature) {
    planPass(board, signature, upcoming)
    say(`  💡 ideas: first pass ${localStamp(upcoming, "minutes")}`)
    return null
  }
  if (planned.at > now) return null
  planPass(board, signature, upcoming)
  if (desk.isPaused()) {
    say("  💡 ideas: Ponos is paused, this pass is skipped")
    return null
  }
  return passOver(desk, now)
}

/** Look for ideas in every project the schedule covers, the workspace first. */
async function passOver(desk: IdeasDesk, now: Date): Promise<IdeaPass> {
  const { board, config, say } = desk
  const { ideas_budget_usd: budget, ideas_notify, ideas_per_batch, ideas_skip_above: most } = config.runner
  const pass: IdeaPass = { at: localStamp(now, "minutes"), found: 0, cost_usd: 0, projects: 0, skipped: {}, error: "" }
  const found: string[] = []
  let scopes: (Page | null)[] = []
  try {
    scopes = covered(desk)
  } catch (error) {
    if (!isRefusal(error)) throw error
    pass.error = `the projects could not be read: ${firstLine(error)}`
  }
  if (scopes.length > 0 && (await desk.allowance.waitingForCredits())) {
    scopes = []
    pass.error = "out of credit"
  }
  for (const project of scopes) {
    const label = project ? nameOf(project) : "the workspace"
    const skip = (why: string) => {
      pass.skipped[label] = why
      say(`  💡 ideas: ${label} skipped — ${why}`)
    }
    if (budget && pass.cost_usd >= budget) {
      skip(`the budget of $${budget.toFixed(2)} is spent`)
      continue
    }
    try {
      const unsorted = listIdeas(board, project?.id ?? "").length
      if (most && unsorted >= most) {
        skip(`${unsorted} new ideas waiting (limit ${most})`)
        continue
      }
      const { cost, count } = await generateIdeas(desk, project, ideas_per_batch)
      pass.projects += 1
      pass.cost_usd += cost
      pass.found += count
      if (count > 0) found.push(`${label}: ${count}`)
    } catch (error) {
      if (!(error instanceof OutOfCredit) && !isMishap(error)) throw error
      skip(firstLine(error))
      if (!(error instanceof OutOfCredit)) continue
      pass.error = "out of credit"
      break
    }
  }
  pass.cost_usd = round(pass.cost_usd * 1e6) / 1e6
  recordPass(board, pass)
  say(`  💡 ideas: ${pass.found} found for ${pass.projects} scope(s), $${pass.cost_usd.toFixed(4)}`)
  if (ideas_notify && pass.found > 0) {
    announce(desk, `Ponos — ${pass.found} new idea${pass.found === 1 ? "" : "s"}`, found.join("\n"))
  }
  return pass
}

/** The projects a pass covers, null being the workspace. */
function covered({ config, ledger, settings }: IdeasDesk): (Page | null)[] {
  const said = settings.everyIdeas()
  const projects = ledger.query("projects").filter((page) => {
    const id = bare(page.id)
    return isCovered(config.runner, { id, name: nameOf(page), own: said.get(id) ?? null, shelved: isShelved(page) })
  })
  return [...(config.runner.ideas_workspace ? [null] : []), ...projects.toSorted(byName)]
}

/** Ask one session for a batch, and keep what is new of it. The batch is written even when nothing is. */
async function generateIdeas(desk: IdeasDesk, page: Page | null, count: number): Promise<{ cost: number; count: number }> {
  const { board, config } = desk
  const project = page ? bare(page.id) : ""
  const model = allowedModel(config.runner.ideas_model)
  const [known, tickets] = [knownIdeas(board, project), latestTickets(desk, project)]
  const about = page ? await ofProject(desk, page) : ofWorkspace(desk)
  const prompt = ideaPrompt({
    ...about,
    tickets,
    known,
    objectives: activeGoals(desk.ledger, project),
    language: LANGUAGES[desk.voice.language],
    count,
  })
  const estimate = ideaEstimate(prompt)
  // It would be stopped by its ceiling after having been paid for.
  if (estimate > SCORE_CEILING_USD) {
    const [asked, most] = [estimate.toFixed(2), SCORE_CEILING_USD.toFixed(2)]
    throw new Invalid(`The prompt would cost about $${asked}, over the $${most} a call may spend`)
  }
  const short = (project || "global").slice(0, 8)
  const cwd = join(stateDir(), "scratch", `ideas-${short}-${randomUUID().slice(0, 6)}`)
  let outcome
  try {
    privateDir(cwd)
    outcome = await paid(desk, "", {
      prompt,
      cwd,
      log: logFile(stateDir(), `ideas-${short}`),
      model,
      // It reads what it is given and answers: the mode a conversation runs in is more than it needs.
      permissionMode: config.runner.reply_permission_mode,
      timeoutMinutes: IDEAS_TIMEOUT_MINUTES,
      environment: providerEnvironment(config),
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
  holdCredits(desk, outcome)
  if (outcome.exhausted) {
    recordIdeas(board, { project, model, cost: outcome.cost || null, ideas: [], error: "out of credit" })
    throw new OutOfCredit("out of credit — try again once it is back")
  }
  const proposed = outcome.ok ? parseIdeas(outcome.answer, project) : []
  const { kept } = freshIdeas(proposed, [...known, ...tickets.map(([title]) => title)])
  const error = kept.length > 0 ? "" : outcome.error || "the session proposed nothing new"
  recordIdeas(board, { project, model, cost: outcome.cost, ideas: kept.slice(0, count), error })
  return { cost: outcome.cost, count: Math.min(kept.length, count) }
}

/** A project, by its brief and the README of its clone, wherever that is. */
async function ofProject({ resolver }: IdeasDesk, page: Page): Promise<IdeaSources> {
  const place = await resolver.locate({ path: declaredPath(page), github: declaredRepository(page), page: page.id })
  return { project: nameOf(page), brief: resolver.brief(page.id), readme: place ? readmeOf(place) : "" }
}

function readmeOf(place: string): string {
  for (const name of READMES) {
    try {
      return readFileSync(join(place, name), "utf8")
    } catch {
      // Under another name, or none at all.
    }
  }
  return ""
}

function ofWorkspace({ ledger, standing }: IdeasDesk): IdeaSources {
  const projects = ledger.query("projects").filter((page) => !isShelved(page))
  return { projects: projects.toSorted(byName).map(nameOf), context: standing() }
}

/**
 * The tickets edited last, of a project or of the board: what is done and being done is what an
 * idea must not repeat. A draft is neither.
 */
function latestTickets({ board, ledger }: IdeasDesk, project: string): [title: string, column: string][] {
  const names = new Map(ledger.query("projects").map((page) => [bare(page.id), nameOf(page)]))
  return listTickets(board, { project })
    .filter(({ status, title }) => title && status !== STATUS.draft)
    .toSorted((one, other) => (one.edited_at < other.edited_at ? 1 : -1))
    .slice(0, IDEA_TICKETS)
    .map(({ project: its, status, title }) => {
      const owner = project ? "" : names.get(its)
      return [title, owner ? `${columnOf(status)}, ${owner}` : columnOf(status)]
    })
}

/** A column by the name the console gives it: `running`, where the board says `progress`. */
function columnOf(status: string): string {
  const states = Object.keys(STATUS) as State[]
  return states.find((state) => STATUS[state] === status) ?? status
}
