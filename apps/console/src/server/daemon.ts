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
import { createInterface } from "node:readline"
import { text } from "node:stream/consumers"

import type { shownIdea, StreamEvent } from "@ponos/core"
import type { Look } from "@ponos/db/versions"

import { Refusal } from "./answers.ts"
import type { FixAsked, HealthReport } from "./health.ts"

/** In ms: a session has a minute to go, and a worktree a container filled takes its time to empty. */
const PATIENCE = 15 * 60_000
const ABSENT = "the daemon does not answer: it runs every session — start it, then try again"
const CUT = "the daemon stopped while this was being answered — send the message again"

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

/** What the runner holds on the disk, in bytes, and the disk itself, in MB: null where the machine would not say. */
export interface DiskSaid {
  sizes: Record<"worktrees" | "logs" | "scratch", number>
  worktrees: { name: string; size: number }[]
  total: number
  free_mb: number | null
  disk_mb: number | null
  min_free_disk_mb: number
  short: boolean
  stale_worktree_days: number
  retention_days: number
  logs_max_mb: number
  clean_done_worktrees: boolean
  measured_at: string
  tidied_at: string
}

export interface OrcaSaid {
  state: string
  service: string
  startup: string
  leased: boolean
}

/** The skills one project's repository brings, and where its clone is. */
export interface RepositorySkills {
  project: string
  root: string
  skills: { name: string; title: string; description: string }[]
}

/** The apps connected on this machine and the token it was given: names and counts, never a secret. */
export interface GitHubSaid {
  apps: ({ slug: string; install_url: string } & Record<string, unknown>)[]
  token: Record<string, unknown>
}

/** A token as GitHub sees it, and whether it was kept. */
export interface TokenSaid {
  saved: boolean
  login: string
  kind: string
  repositories: string[]
  writable: string[]
  missing: { permission: string; level: string }[]
  warnings: string[]
  ok: boolean
}

/** What the page posts to GitHub to have an App made: where, and with what. */
export interface TripAsked {
  /** The address of this console, as the browser reaches it. */
  console: string
  organisation: string
  origin: string
}

/** What a step of the first connection checked: whether it works, and who, or why not. */
export interface CheckSaid {
  ok: boolean
  said: string
}

export interface ClaudeSaid extends CheckSaid {
  /** What signs it in, and what installs it when it is not. */
  command: string
  installed: boolean
  install: string
}

/** What the first connection comes to, for the part of it this machine answers for. */
export interface SetupSaid {
  machine: { state: string; needs: unknown[] }
  provider: { state: string } & Record<string, unknown>
  model: { state: string } & Record<string, unknown>
  github: { state: string } & Record<string, unknown>
  projects: { state: string; root: string; repositories: number }
  channels: { state: string; active: string[] }
}

/** One message of a conversation, and what its session is started with. */
export interface TurnAsked {
  chat: string
  session: string
  resume: boolean
  /** Another session, cut after that message of it. */
  fork: readonly [session: string, message: string] | null
  model: string
  project: string
  message: string
  /** Where this console answers on this machine, "" where it does not. */
  address: string
  /** The file that hands the session its key to this console, "" for none. */
  servers: string
}

export interface TurnOutcome {
  ok: boolean
  stopped: boolean
  answer: string
  error: string
  /** In dollars. */
  cost: number
}

export interface Hearing {
  heard: (event: StreamEvent) => void
  /** Aborted, it ends the session; the turn then comes to what it had said. */
  stop: AbortSignal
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
  /** Make one occurrence of a schedule now: its ticket, or the execution of its workflow. */
  launchSchedule: (id: string) => Promise<{ ticket: string; title: string; run?: string }>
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
  /** Where the clone of `owner/name` is, made under the workspace when there is none; refused with why it could not be. */
  bring: (repository: string) => Promise<{ path: string; made: boolean }>
  /** Drop the worktrees of those tickets, by short id; the folders gone, and those that hold work kept. */
  dropWorktrees: (tickets: readonly string[]) => Promise<{ removed: string[]; kept: string[] }>
  /** Why Ponos's own browser cannot start here, "" when it can, and what installs it. */
  browser: () => Promise<{ missing: string; install: string[] }>
  /** Start one on a project's profile for somebody to drive from the console; its id. */
  openBrowser: (project: string, url: string) => Promise<{ id: string }>
  /** The skills the repositories of those projects bring, for each that is cloned here. */
  repositorySkills: (projects: readonly { id: string; path: string; github: string }[]) => Promise<RepositorySkills[]>
  /** The room the runner takes on this machine's disk, and what keeps it in check. */
  disk: () => Promise<DiskSaid>
  /** The daily tidy, now; the worktrees of the tickets in flight are left alone. */
  cleanDisk: () => Promise<DiskSaid & { removed: number; logs: number; freed: number }>
  /** The screen reader: whether it is on, and whether a session holds it. */
  orca: () => Promise<OrcaSaid>
  switchOrca: (on: boolean) => Promise<OrcaSaid>
  /** One push to the browser that asked: what its push service answered, 0 for nothing. */
  tryPush: (endpoint: string) => Promise<{ status: number }>
  /** What connects this machine to GitHub. */
  github: () => Promise<GitHubSaid>
  /** Keep a token a code ticket can work with; one that lacks a permission is said, and not kept. */
  saveGithubToken: (token: string) => Promise<TokenSaid>
  forgetGithubToken: () => Promise<void>
  /** Start a trip to GitHub, which its `state` is checked against on the way back. */
  connectGithub: (trip: TripAsked) => Promise<{ action: string; manifest: string; state: string }>
  disconnectGithub: (slug: string) => Promise<{ forgotten: string; settings_url: string }>
  /** GitHub's return with the app: where it is installed, why there is none, or a trip nobody knows. */
  githubReturned: (code: string, state: string) => Promise<{ expired: boolean; error: string; install_url: string }>
  /** Where the apps are installed has just changed. */
  githubInstalled: () => Promise<void>
  /** Whether Claude Code is there and signed in. */
  claude: () => Promise<ClaudeSaid>
  /** Who would answer the sessions, asked; with a key, that one rather than the one kept. */
  checkProvider: (provider: string, key: string) => Promise<CheckSaid>
  /** The account a pull request would be opened as. */
  githubAccount: () => Promise<Record<string, unknown>>
  /** The repositories already under the workspace, which is made when it is missing. */
  repositories: () => Promise<{ root: string; said: string; repositories: { name: string; path: string; remote: string }[] }>
  /** Each channel of the configuration, asked whether it answers. */
  channels: () => Promise<{ name: string; ok: boolean; said: string }[]>
  /** Why no session can start here, "" when nothing says so, and the command that mends it. */
  cause: () => Promise<{ cause: string; command: string }>
  setup: () => Promise<SetupSaid>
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
  /** Why a message to the workspace could not be answered, "" when it can. */
  conversationReady: () => Promise<string>
  /** Answer one message of a conversation, its session heard as it goes. */
  converse: (asked: TurnAsked, hearing: Hearing) => Promise<TurnOutcome>
  /** What a light model answers when asked for a conversation's title; "" when it could not say. */
  titleFor: (chat: string, prompt: string) => Promise<string>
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
  const converse = (turn: TurnAsked, { heard, stop }: Hearing) =>
    new Promise<TurnOutcome>((done, failed) => {
      // No limit here: a session may be silent for as long as a command of its own runs.
      const asking = request({ socketPath, path: "/chat/turn", method: "POST" })
      const halt = () => void asked("/chat/stop", { session: turn.session }).catch(() => {})
      const over = () => stop.removeEventListener("abort", halt)
      asking.on("error", () => failed(new Refusal(503, ABSENT)))
      asking.on("response", (answer) => {
        const { statusCode = 500 } = answer
        if (statusCode >= 300) {
          text(answer).then((said) => failed(new Refusal(statusCode, said || "the daemon could not do it")), failed)
          return
        }
        // Held from here on: a stop asked for before that would have found nothing to stop.
        if (stop.aborted) halt()
        else stop.addEventListener("abort", halt)
        const lines = createInterface({ input: answer })
        lines.on("line", (line) => {
          const said = JSON.parse(line) as { event?: StreamEvent; done?: TurnOutcome; failed?: string }
          if (said.event) heard(said.event)
          else if (said.done) done(said.done)
          else failed(new Error(said.failed))
        })
        // A daemon killed as it answers: the reader hands on the error of the connection, and unheard it would end the console.
        lines.on("error", () => lines.close())
        // Whatever was said before settled it already.
        lines.on("close", () => {
          over()
          failed(new Refusal(503, CUT))
        })
      })
      asking.end(JSON.stringify(turn))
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
    launchSchedule: async (id) => JSON.parse(await asked("/schedule/launch", { id })),
    fork: async (run, position, message) => void (await asked("/fork", { run, position, message })),
    message: async (ticket, said) => (JSON.parse(await asked("/message", { ticket, ...said })) as { reached: boolean }).reached,
    branch: async (ticket) => (JSON.parse(await asked("/branch", { ticket })) as { branch: string }).branch,
    locate: async (declared) => (JSON.parse(await asked("/project/where", declared)) as { path: string }).path,
    origin: async (folder) => (JSON.parse(await asked("/project/origin", { folder })) as { origin: string }).origin,
    bring: async (repository) => JSON.parse(await asked("/project/bring", { repository })),
    dropWorktrees: async (tickets) => JSON.parse(await asked("/project/worktrees", { tickets })),
    browser: async () => JSON.parse(await asked("/browser", {})),
    openBrowser: async (project, url) => JSON.parse(await asked("/browser/open", { project, url })),
    repositorySkills: async (projects) => {
      return (JSON.parse(await asked("/project/skills", { projects })) as { found: RepositorySkills[] }).found
    },
    disk: async () => JSON.parse(await asked("/disk", {})),
    cleanDisk: async () => JSON.parse(await asked("/disk/clean", {})),
    orca: async () => JSON.parse(await asked("/orca", {})),
    switchOrca: async (on) => JSON.parse(await asked("/orca/switch", { on })),
    tryPush: async (endpoint) => JSON.parse(await asked("/push/test", { endpoint })),
    github: async () => JSON.parse(await asked("/github", {})),
    saveGithubToken: async (token) => JSON.parse(await asked("/github/token", { token })),
    forgetGithubToken: async () => void (await asked("/github/token/forget", {})),
    connectGithub: async (trip) => JSON.parse(await asked("/github/connect", trip)),
    disconnectGithub: async (slug) => JSON.parse(await asked("/github/disconnect", { slug })),
    githubReturned: async (code, trip) => JSON.parse(await asked("/github/callback", { code, state: trip })),
    githubInstalled: async () => void (await asked("/github/installed", {})),
    claude: async () => JSON.parse(await asked("/setup/claude", {})),
    checkProvider: async (provider, key) => JSON.parse(await asked("/setup/provider", { provider, key })),
    githubAccount: async () => JSON.parse(await asked("/setup/github", {})),
    repositories: async () => JSON.parse(await asked("/setup/repositories", {})),
    channels: async () => {
      const said = JSON.parse(await asked("/setup/channels", {})) as { channels: { name: string; ok: boolean; said: string }[] }
      return said.channels
    },
    cause: async () => JSON.parse(await asked("/setup/cause", {})),
    setup: async () => JSON.parse(await asked("/setup/summary", {})),
    usage: async () => JSON.parse(await asked("/usage", {})),
    look: async (channel, clock) => JSON.parse(await asked("/update/look", { channel, clock })),
    install: async (channel) => JSON.parse(await asked("/update/install", { channel })),
    reload: async () => void (await asked("/reload")),
    conversationReady: async () => (JSON.parse(await asked("/chat/ready", {})) as { missing: string }).missing,
    converse,
    titleFor: async (chat, prompt) => (JSON.parse(await asked("/chat/title", { chat, prompt })) as { answer: string }).answer,
    health: async () => JSON.parse(await asked("/health", {})),
    fixHealth: async (fix) => (JSON.parse(await asked("/health/fix", { ...fix, confirmed: true })) as { done: string }).done,
  }
}
