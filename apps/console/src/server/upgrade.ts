/**
 * Updating the installation from the console — `web/upgrade.py`.
 *
 * The daemon updates itself already; what is added here is *now*, on a click, with somebody
 * watching. The daemon puts the version in place, under the lock its own updates take, then
 * restarts on it once nothing in flight would be lost: its sessions go on, and are taken
 * back. A click while a command runs here, or while another version is being installed, is
 * queued: it says what it waits for, and can be called off until it starts.
 *
 * Nothing the page sends chooses what runs: no version, no path, no command. The channel is
 * the file's, and the remote is asked again under the lock.
 *
 * This console restarts last, by its unit when it is the one it runs under, else by replacing
 * itself. What was going on is written down first, for the process that comes back to say.
 */

import { accessSync, appendFileSync, constants, existsSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { join, sep } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { firstLine, localStamp } from "@ponos/core"
import { inContainer, release, systemd, which } from "@ponos/core/agent"
import { Busy, installing, privateDir, writeAtomic } from "@ponos/db"
import { CONTAINER, describe, installed, isStale, type Look, waiting } from "@ponos/db/versions"

import { Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

type Phase = "idle" | "waiting" | "downloading" | "installing" | "restarting" | "done" | "failed"
const UNDER_WAY: readonly Phase[] = ["waiting", "downloading", "installing", "restarting"]

/** What somebody types when the console cannot do it. */
const COMMAND = "ponos update"
const PULL = "docker compose pull && docker compose up -d"
const UNIT = "ponos-web.service"

/** How often a queued update asks again, in seconds; and the console the remote, in ms. */
const POLL = 5
const LOOKING = 15 * 60_000
/** For the stream to carry "restarting" to the page before its process goes, in ms. */
const SAID = 1000

/** The lines a page is given. */
const SHOWN = 40

export interface UpgradeOptions {
  restart?: () => Promise<void> | void
  /** In seconds. */
  poll?: number
}

/** The repository's page on GitHub, "" for one that is elsewhere. */
export function repositoryPage(address: string): string {
  const [, name = ""] =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(address) ?? []
  return name && `https://github.com/${name}`
}

/** Where what changed is written: the release, the commits in between, or the changelog. */
function notesOf(found: Look, page: string): string {
  if (!page) return ""
  if (!isStale(found)) return `${page}/blob/main/CHANGELOG.md`
  if (found.tag) return `${page}/releases/tag/${found.tag}`
  return `${page}/compare/${found.current.slice(0, 12)}...${found.latest.slice(0, 12)}`
}

/** Put this console on the version now in use: by its unit, when that is what it runs under, or in place of itself. */
async function restarted(): Promise<void> {
  if (which("systemctl")) {
    // Only when it is this process: one started by hand must not restart the other.
    const main = await systemd.systemctl("show", "--property", "MainPID", "--value", UNIT)
    if (main?.trim() === String(process.pid)) {
      await systemd.systemctl("--no-block", "restart", UNIT)
      return
    }
  }
  const [from = "", landed = ""] = [release()?.root, installed()?.app].map((path) => path && realpathSync(path))
  const moved = (path: string) => (from && landed && path.startsWith(from + sep) ? landed + path.slice(from.length) : path)
  const own = landed && join(landed, ".node", "bin", "node")
  const node = own && existsSync(own) ? own : process.execPath
  process.execve?.(node, [node, ...process.execArgv, ...process.argv.slice(1).map(moved)], process.env)
}

export class Upgrade {
  readonly #console: PonosConsole
  readonly #restart: () => Promise<void> | void
  readonly #poll: number
  readonly #folder: string

  #phase: Phase = "idle"
  #detail = ""
  #error = ""
  #target = ""
  #lines: string[] = []
  /** What a queued update waits on, ended when it is called off. */
  #queued = new AbortController()
  #looking: NodeJS.Timeout | undefined
  /** What the pages were last told is on offer. */
  #told = ""

  constructor(console: PonosConsole, { restart = restarted, poll = POLL }: UpgradeOptions = {}) {
    this.#console = console
    this.#restart = restart
    this.#poll = poll
    this.#folder = join(console.state, "web")
  }

  // -- what the header reads -------------------------------------------------------

  /** `local`: the page asking is on this machine, where alone an update is started. */
  offer(local = true) {
    const container = inContainer(this.#console.machine)
    const manual = this.#unable(local)
    return { ...this.known(), automatic: !manual, manual, command: container ? PULL : COMMAND, ...this.progress() }
  }

  /** Why the page can only show the command, "" when it can do it. */
  #unable(local: boolean): string {
    if (inContainer(this.#console.machine)) return CONTAINER
    if (!local) return "an update is started from the machine the runner is on"
    const own = installed()
    if (!own) return "this Ponos was not installed by install.sh: there is nothing here to update"
    try {
      accessSync(own.versions, constants.W_OK)
      return ""
    } catch {
      return `${own.versions} is not writable by the console`
    }
  }

  /** What the last look found, the same for every page. */
  known() {
    const own = installed()
    const found = waiting(this.#console.state, own)
    const stale = isStale(found)
    return {
      available: stale,
      current: found.current.slice(0, 8),
      latest: found.latest.slice(0, 8),
      tag: found.tag,
      behind: stale ? found.behind : 0,
      commits: stale ? found.commits : [],
      notes: notesOf(found, repositoryPage((own?.current ?? release())?.repository ?? "")),
    }
  }

  progress() {
    const [detail, error, target] = [this.#detail, this.#error, this.#target]
    return { phase: this.#phase, detail, error, target, log: this.#lines.slice(-SHOWN), log_path: this.#log }
  }

  get #log(): string {
    return join(this.#folder, "update.log")
  }

  get #marker(): string {
    return join(this.#folder, "upgrade.json")
  }

  // -- asking on its own -----------------------------------------------------------

  /** Say whether this process came back from an update, and look for a newer version now and every quarter of an hour. */
  watch(): void {
    this.#arrived()
    // Before any look, and whether or not there will be one: a page open since before this
    // process still holds what the last one offered, which the daemon may have installed.
    this.#offered()
    const look = () => {
      this.look().catch((error: Error) => this.#console.journal("the check for a new version failed", error))
    }
    look()
    this.#looking = setInterval(look, LOOKING)
    this.#looking.unref()
  }

  stop(): void {
    clearInterval(this.#looking)
    this.#queued.abort()
  }

  /**
   * What is on offer, to every page, when it is not what they were last told — rather than what
   * a look has just changed: the daemon looks too, and writes in the same file.
   */
  #offered(): void {
    const known = this.known()
    const said = JSON.stringify(known)
    if (said === this.#told) return
    this.#told = said
    this.#console.hub.publish("upgrade", { ...known, ...this.progress() })
  }

  /**
   * One look, said to every page when it changes what the header offers. Not while an update
   * is under way, which asks by itself; nor with `runner.auto_update` off: whoever turned it
   * off asked for no fetch behind their back.
   */
  async look(): Promise<void> {
    const { config, daemon, machine } = this.#console
    if (!config.runner.auto_update || UNDER_WAY.includes(this.#phase) || inContainer(machine) || !installed()) return
    try {
      await daemon.look(config.runner.update_channel, false)
    } catch (error) {
      // No daemon: the next look finds one.
      if (error instanceof Refusal) return
      throw error
    }
    this.#offered()
  }

  // -- what a click does -----------------------------------------------------------

  start() {
    if (inContainer(this.#console.machine)) throw new Refusal(409, CONTAINER)
    if (UNDER_WAY.includes(this.#phase)) throw new Refusal(409, "an update is already under way")
    if (!isStale(waiting(this.#console.state))) throw new Refusal(409, "this is already the newest version known")
    const unable = this.#unable(true)
    if (unable) throw new Refusal(409, unable)
    this.#queued = new AbortController()
    this.#error = ""
    this.#target = ""
    this.#lines = []
    this.#set("waiting")
    this.#run().catch((error: unknown) => {
      this.#fail(error instanceof Refusal ? error.message : `the update stopped: ${firstLine(error)}`)
    })
    return this.progress()
  }

  /** Call off an update that still waits; past that, it goes on. */
  cancel() {
    if (this.#phase !== "waiting") throw new Refusal(409, "the update is no longer waiting — it cannot be called off now")
    this.#queued.abort()
    return this.progress()
  }

  // -- the work --------------------------------------------------------------------

  async #run(): Promise<void> {
    const { signal } = this.#queued
    for (let said = ""; ; ) {
      if (signal.aborted) {
        this.#say("called off before it started")
        this.#set("idle")
        return
      }
      const other = this.#busy()
      if (!other) {
        const put = await this.#installed()
        if (put === "nothing") return
        if (put === "installed") break
      }
      const why = other || "the daemon is installing an update"
      if (why !== said) {
        this.#say(`waiting: ${why}`)
        this.#set("waiting", why)
        said = why
      }
      await sleep(this.#poll * 1000, undefined, { signal }).catch(() => {})
    }
    await this.#reloaded()
    this.#set("restarting")
    this.#say("restarting the console")
    privateDir(this.#folder)
    writeAtomic(this.#marker, JSON.stringify({ target: this.#target, at: Date.now() / 1000 }))
    await sleep(SAID)
    await this.#restart()
  }

  /** What a restart would cut, or who holds the installation; "" when nothing does. */
  #busy(): string {
    if (this.#console.commands.busy) return "a command is running"
    if (this.#console.chats.running > 0) return "a conversation turn is being answered"
    try {
      installing(this.#console.state).release()
      return ""
    } catch (error) {
      if (error instanceof Busy) return "the daemon is installing an update"
      throw error
    }
  }

  /** Have the newest version put in use; `busy` when somebody took the installation in between. */
  async #installed(): Promise<"installed" | "nothing" | "busy"> {
    const { config, daemon } = this.#console
    const channel = config.runner.update_channel
    this.#set("downloading")
    this.#say(`asking the remote for the newest version (${channel})`)
    const found = await daemon.look(channel, true)
    if (found.reason) {
      this.#fail(found.reason)
      return "nothing"
    }
    if (!isStale(found)) {
      this.#say("already the newest version — nothing to install")
      this.#set("idle")
      return "nothing"
    }
    this.#target = found.tag || found.latest.slice(0, 8)
    this.#say(describe(found))
    this.#set("installing", this.#target)
    try {
      const { error, left } = await daemon.install(channel)
      if (error) {
        this.#fail(error)
        return "nothing"
      }
      for (const line of left) this.#say(line)
    } catch (error) {
      if (error instanceof Refusal && error.status === 409) return "busy"
      throw error
    }
    this.#say(`installed ${this.#target}`)
    return "installed"
  }

  async #reloaded(): Promise<void> {
    try {
      await this.#console.daemon.reload()
      this.#say("the daemon restarts on it, its sessions taken back")
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
    }
  }

  // -- saying it -------------------------------------------------------------------

  #set(phase: Phase, detail = ""): void {
    this.#phase = phase
    this.#detail = detail
    this.#console.hub.publish("upgrade", this.progress())
  }

  #fail(error: string): void {
    this.#error = error
    this.#say(`failed: ${error}`)
    this.#set("failed")
  }

  #say(line: string): void {
    const now = localStamp(new Date())
    const stamped = `${now.slice(11, 19)}  ${line}`
    this.#lines.push(stamped)
    try {
      privateDir(this.#folder)
      appendFileSync(this.#log, `${now.slice(0, 10)} ${stamped}\n`, { mode: 0o600 })
    } catch (error) {
      this.#console.journal(`${this.#log} could not be written: ${firstLine(error)}`)
    }
  }

  /** Back from an update this console restarted for: say it landed. */
  #arrived(): void {
    let target = ""
    try {
      const said = JSON.parse(readFileSync(this.#marker, "utf8")) as { target?: unknown }
      target = typeof said.target === "string" ? said.target : ""
      rmSync(this.#marker)
    } catch {
      return
    }
    this.#target = target
    this.#say(`restarted on ${target}`)
    this.#set("done", target)
  }
}
