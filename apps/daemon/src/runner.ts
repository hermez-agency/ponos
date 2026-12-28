/**
 * The run every chapter is handed — `base.py` and `runner.py`.
 *
 * In Python it is one object put together out of the chapters themselves; here it answers what
 * each of them asks of a run (`DeliveryDesk`, `PreparationDesk`, `ExecutionDesk`…), and holds
 * what has to last as long as the runner does: what is in hand, whom a ticket is with, what it
 * has already said. It decides nothing. The daemon's loop is `scheduler.ts`, a single pass
 * `pass.ts`.
 *
 * **What the configuration says is read off it each time**, so that a file saved in the
 * console is followed without a restart (`reconfigure`).
 */

import { hostname } from "node:os"

import { actsInBrowser, type Agent, type Goal, type Kind, kindOf, splitPage, trim, TYPES, Voice } from "@ponos/core"
import { type Config, consoleUrl, Http, inContainer, type Installation } from "@ponos/core/agent"
import {
  agentOf,
  BrowserHolds,
  type ConfigChange,
  type ConfigFile,
  CreditWaits,
  currentPause,
  type Database,
  ensureProjectless,
  followedSessions,
  Ledger,
  Library,
  Memories,
  Notes,
  type Providers,
  providers,
  ProjectSettings,
  Skills,
  Spending,
  type TicketRecord,
  type Vault,
} from "@ponos/db"

import { secondAttempt } from "./attempts.ts"
import { type BoardDesk, projectOf } from "./board/desk.ts"
import { momentOf, networkProbe } from "./board/moment.ts"
import { missingChromium } from "./browser/chromium.ts"
import { browsing } from "./browser/given.ts"
import { neededProfiles } from "./browser/profiles.ts"
import { type CleanupDesk, tidy } from "./cleanup.ts"
import type { ConversationDesk } from "./conversation.ts"
import type { Errand } from "./delivery/desk.ts"
import { MergeLine } from "./delivery/line.ts"
import { ciBeforeReview } from "./execution/ci.ts"
import { type Browsing, type ExecutionDesk, type RunningJob, runningJob } from "./execution/desk.ts"
import { runSession } from "./execution/session.ts"
import { keptCommits } from "./execution/text.ts"
import { GitHubApps } from "./github/app.ts"
import { GitHub } from "./github/github.ts"
import { GitHubAccess } from "./github/token.ts"
import { goalOf } from "./goals.ts"
import { log } from "./log.ts"
import { Outside } from "./outside.ts"
import { Resolver } from "./projects.ts"
import { template } from "./prompts/fill.ts"
import { DELIVERY, REPAIR, RESOLVE } from "./prompts/frames.ts"
import { checkLogin } from "./provider.ts"
import { reporting, type Reporting } from "./reports.ts"
import { Allowance } from "./reports/allowance.ts"
import { isRefusal, type OpenRun, type Outward, type Usage, type Wait } from "./reports/desk.ts"
import { Room, type RoomDesk } from "./reports/room.ts"
import { SignIn } from "./reports/sign-in.ts"
import { reachable, RESOURCES, share } from "./resources.ts"
import type { CiSaid, PickUp, Reading } from "./review.ts"
import { reviewSessions } from "./review-sessions.ts"
import type { Job, Outcome } from "./session/outcome.ts"
import { SubscriptionUsage } from "./usage.ts"

export interface RunnerOptions {
  board: Database
  state: string
  vault: Vault
  file: Pick<ConfigFile, "edit" | "load" | "keptSecrets">
  machine: Installation
  dryRun?: boolean
  say?: (message: string) => void
  /** What the machine and the services answer; a test says it instead. */
  outward?: Outward
  usage?: Usage
  login?: ExecutionDesk["login"]
  resources?: RoomDesk["resources"]
  reachable?: () => Promise<boolean>
}

const NOBODY: Agent = { name: "", brief: "", model: "" }

/** What follows the configuration, made again when it changes. */
interface Configured {
  config: Config
  ledger: Ledger
  github: GitHub
  providers: Providers
}

export class Runner implements ConversationDesk, ExecutionDesk, BoardDesk, RoomDesk, CleanupDesk, Reporting {
  readonly board: Database
  readonly state: string
  readonly vault: Vault
  readonly dryRun: boolean
  /** Neither Claude in Chrome nor a browser of its own there: only the profiles. */
  readonly container: boolean
  readonly holds: BrowserHolds
  readonly settings: ProjectSettings
  readonly notes: Notes
  readonly memories: Memories
  readonly library: Library
  readonly skills: Skills
  readonly spending: Spending
  readonly waits: CreditWaits<Wait>
  readonly usage: Usage
  readonly outward: Outward
  readonly http: Http
  readonly machine: Installation
  readonly apps: GitHubApps
  readonly access: GitHubAccess
  readonly resources: RoomDesk["resources"]
  readonly login: ExecutionDesk["login"]
  readonly reachable: () => Promise<boolean>
  readonly say: (message: string) => void

  readonly agentLabel = `ponos@${hostname()}`
  readonly claimed = new Set<string>()
  readonly following = new Set<string>()
  readonly finding = new Set<string>()
  readonly conversing = new Map<string, AbortController>()
  readonly journals = new Map<string, OpenRun>()
  readonly line = new MergeLine()
  /** How many places are taken: a daemon that has just filled them has not started their sessions yet. */
  places = 0

  readonly signIn: SignIn
  readonly allowance: Allowance
  readonly room: Room

  readonly set: Reporting["set"]
  readonly comment: Reporting["comment"]
  readonly fail: Reporting["fail"]
  readonly announce: Reporting["announce"]
  readonly underReserve: Reporting["underReserve"]
  readonly discussionOf: Reporting["discussionOf"]
  readonly sessionValue: Reporting["sessionValue"]
  readonly outOfCredit: Reporting["outOfCredit"]
  readonly requeue: Reporting["requeue"]
  readonly networkRetry: Reporting["networkRetry"]
  readonly filed: Reporting["filed"]
  readonly whyStopped: Reporting["whyStopped"]
  readonly tell: Reporting["tell"]
  readonly guarded: Reporting["guarded"]

  readonly #file: RunnerOptions["file"]
  readonly #answers: () => Promise<boolean>
  #configured: Configured
  #resolver: Resolver | null = null

  constructor(given: RunnerOptions) {
    const { board, file, machine, state, vault } = given
    this.board = board
    this.state = state
    this.vault = vault
    this.#file = file
    this.machine = machine
    this.say = given.say ?? log.info
    this.container = inContainer(machine)
    this.holds = new BrowserHolds(board, state)
    this.settings = new ProjectSettings(board)
    this.notes = new Notes(this.settings)
    this.memories = new Memories(board)
    this.library = new Library(board, state)
    this.skills = new Skills(board)
    this.waits = new CreditWaits(board)
    this.spending = new Spending(board, state, (message, error) => log.warning(`${message}: ${String(error)}`))
    const http = new Http()
    this.http = http
    this.apps = new GitHubApps({ vault, http })
    this.access = new GitHubAccess({ apps: this.apps, vault, http })
    this.usage = given.usage ?? new SubscriptionUsage(http)
    this.login = given.login ?? checkLogin
    this.outward = given.outward ?? new Outside(this, http)
    this.resources = given.resources ?? RESOURCES
    this.reachable = given.reachable ?? (() => reachable())
    this.#answers = networkProbe(this.reachable)

    this.#configured = this.#read()
    this.dryRun = given.dryRun ?? this.config.runner.dry_run
    ensureProjectless(board, this.config.runner.language)

    this.signIn = new SignIn(this)
    this.allowance = new Allowance(this, this.signIn)
    this.room = new Room(this)
    const said = reporting(this, this.allowance)
    this.set = said.set
    this.comment = said.comment
    this.fail = said.fail
    this.announce = said.announce
    this.underReserve = said.underReserve
    this.discussionOf = said.discussionOf
    this.sessionValue = said.sessionValue
    this.outOfCredit = said.outOfCredit
    this.requeue = said.requeue
    this.networkRetry = said.networkRetry
    this.filed = said.filed
    this.whyStopped = said.whyStopped
    this.tell = said.tell
    this.guarded = said.guarded
  }

  // -- the configuration --------------------------------------------------------------

  #read(): Configured {
    const config = this.#file.load()
    const { mask } = this.vault.masking
    return {
      config,
      ledger: new Ledger(this.board, { mask, language: config.runner.language, console: consoleUrl(config) }),
      github: new GitHub({ accounts: config.github, mask, grants: this.access }),
      providers: providers(this.vault, this.machine.environment, this.#file.keptSecrets()),
    }
  }

  /** Take the file as it is now; throws `ConfigError`, and changes nothing, when it does not read. */
  reconfigure(): void {
    this.#configured = this.#read()
    this.#resolver = null
  }

  /** Write in the file, and take it as it then is. */
  configure(changes: readonly ConfigChange[]): void {
    this.#file.edit(changes)
    this.reconfigure()
  }

  get config(): Config {
    return this.#configured.config
  }
  get ledger(): Ledger {
    return this.#configured.ledger
  }
  get github(): GitHub {
    return this.#configured.github
  }
  get providers(): Providers {
    return this.#configured.providers
  }
  get masking() {
    return this.vault.masking
  }
  get voice(): Voice {
    return new Voice(this.config.runner.language)
  }

  // -- projects and tickets -----------------------------------------------------------

  /** The clones found under the workspace, looked for again once `lookAgain` was called. */
  get resolver(): Resolver {
    const { config, github, ledger } = this.#configured
    this.#resolver ??= new Resolver({ root: config.runner.workspace_root, github, settings: this.settings, board: ledger })
    return this.#resolver
  }
  lookAgain(): void {
    this.#resolver = null
  }

  projectOf = (ticket: TicketRecord) => projectOf(this.resolver, ticket)
  momentOf = (ticket: TicketRecord) => momentOf(this.board, ticket, this.#answers)
  goalOf = ({ goal }: TicketRecord): Goal => goalOf(this.ledger, goal)
  agentOf = ({ role }: TicketRecord): Agent => (role ? agentOf(this.ledger, role) : NOBODY)
  secondAttempt = (ticket: TicketRecord): string => secondAttempt(this.board, this.ledger, ticket)
  kindOf = ({ kind }: TicketRecord): Kind | "" => kindOf(kind)
  kindName = (kind: Kind): string => TYPES[kind]
  standing = (): string => this.ledger.workspace().context
  isPaused = (): boolean => currentPause(this.state) !== null

  bodyOf = ({ id }: TicketRecord, { done } = { done: false }): string => {
    let text: string
    try {
      text = this.ledger.text(id)
    } catch (error) {
      if (!isRefusal(error)) throw error
      return ""
    }
    const { mission, report, result } = splitPage(text)
    // The last report, for a ticket from before results had a part of their own.
    const delivered = done ? result || report : ""
    return delivered ? trim(`${mission}\n\n---\n\n${delivered}`) : mission
  }

  // -- the browsers --------------------------------------------------------------------

  readonly takeProfiles: BoardDesk["takeProfiles"] = (ticket, kind) => {
    const { browsers } = this.config
    if (this.dryRun || Object.keys(browsers.profiles).length === 0) return []
    const asking = {
      body: this.bodyOf(ticket),
      acting: actsInBrowser(kind || this.kindOf(ticket)),
      project: this.settings.browser(ticket.project ?? "") ?? "",
      container: this.container,
    }
    const needed = neededProfiles(browsers, asking)
    return needed.length > 0 ? this.holds.take(needed, { ticket: ticket.id }) : []
  }
  readonly releaseProfiles: ExecutionDesk["releaseProfiles"] = ({ id }) => void this.holds.releaseTicket(id)
  /** What a daemon killed, or a machine restarted, left held for a ticket nobody is on. */
  sweepProfiles = (alive: ReadonlySet<string>): void => {
    if (this.dryRun || Object.keys(this.config.browsers.profiles).length === 0) return
    const given = this.holds.sweep(alive)
    if (given.length > 0) this.say(`  ↺ browser profile(s) given back: ${given.join(", ")}`)
  }
  browserMissing = missingChromium
  browsing = (job: RunningJob, path: string): Browsing => browsing(this, job, path)

  // -- the sessions -------------------------------------------------------------------

  granted = (project: string): Record<string, string> => this.vault.granted(project)
  githubEnvironment = (owner: string) => this.access.sessionEnvironment(owner, this.state)
  spentToday = (): number => this.spending.today()

  /** Counted at each launch: the sessions written down, this process's and any other's, and this one. */
  workers = (): number => {
    const { max_concurrent, session_workers } = this.config.runner
    return share(session_workers, Math.max(followedSessions(this.board).length + 1, this.places), max_concurrent)
  }

  /** The sessions sent after a validation: publishing a text, resolving a conflict, mending a CI. */
  runSession = (job: Job, errand: Errand, detail = ""): Promise<Outcome> => {
    const given = runningJob(job)
    if (errand !== "publication") return runSession(this, given, errand === "resolve" ? RESOLVE : REPAIR, { phase: errand, detail })
    return runSession(this, given, template(this.config.runner.delivery_prompt_file, DELIVERY))
  }
  keptCommits = (job: Job, since: Date) => keptCommits(this, job, since)

  ciBeforeReview = (job: Job): Promise<CiSaid> => ciBeforeReview(this, runningJob(job))
  readBranch = (job: Job, reading: Reading) => reviewSessions(this).readBranch(job, reading)
  pickUp = (job: Job, handed: PickUp) => reviewSessions(this).pickUp(job, handed)
  relocate = (session: string, folder: string) => reviewSessions(this).relocate(session, folder)

  // -- the machine --------------------------------------------------------------------

  live = (): Iterable<string> => this.claimed
  tidy = () => tidy(this)
}
