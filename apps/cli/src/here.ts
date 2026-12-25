/**
 * What a command finds on this machine: the configuration, the board, the vault, each opened
 * the first time it is asked for — `ponos --help` opens nothing.
 *
 * What acts on a ticket goes the console's own road (`PonosConsole`, alone): the same checks,
 * the same journal, without its login, which a session of an « On » prompt does not have.
 */

import { join } from "node:path"

import { PonosConsole } from "@ponos/console/alone/console.js"
import { socketDaemon } from "@ponos/console/alone/daemon.js"
import { type Config, configDir, ConfigError, installation, type Installation } from "@ponos/core/agent"
import { endSession } from "@ponos/daemon/ending.js"
import { Http } from "@ponos/daemon/http.js"
import { Runner } from "@ponos/daemon/runner.js"
import { ConfigFile, type Database, installedKeyring, openDatabase, stateDir, Vault } from "@ponos/db"

import { Exit, RED, RESET } from "./terminal.ts"

/** Open the first time it is asked for, and the same one after. */
function once<T>(open: () => T): () => T {
  let held: { value: T } | undefined
  return () => (held ??= { value: open() }).value
}

export class Here {
  readonly machine: Installation = installation()
  readonly http = new Http()
  readonly #toClose: { close: () => void }[] = []

  get state(): string {
    return stateDir()
  }

  readonly vault = once(
    () =>
      new Vault({
        state: this.state,
        config: configDir(this.machine),
        environment: this.machine.environment,
        keyring: installedKeyring(this.machine.environment),
      }),
  )
  readonly file = once(() => new ConfigFile(this.vault(), this.machine))
  readonly board = once((): Database => this.#closing(openDatabase(join(this.state, "ponos.db"))))

  /** Throws `ConfigError` where a command has more to say of it than `config` does. */
  readonly read = once((): Config => this.file().load())

  get config(): Config {
    try {
      return this.read()
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error
      throw new Exit(2, `${RED}error:${RESET} ${error.message}`)
    }
  }

  readonly console = once(() => {
    // Read first: a configuration that does not parse is said in this command's words.
    void this.config
    // A session is ended from here as the daemon would: both read the same state directory.
    const daemon = { ...socketDaemon(this.state), stop: endSession }
    return this.#closing(new PonosConsole({ machine: this.machine, alone: true, daemon }))
  })

  runner({ dryRun, quiet = true }: { dryRun?: boolean; quiet?: boolean } = {}): Runner {
    void this.config
    return new Runner({
      board: this.board(),
      state: this.state,
      vault: this.vault(),
      file: this.file(),
      machine: this.machine,
      ...(dryRun && { dryRun }),
      ...(quiet && { say: () => {} }),
    })
  }

  #closing<T extends { close: () => void }>(opened: T): T {
    this.#toClose.push(opened)
    return opened
  }

  close(): void {
    for (const opened of this.#toClose.splice(0)) opened.close()
  }
}
