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
    health: async () => JSON.parse(await asked("/health", {})),
    fixHealth: async (fix) => (JSON.parse(await asked("/health/fix", { ...fix, confirmed: true })) as { done: string }).done,
  }
}
