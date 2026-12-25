/**
 * The process that never ends: one lock, a few signals, and a restart in place — `daemon.py`.
 *
 * **One scheduler for a board, whatever it is written in.** The lock is the one the Python
 * takes, on the same file: whichever comes second says so and leaves, with nothing read and
 * nothing started.
 *
 * **It replaces itself without ending the sessions.** A restart is an `exec` in the same
 * process, once what a restart would lose is over; the sessions belong to their tethers, and
 * the process that follows takes them back (`adoption.ts`).
 *
 * `SIGUSR1` is listened to although the socket replaces it: unheard, it opens Node's
 * debugger, and a `ponos` of the Python still sends it to whoever holds the lock.
 */

import { existsSync, statSync } from "node:fs"
import type { Server } from "node:http"
import { join } from "node:path"

import { firstLine } from "@ponos/core"
import { type Config, ConfigError, configDir, installation } from "@ponos/core/agent"
import { Busy, ConfigFile, installedKeyring, openDatabase, scheduling, stateDir, Vault } from "@ponos/db"
import { installed } from "@ponos/db/versions"

import { consoleAsks, consoleStreams } from "./asks.ts"
import { listen } from "./control.ts"
import { endSession } from "./ending.ts"
import { launcher } from "./installed/files.ts"
import { log, openJournal } from "./log.ts"
import { Runner, type RunnerOptions } from "./runner.ts"
import { type Ending, Scheduler, Signals } from "./scheduler.ts"

/** In seconds, between two looks at the configuration file. */
const GLANCE = 5

export interface DaemonOptions extends Pick<RunnerOptions, "dryRun" | "outward" | "usage" | "login" | "resources" | "reachable"> {
  signals?: Signals
}

/** The runner, once a configuration reads: orders are heard before there is one. */
interface Serving {
  runner: Runner | null
}

/**
 * The daemon in the foreground, until it is told to end: what its service and the image run. A
 * restart is an `exec` of this same command, in the same process.
 */
export async function foreground(given: Pick<DaemonOptions, "dryRun"> = {}): Promise<never> {
  const signals = new Signals()
  hear(signals)
  const ending = await daemon({ signals, ...given })
  if (ending === "reload") {
    const command = again()
    log.info(`↻ restarting: ${command.join(" ")}`)
    // Always there on the systems this runs on: Windows alone has none.
    process.execve?.(command[0], command, process.env)
  }
  // The sessions in flight are followed by promises nobody will settle: they are left to be taken back.
  process.exit(0)
}

/** This same command, by the launcher where there is one: it runs the version now in use, not this one. */
function again(): [string, ...string[]] {
  const own = installed()
  const binary = own && launcher(own.app)
  if (binary && existsSync(binary)) return [binary, ...process.argv.slice(2)]
  return [process.execPath, ...process.execArgv, ...process.argv.slice(1)]
}

/** Serve the board until asked to end; "busy" when another scheduler already does. */
export async function daemon({ signals = new Signals(), ...given }: DaemonOptions = {}): Promise<Ending | "busy"> {
  const state = stateDir()
  let held: ReturnType<typeof scheduling>
  try {
    held = scheduling(state)
  } catch (error) {
    if (!(error instanceof Busy)) throw error
    log.info(`${error.message} — this one leaves it there`)
    return "busy"
  }
  let server: Server | null = null
  const serving: Serving = { runner: null }
  try {
    server = await heeding(state, signals, serving)
    return await served(state, signals, serving, given)
  } finally {
    server?.close()
    held.release()
  }
}

/**
 * The socket its orders come by. A state directory too deep for one — some hundred characters —
 * costs the promptness of an order, not the board: it is looked at every two seconds anyway.
 */
async function heeding(state: string, signals: Signals, serving: Serving): Promise<Server | null> {
  const socket = join(state, "daemon.sock")
  try {
    return await listen(socket, {
      wake: () => signals.nudge(),
      reload: () => signals.end("reload"),
      stop: endSession,
      asks: consoleAsks(() => serving.runner, () => signals.nudge()),
      streams: consoleStreams(() => serving.runner),
    })
  } catch (error) {
    log.warning(`no order can be heard on ${socket}: ${firstLine(error)}`)
    return null
  }
}

async function served(state: string, signals: Signals, serving: Serving, given: Omit<DaemonOptions, "signals">): Promise<Ending> {
  const machine = installation()
  const { environment } = machine
  const vault = new Vault({ state, config: configDir(machine), environment, keyring: installedKeyring(environment) })
  openJournal({ state: () => state, mask: (text) => vault.masking.mask(text) })
  const file = new ConfigFile(vault, machine)
  const early = await configured(file, signals)
  if (early) return early
  const board = openDatabase(join(state, "ponos.db"))
  const runner = new Runner({ board, state, vault, file, machine, ...given })
  serving.runner = runner
  log.info(`ponos daemon — pid ${process.pid}, ${runner.config.runner.max_concurrent} place(s)`)
  const watching = followFile(file, runner, signals)
  try {
    return await new Scheduler(runner, signals).serve()
  } finally {
    serving.runner = null
    clearInterval(watching)
    await runner.outward.settled()
    // A session still followed writes in it until this process is gone.
    if (runner.following.size === 0) board.close()
  }
}

/** Wait for a configuration that reads: a daemon is often started before there is one. */
async function configured(file: ConfigFile, signals: Signals): Promise<Ending | ""> {
  for (let said = false; !signals.ending; said = true) {
    if (read(file)) return ""
    if (!said) log.info("no board configured yet — the daemon starts once there is one")
    const seen = stamp(file.path)
    while (!signals.ending && stamp(file.path) === seen) await signals.sleep(GLANCE)
  }
  return signals.ending
}

function read(file: ConfigFile): Config | null {
  try {
    return file.load()
  } catch (error) {
    if (error instanceof ConfigError) return null
    throw error
  }
}

const stamp = (path: string): number => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0

/** A file saved in the console is followed; one that does not read changes nothing. */
function followFile({ path }: ConfigFile, runner: Runner, signals: Signals): NodeJS.Timeout {
  let seen = stamp(path)
  return setInterval(() => {
    const now = stamp(path)
    if (now === seen) return
    seen = now
    try {
      runner.reconfigure()
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error
      log.warning(`the configuration was not read again: ${firstLine(error)}`)
      return
    }
    signals.nudge()
  }, GLANCE * 1000)
}

/** Hear what the system and the Python send this process. A second stop does not wait. */
export function hear(signals: Signals): void {
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      if (signals.ending === "stop") process.exit(0)
      signals.end("stop")
    })
  }
  process.on("SIGHUP", () => signals.end("reload"))
  process.on("SIGUSR1", () => signals.nudge())
}
