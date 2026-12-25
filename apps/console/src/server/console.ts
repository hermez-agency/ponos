/**
 * One console: what its doors are checked against, and what its routes read — the `Console`
 * of `web/app.py`.
 *
 * **The way in is read once, the rest of the file as it changes.** The token and the sign-in
 * decide who is let in, and stay those of the start; a first connection is the one thing
 * that gives a running console a new sign-in.
 */

import { statSync } from "node:fs"
import { join } from "node:path"

import { masked, matchProject } from "@ponos/core"
import { type Config, configDir, desktopAddress, Http, installation, type Installation, type Running, running } from "@ponos/core/agent"
import {
  Accounts,
  BrowserHolds,
  ConfigFile,
  type Database,
  ensureProjectless,
  followedSessions,
  installedKeyring,
  Library,
  logsDir,
  OAuth,
  openDatabase,
  Pages,
  projectKey,
  scheduler,
  StoreError,
  stateDir,
  Vault,
} from "@ponos/db"

import manifest from "../../package.json" with { type: "json" }
import { Attempts, Quota } from "./attempts.ts"
import { Board } from "./board.ts"
import { Chats } from "./chat/chats.ts"
import { Commands } from "./commands.ts"
import { type Daemon, socketDaemon } from "./daemon.ts"
import { Goals } from "./goals.ts"
import { Health } from "./health.ts"
import { Hub } from "./hub.ts"
import { Ideas } from "./ideas.ts"
import { Factor } from "./machine/factor.ts"
import { Passes } from "./machine/passes.ts"
import { Panels } from "./machine/unblocking.ts"
import { Windows } from "./machine/windows.ts"
import { Outbox } from "./outbox.ts"
import { Schedules } from "./schedules.ts"
import { Sessions } from "./sessions.ts"
import type { Played } from "./setup.ts"
import { activeSessions, Tail } from "./tail.ts"
import { Tickets } from "./tickets.ts"
import { Upgrade, type UpgradeOptions } from "./upgrade.ts"
import { type BoardSource, Watch } from "./watch.ts"
import { claimable, consoleToken, COOKIE, installationCode, LOOPBACK, type SignIn, signInOf } from "./way-in.ts"

/** Registering is open, and each registration is a row: so many an hour for one address. */
const REGISTRATIONS_PER_HOUR = 20
/** A person makes a few writes to the vault a minute, a script that tries names makes many. */
const VAULT_WRITES_PER_MINUTE = 30

export interface ConsoleOptions {
  machine?: Installation
  /** What answers for the daemon: the one of this state directory, unless a test says otherwise. */
  daemon?: Daemon
  http?: Http
  /** The board the live stream reads: the one of this console, unless a test says otherwise. */
  source?: BoardSource
  /** For a command of `ponos`, beside the console that may be running: its moves are its own. */
  alone?: boolean
  /** How an update puts this console on the version that landed, unless a test says otherwise. */
  upgrading?: UpgradeOptions
}

export class PonosConsole {
  readonly state: string
  readonly machine: Installation
  readonly vault: Vault
  readonly configFile: ConfigFile
  readonly board: Database
  readonly pages: Pages
  readonly library: Library
  readonly accounts: Accounts
  readonly oauth: OAuth
  readonly sessions: Sessions

  readonly attempts = new Attempts()
  readonly registrations = new Quota(REGISTRATIONS_PER_HOUR, 3600)

  readonly vaultWrites = new Quota(VAULT_WRITES_PER_MINUTE, 60)
  readonly hookAttempts = new Attempts()

  /** The machine's doors: the codes already spent, the passes not yet, the profiles opened by hand. */
  readonly factor = new Factor()
  readonly passes = new Passes()
  readonly holds: BrowserHolds
  readonly windows: Windows
  readonly panels: Panels

  readonly daemon: Daemon
  /** The one service a route asks itself: Telegram, at the first connection. */
  readonly http: Http
  readonly hub = new Hub()
  readonly watch: Watch
  readonly outbox: Outbox
  readonly drawing: Board
  readonly tickets: Tickets
  readonly ideas: Ideas
  readonly schedules: Schedules
  readonly goals: Goals
  readonly health: Health
  readonly commands: Commands
  readonly chats: Chats
  readonly upgrade: Upgrade

  /** What became of the demonstration tickets started here, by ticket. */
  readonly demos = new Map<string, Played>()

  readonly token: string
  entry: SignIn | null
  /** What a first connection from outside this machine has to say; "" when none was drawn. */
  code: string

  /** Where it listens, known once it does. */
  bound = { host: "127.0.0.1", port: 0 }

  /** The version that runs, asked of git once in a checkout. */
  #version: Running | undefined

  #config: { stamp: string; read: Config } | undefined

  constructor({ machine = installation(), daemon, http = new Http(), source, alone = false, upgrading = {} }: ConsoleOptions = {}) {
    const { environment } = machine
    this.machine = machine
    this.http = http
    this.state = stateDir({ ...environment })
    this.vault = new Vault({
      state: this.state,
      config: configDir(machine),
      environment,
      keyring: installedKeyring(environment),
    })
    this.configFile = new ConfigFile(this.vault, machine)
    this.board = openDatabase(join(this.state, "ponos.db"))
    this.pages = new Pages(this.board, (text) => this.vault.masking.mask(text))
    this.library = new Library(this.board, this.state)
    this.accounts = new Accounts(this.board)
    this.oauth = new OAuth(this.board)
    this.sessions = new Sessions(this.state)
    this.holds = new BrowserHolds(this.board, this.state)
    this.windows = new Windows({
      holds: this.holds,
      environment,
      profiles: () => this.config.browsers.profiles,
      desktop: () => desktopAddress(this.config.machine.desktop),
      say: (line) => this.journal(line),
    })
    this.panels = new Panels({
      held: () => this.holds.all(),
      giveBack: (name) => this.windows.giveBack(name),
      minutes: () => this.config.machine.unblock_minutes,
      say: (line) => this.journal(line),
    })
    ensureProjectless(this.board, this.config.runner.language)
    this.token = consoleToken(this.config, this.state)
    this.entry = signInOf(this.config, this.token)
    this.code = this.claimable ? installationCode() : ""
    this.daemon = daemon ?? socketDaemon(this.state)
    const { board, hub, state } = this
    this.drawing = new Board(this)
    this.watch = new Watch({
      hub,
      board,
      state,
      tail: new Tail(hub, logsDir(state), () => this.#inFlight()),
      source: source ?? this.drawing,
      interval: this.config.web.poll_seconds,
      journal: (line, error) => this.journal(line, error),
    })
    this.tickets = new Tickets(this)
    this.ideas = new Ideas(this)
    this.schedules = new Schedules(this)
    this.goals = new Goals(this)
    this.health = new Health(this)
    this.commands = new Commands(hub, machine)
    this.chats = new Chats(this)
    this.upgrade = new Upgrade(this, upgrading)
    this.outbox = new Outbox({
      ...(!alone && { path: join(state, "web", "outbox.json") }),
      board,
      ledger: () => this.tickets.ledger,
      changed: () => this.watch.nudge(),
      wrote: (page, status) => this.drawing.wrote(page, status),
    })
  }

  /** The configuration as the file says it now, read again when it or the vault changed. */
  get config(): Config {
    const file = statSync(this.configFile.path, { bigint: true, throwIfNoEntry: false })
    const stamp = [file?.mtimeNs, file?.size, this.vault.stamp()].join(" ")
    if (this.#config?.stamp !== stamp) this.#config = { stamp, read: this.configFile.load() }
    return this.#config.read
  }

  get version(): Running {
    return (this.#version ??= running(manifest.version))
  }

  /** Something can be writing a session's log: a session written down, or a scheduler. */
  #inFlight(): boolean {
    return followedSessions(this.board).length > 0 || scheduler(this.state) !== null
  }

  /** The sessions running now, read from their logs. */
  sessionsNow() {
    return activeSessions(logsDir(this.state), () => this.#inFlight())
  }

  get claimable(): boolean {
    return claimable(this.config, this.entry)
  }

  get cookie(): string {
    return `${COOKIE}_${this.bound.port}`
  }

  /** The address of this console from this machine. */
  get loopback(): string {
    const { host, port } = this.bound
    const everywhere = ["0.0.0.0", "::", "", "::1"].includes(host) || host.startsWith("127.")
    const shown = everywhere || LOOPBACK.includes(host) ? "127.0.0.1" : host
    return `http://${shown.includes(":") ? `[${shown}]` : shown}:${port}`
  }

  /**
   * The projects of the board, by name and id. A table that cannot be read costs the
   * console its project names, and nothing else.
   */
  projects(): { id: string; name: string }[] {
    try {
      const pages = this.pages.query("projects")
      return pages.map(({ id, title }) => ({ id: projectKey(id), name: title || "(untitled project)" }))
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      return []
    }
  }

  /** The name of the project an id or a name designates, "" when none. */
  projectName(given: string): string {
    const known = this.projects()
    const found = matchProject(given, known.map(({ id, name }) => ({ id, title: name })))
    return known.find(({ id }) => id === found)?.name ?? ""
  }

  /** The site a GitHub App's manifest is posted to: `PONOS_GITHUB_WEB`, when a test says otherwise. */
  get github(): string {
    return (this.machine.environment["PONOS_GITHUB_WEB"] ?? "").trim().replace(/\/+$/, "") || "https://github.com"
  }

  /** One line of the journal, on the terminal the console runs in, and no secret of the vault in it. */
  journal(line: string, error?: Error): void {
    const said = error ? `${line}\n${error.stack ?? error.message}` : line
    process.stderr.write(`console: ${masked(this.vault.masking.mask(said))}\n`)
  }

  close(): void {
    this.watch.stop()
    this.upgrade.stop()
    this.outbox.stop()
    this.panels.stop()
    this.hub.close()
    this.board.close()
  }
}
