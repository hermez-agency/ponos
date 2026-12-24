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
import { type Config, configDir, installation, type Installation } from "@ponos/core/agent"
import {
  Accounts,
  ConfigFile,
  type Database,
  ensureProjectless,
  installedKeyring,
  Library,
  OAuth,
  openDatabase,
  Pages,
  projectKey,
  StoreError,
  stateDir,
  Vault,
} from "@ponos/db"

import { Attempts, Quota } from "./attempts.ts"
import { Sessions } from "./sessions.ts"
import { claimable, consoleToken, COOKIE, installationCode, LOOPBACK, type SignIn, signInOf } from "./way-in.ts"

/** Registering is open, and each registration is a row: so many an hour for one address. */
const REGISTRATIONS_PER_HOUR = 20

export interface ConsoleOptions {
  machine?: Installation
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

  readonly token: string
  entry: SignIn | null
  /** What a first connection from outside this machine has to say; "" when none was drawn. */
  code: string

  /** Where it listens, known once it does. */
  bound = { host: "127.0.0.1", port: 0 }

  #config: { stamp: string; read: Config } | undefined

  constructor({ machine = installation() }: ConsoleOptions = {}) {
    const { environment } = machine
    this.machine = machine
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
    ensureProjectless(this.board, this.config.runner.language)
    this.token = consoleToken(this.config, this.state)
    this.entry = signInOf(this.config, this.token)
    this.code = this.claimable ? installationCode() : ""
  }

  /** The configuration as the file says it now, read again when it or the vault changed. */
  get config(): Config {
    const file = statSync(this.configFile.path, { bigint: true, throwIfNoEntry: false })
    const stamp = [file?.mtimeNs, file?.size, this.vault.stamp()].join(" ")
    if (this.#config?.stamp !== stamp) this.#config = { stamp, read: this.configFile.load() }
    return this.#config.read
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
    this.board.close()
  }
}
