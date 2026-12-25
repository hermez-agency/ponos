/**
 * What the console asks of the daemon, and nothing more: the one place its routes meet a
 * process that is not theirs.
 *
 * The board is in `ponos.db`, so an order given while no daemon is there is not lost: it
 * finds the ticket at its next look. Ending a session is another matter: only who holds it
 * can. With no daemon to do it the session may well go on, held by its tether, so it is
 * refused, in words, rather than the ticket moved from under it. So is what takes a session
 * or an account of GitHub's: the daemon runs every session, and counts what it costs.
 */

import { request } from "node:http"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import type { shownIdea } from "@ponos/core"
import type { Look } from "@ponos/db/versions"

import { Refusal } from "./answers.ts"
import type { FixAsked, HealthReport } from "./health.ts"

/** In ms: a session has a minute to go, and a worktree a container filled takes its time to empty. */
const PATIENCE = 15 * 60_000
const ABSENT = "the daemon does not answer: it runs every session — start it, then try again"

export type StopAction = "pause" | "abandon"

/** A batch of ideas, as it was kept. */
export interface FoundIdeas {
  batch: number
  ideas: ReturnType<typeof shownIdea>[]
  dropped: string[]
  cost_usd: number
  model: string
  error: string
}

export interface PullRequestSaid {
  checks: { name: string; bucket: string; link: string }[]
  files: { path: string; additions: number; deletions: number }[]
}

/** What « Run now » came to: `started`, `full` when every place is taken, or `refused` and why. */
export interface Launched {
  status: string
  message: string
}

/** What is left of the subscription, window by window, and when that was read. */
export interface UsageRead {
  windows: { name: string; percent: number; resetsAt: number }[]
  readAt: number
  lastRead: number
}

export interface Daemon {
  /** Look at the board now, rather than at the next look. Nothing, when none runs. */
  wake: () => void
  /**
   * End the session of a ticket in progress, and what it started. Answered once both are
   * gone, the worktree saved on its branch (`pause`) or removed (`abandon`).
   */
  stop: (ticket: string, action: StopAction) => Promise<void>
  /** Look for one batch of ideas, for a project or, with "", for the workspace. */
  findIdeas: (project: string) => Promise<FoundIdeas>
  /** Score a few ideas of one scope, and write it on each; why it failed, "" when it did not. */
  scoreIdeas: (ids: readonly number[]) => Promise<string>
  /** What GitHub says of a pull request now; empty lists where it says nothing. */
  pullRequest: (url: string) => Promise<PullRequestSaid>
  /** Give a ticket a free place now; `force`, one past the limit, once. */
  launch: (ticket: string, force: boolean) => Promise<Launched>
  /** Write down that a run's ticket starts again from this step of it. */
  fork: (run: number, position: number, message: string) => Promise<void>
  /** Hand a word to the ticket's running session; false when none runs that would hear it. */
  message: (ticket: string, said: { text: string; comment: string; mode: string }) => Promise<boolean>
  /** The branch a ticket left in its project's clone, "" for none. */
  branch: (ticket: string) => Promise<string>
  /** Where a project's clone is on this machine, "" when there is none. */
  locate: (declared: { path?: string; github?: string; page?: string }) => Promise<string>
  /** The address of a folder's `origin`, "" when it has none. */
  origin: (folder: string) => Promise<string>
  /** Drop the worktrees of those tickets, by short id; the folders gone, and those that hold work kept. */
  dropWorktrees: (tickets: readonly string[]) => Promise<{ removed: string[]; kept: string[] }>
  /** Why Ponos's own browser cannot start here, "" when it can. */
  missingBrowser: () => Promise<string>
  /** What is left of the subscription; no window when nobody could say. */
  usage: () => Promise<UsageRead>
  /** Look for a newer version; `clock` when that look counts as the daemon's own. */
  look: (channel: string, clock: boolean) => Promise<Look>
  /** Put the newest version in use; refused with 409 while another is being installed. */
  install: (channel: string) => Promise<Look & { error: string; left: string[] }>
  /** Have it start again on the version now in use. */
  reload: () => Promise<void>
  /** Whether the installation can run a ticket, checked now. */
  health: () => Promise<HealthReport>
  /** Make a fix a check offered, confirmed by whoever asked; what was done. */
  fixHealth: (asked: FixAsked) => Promise<string>
}

/** The daemon of this state directory, on its socket. */
export function socketDaemon(state: string): Daemon {
  const socketPath = join(state, "daemon.sock")
  const asked = (path: string, given?: object) =>
    new Promise<string>((done, failed) => {
      const asking = request({ socketPath, path, method: "POST", timeout: PATIENCE })
      asking.on("response", (answer) => {
        const { statusCode = 500 } = answer
        text(answer).then((said) => {
          if (statusCode < 300) done(said)
          else failed(new Refusal(statusCode, said || "the daemon could not do it"))
        }, failed)
      })
      asking.on("timeout", () => asking.destroy())
      asking.on("error", () => failed(new Refusal(503, ABSENT)))
      asking.end(given && JSON.stringify(given))
    })
  return {
    wake: () => {
      const asking = request({ socketPath, path: "/wake", method: "POST", timeout: 2000 })
      asking.on("response", (answer) => answer.resume())
      asking.on("timeout", () => asking.destroy())
      asking.on("error", () => {}) // No daemon behind this console: the board waits for one.
      asking.end()
    },
    stop: async (ticket, action) => void (await asked(`/stop/${ticket}/${action}`)),
    findIdeas: async (project) => JSON.parse(await asked("/ideas/find", { project })),
    scoreIdeas: async (ids) => (JSON.parse(await asked("/ideas/score", { ids })) as { error: string }).error,
    pullRequest: async (url) => JSON.parse(await asked("/pull-request", { url })),
    launch: async (ticket, force) => JSON.parse(await asked("/launch", { ticket, force })),
    fork: async (run, position, message) => void (await asked("/fork", { run, position, message })),
    message: async (ticket, said) => (JSON.parse(await asked("/message", { ticket, ...said })) as { reached: boolean }).reached,
    branch: async (ticket) => (JSON.parse(await asked("/branch", { ticket })) as { branch: string }).branch,
    locate: async (declared) => (JSON.parse(await asked("/project/where", declared)) as { path: string }).path,
    origin: async (folder) => (JSON.parse(await asked("/project/origin", { folder })) as { origin: string }).origin,
    dropWorktrees: async (tickets) => JSON.parse(await asked("/project/worktrees", { tickets })),
    missingBrowser: async () => (JSON.parse(await asked("/browser", {})) as { missing: string }).missing,
    usage: async () => JSON.parse(await asked("/usage", {})),
    look: async (channel, clock) => JSON.parse(await asked("/update/look", { channel, clock })),
    install: async (channel) => JSON.parse(await asked("/update/install", { channel })),
    reload: async () => void (await asked("/reload")),
    health: async () => JSON.parse(await asked("/health", {})),
    fixHealth: async (fix) => (JSON.parse(await asked("/health/fix", { ...fix, confirmed: true })) as { done: string }).done,
  }
}
