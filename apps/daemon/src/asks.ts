/**
 * What the console asks of the daemon because it takes a session, a clone, or an account of
 * GitHub's: finding ideas, scoring them, where a pull request stands, a ticket started now or
 * from a step of an earlier run, a word to a running session, the branch a ticket left,
 * where a project is on this machine, what is left of the subscription, whether the
 * installation can run a ticket, a newer version looked for and put in place, and a turn of a
 * conversation.
 *
 * The Python's console did these itself. Here one process runs every session, so that each
 * counts in the day's spending and none is started behind the runner's back.
 */

import { Invalid, shortId } from "@ponos/core"
import { Busy, getTicket, installing, NotFound, stateDir } from "@ponos/db"
import { installed, isStale } from "@ponos/db/versions"

import { githubAsks } from "./asks-github.ts"
import { machineAsks } from "./asks-machine.ts"
import { setupAsks } from "./asks-setup.ts"
import { dropFor } from "./cleanup.ts"
import { type Ask, NotNow, type Stream } from "./control.ts"
import { askTitle, takeTurn } from "./conversation.ts"
import { askFork, ForkRefused, NoSuchRun } from "./forks.ts"
import { GitError, remoteUrl, ticketBranch } from "./git/repository.ts"
import { checksOf } from "./github/checks.ts"
import { pullRequestFiles } from "./github/pull-requests.ts"
import { healthReport, makeFix } from "./health/index.ts"
import { findIdeas, scoreIdeas } from "./ideas.ts"
import { leftAlone } from "./installed/files.ts"
import { check } from "./installed/remote.ts"
import { install } from "./installed/update.ts"
import { askLaunch, launchAnswer } from "./launches.ts"
import { declaredPath, declaredRepository } from "./projects.ts"
import { launchSchedule } from "./recurrence.ts"
import { pullRequestAt } from "./reviews.ts"
import type { Runner } from "./runner.ts"
import { which } from "./shell.ts"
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

/**
 * The newest version of the channel put in use: what it was, and why it was not, "" when it
 * was. Asked again of the remote under the lock, so nothing the console says chooses it.
 */
async function putNewest(state: string, channel: string) {
  let held: ReturnType<typeof installing>
  try {
    held = installing(state)
  } catch (error) {
    throw error instanceof Busy ? new NotNow("the daemon is installing an update") : error
  }
  try {
    const own = installed()
    const found = await check(state, channel, own)
    const error = found.reason || (own && isStale(found) ? await install(state, found, own) : "")
    return { ...found, error, left: own && !error ? leftAlone(own.app) : [] }
  } finally {
    held.release()
  }
}

function runnerOf(serving: () => Runner | null): Runner {
  const found = serving()
  if (!found) throw new NotNow("the daemon waits for a configuration that reads")
  return found
}

const textIn = (value: unknown): string => (typeof value === "string" ? value : "")

/** What is told as it goes: the turn of a conversation, ended when the console hangs up. */
export function consoleStreams(serving: () => Runner | null): Record<string, Stream> {
  return {
    "chat/turn": (given, tell, gone) => {
      const runner = runnerOf(serving)
      const { chat, message, model, project, resume, servers, session, address } = given
      const fork = Array.isArray(given["fork"]) ? given["fork"].map(textIn) : []
      const asked = {
        chat: textIn(chat),
        session: textIn(session),
        resume: resume === true,
        fork: fork[0] && fork[1] ? { session: fork[0], anchor: fork[1] } : null,
        model: textIn(model),
        project: textIn(project),
        message: textIn(message),
        address: textIn(address),
        servers: textIn(servers),
      }
      gone.addEventListener("abort", () => runner.conversing.get(asked.session)?.abort())
      return takeTurn(runner, asked, tell)
    },
  }
}

export function consoleAsks(serving: () => Runner | null, wake: () => void): Record<string, Ask> {
  const runner = () => runnerOf(serving)
  return {
    /** What a turn would fail for, before the message is taken; "" when it can be answered. */
    "chat/ready": async () => {
      runner()
      return { missing: which("claude") ? "" : "claude not found in PATH" }
    },
    "chat/stop": async ({ session }) => {
      runner().conversing.get(String(session ?? ""))?.abort()
      return {}
    },
    "chat/title": async ({ chat, prompt }) => ({ answer: await askTitle(runner(), String(chat ?? ""), String(prompt ?? "")) }),
    ...machineAsks(runner),
    ...githubAsks(runner),
    ...setupAsks(runner),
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
    "schedule/launch": ({ id }) => {
      const { id: ticket, ticket: title, run } = launchSchedule(runner(), String(id ?? ""))
      return Promise.resolve({ ticket, title, ...(run ? { run } : {}) })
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
    "project/where": async ({ path, github, page }) => {
      const declared = { path: String(path ?? ""), github: String(github ?? ""), page: String(page ?? "") }
      return { path: (await runner().resolver.locate(declared)) ?? "" }
    },
    "project/origin": async ({ folder }) => ({ origin: await remoteUrl(String(folder ?? "")) }),
    "project/bring": async ({ repository }) => {
      try {
        return await runner().resolver.bring(String(repository ?? ""))
      } catch (error) {
        throw error instanceof GitError ? new Invalid(error.message) : error
      }
    },
    "project/worktrees": ({ tickets }) => dropFor(runner(), new Set(Array.isArray(tickets) ? tickets.map(String) : [])),
    usage: async () => {
      const { usage } = runner()
      const reading = await usage.read()
      return { windows: reading?.windows ?? [], readAt: reading?.readAt ?? 0, lastRead: usage.lastRead() }
    },
    "update/look": ({ channel, clock }) => check(stateDir(), String(channel ?? ""), installed(), { clock: clock === true }),
    "update/install": ({ channel }) => putNewest(stateDir(), String(channel ?? "")),
    health: () => healthReport(runner()),
    "health/fix": async ({ action, by, confirmed, target }) => {
      const asked = { action: String(action ?? ""), target: String(target ?? ""), by: String(by ?? "") }
      return { done: await makeFix(runner(), { ...asked, confirmed: confirmed === true }) }
    },
  }
}
