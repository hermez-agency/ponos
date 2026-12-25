/**
 * What the console asks of the daemon because it takes a session, a clone, or an account of
 * GitHub's: finding ideas, scoring them, where a pull request stands, a ticket started now or
 * from a step of an earlier run, a word to a running session, the branch a ticket left, and
 * whether the installation can run a ticket.
 *
 * The Python's console did these itself. Here one process runs every session, so that each
 * counts in the day's spending and none is started behind the runner's back.
 */

import { Invalid, shortId } from "@ponos/core"
import { getTicket, NotFound } from "@ponos/db"

import { type Ask, NotNow } from "./control.ts"
import { askFork, ForkRefused, NoSuchRun } from "./forks.ts"
import { ticketBranch } from "./git/repository.ts"
import { checksOf } from "./github/checks.ts"
import { pullRequestFiles } from "./github/pull-requests.ts"
import { healthReport, makeFix } from "./health/index.ts"
import { findIdeas, scoreIdeas } from "./ideas.ts"
import { askLaunch, launchAnswer } from "./launches.ts"
import { declaredPath, declaredRepository } from "./projects.ts"
import { pullRequestAt } from "./reviews.ts"
import type { Runner } from "./runner.ts"
import { routeMessage } from "./steering.ts"

/** Somebody is looking at the panel: GitHub has this long, in seconds. */
const GLANCE = 20
/** How long the board has to take a ticket « Run now » names, in seconds: whoever clicked is waiting. */
const LAUNCHED_WITHIN = 30

/** The branch a ticket left in its project's clone, "" for none: looked for on disk, never fetched. */
async function branchOf({ board, config, ledger, resolver }: Runner, id: string): Promise<string> {
  const ticket = getTicket(board, id)
  if (!ticket?.project) return ""
  const page = ledger.page(ticket.project)
  const path = await resolver.locate({ path: declaredPath(page), github: declaredRepository(page), page: page.id })
  return path ? ticketBranch(path, config.runner.branch_prefix, shortId(ticket.id)) : ""
}

export function consoleAsks(serving: () => Runner | null, wake: () => void): Record<string, Ask> {
  const runner = (): Runner => {
    const found = serving()
    if (!found) throw new NotNow("the daemon waits for a configuration that reads")
    return found
  }
  return {
    "ideas/find": async ({ project }) => findIdeas(runner(), String(project ?? "")),
    "ideas/score": async ({ ids }) => {
      return { error: await scoreIdeas(runner(), Array.isArray(ids) ? ids.map(Number) : []) }
    },
    "pull-request": async ({ url }) => {
      const { github } = runner()
      const asked = String(url ?? "")
      if (!pullRequestAt(asked)) throw new Invalid(`${asked} is no pull request`)
      const [checks, files] = await Promise.all([checksOf(github, asked, GLANCE), pullRequestFiles(github, asked, GLANCE)])
      return { checks, files }
    },
    launch: async ({ ticket, force }) => {
      const id = askLaunch(String(ticket ?? ""), { force: force === true })
      wake()
      return (await launchAnswer(id, LAUNCHED_WITHIN)) ?? { status: "refused", message: "the daemon did not answer" }
    },
    fork: async ({ run, position, message }) => {
      const asked = { run: Number(run), position: Number(position), message: String(message ?? "") }
      try {
        const { ticket } = await askFork(runner().board, asked)
        return { ticket }
      } catch (error) {
        if (error instanceof ForkRefused) throw new NotNow(error.message)
        throw error instanceof NoSuchRun ? new NotFound(error.message) : error
      }
    },
    message: async ({ ticket, text, comment, mode }) => {
      const said = { comment: String(comment ?? ""), mode: mode === "follow" ? ("follow" as const) : ("steer" as const) }
      return { reached: routeMessage(runner().board, String(ticket ?? ""), String(text ?? ""), said) !== "" }
    },
    branch: async ({ ticket }) => ({ branch: await branchOf(runner(), String(ticket ?? "")) }),
    health: () => healthReport(runner()),
    "health/fix": async ({ action, by, confirmed, target }) => {
      const asked = { action: String(action ?? ""), target: String(target ?? ""), by: String(by ?? "") }
      return { done: await makeFix(runner(), { ...asked, confirmed: confirmed === true }) }
    },
  }
}
