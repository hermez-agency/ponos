/**
 * What the console asks of the daemon because it takes a session, or an account of GitHub's:
 * finding ideas, scoring them, where a pull request stands,
 * and whether the installation can run a ticket.
 *
 * The Python's console did these itself. Here one process runs every session, so that each
 * counts in the day's spending and none is started behind the runner's back.
 */

import { Invalid } from "@ponos/core"

import { type Ask, NotNow } from "./control.ts"
import { checksOf } from "./github/checks.ts"
import { pullRequestFiles } from "./github/pull-requests.ts"
import { healthReport, makeFix } from "./health/index.ts"
import { findIdeas, scoreIdeas } from "./ideas.ts"
import { pullRequestAt } from "./reviews.ts"
import type { Runner } from "./runner.ts"

/** Somebody is looking at the panel: GitHub has this long, in seconds. */
const GLANCE = 20

export function consoleAsks(serving: () => Runner | null): Record<string, Ask> {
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
    health: () => healthReport(runner()),
    "health/fix": async ({ action, by, confirmed, target }) => {
      const asked = { action: String(action ?? ""), target: String(target ?? ""), by: String(by ?? "") }
      return { done: await makeFix(runner(), { ...asked, confirmed: confirmed === true }) }
    },
  }
}
