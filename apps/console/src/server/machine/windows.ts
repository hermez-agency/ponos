/**
 * The browser profiles opened on the desktop by a person — `open_profile` of `machine.py`.
 *
 * Through the profile's hold (`BrowserHolds`), so that a session never meets a Chromium a
 * person left open on it, and a person never opens one under a session's feet. A window's
 * closing gives the profile back, « Give back » closes the window, and one nobody closed is
 * given back after `PERSON_HOURS`.
 */

import { type ChildProcess, spawn } from "node:child_process"
import { mkdirSync } from "node:fs"

import { type Address, type Browsers, type Environment, which } from "@ponos/core/agent"
import type { BrowserHolds } from "@ponos/db"

import { onScreen } from "./desktop.ts"

const PERSON_HOURS = 4
/** How long Chromium is given to close and write its cookies, in milliseconds. */
const CLOSING = 10_000

const CHROMIUMS = ["chromium", "chromium-browser", "google-chrome-stable", "google-chrome"]

/**
 * The proxy the sessions' browsers leave by (Playwright MCP reads the same variable): a window
 * a person opens must leave by the same address, or a site sees one account come from two places.
 */
export function proxied({ PLAYWRIGHT_MCP_PROXY_SERVER = "" }: Environment): string[] {
  const server = PLAYWRIGHT_MCP_PROXY_SERVER.trim()
  return server ? [`--proxy-server=${server}`, "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] : []
}

export interface WindowsDesk {
  readonly holds: BrowserHolds
  readonly environment: Environment
  /** Read each time: the file may change while the console runs. */
  profiles: () => Browsers["profiles"]
  desktop: () => Address | null
  say: (line: string) => void
}

/** The ticket a person takes a profile for, and the page that stopped it. */
interface Stopped {
  ticket?: string
  url?: string
}

const isOpen = (window: ChildProcess | undefined): window is ChildProcess =>
  window !== undefined && window.exitCode === null && window.signalCode === null

export class Windows {
  readonly #desk: WindowsDesk
  readonly #open = new Map<string, ChildProcess>()

  constructor(desk: WindowsDesk) {
    this.#desk = desk
  }

  /**
   * Take a profile for `who` and open it on the desktop: "" once it is, else why not. On the
   * folder Playwright MCP opens and with its password store, so that what is signed in here is
   * signed in for the sessions. At `url`, the page that stopped `ticket`, when one is given:
   * in a new tab of the window already open, if there is one.
   */
  async open(name: string, who: string, { ticket = "", url = "" }: Stopped = {}): Promise<string> {
    const { desktop, environment, holds, profiles } = this.#desk
    const profile = Object.hasOwn(profiles(), name) ? profiles()[name] : undefined
    const address = desktop()
    if (!profile) return "no such profile"
    if (!address) return "there is no desktop to open it on"
    const program = CHROMIUMS.map((one) => which(one, environment["PATH"])).find(Boolean)
    if (!program) return "Chromium is not installed"
    if (url && !/^https?:\/\//.test(url)) return "the page's address is not a web address"
    const already = isOpen(this.#open.get(name))
    if (already && !ticket) return ""
    if (holds.take([name], { ticket, who }).length > 0) {
      const hold = holds.all().get(name)
      return hold?.holder === "session" ? `a session holds it, for ${hold.ticket}` : `${hold?.who || "somebody"} holds it`
    }
    const args = [
      `--user-data-dir=${profile.folder}`,
      "--password-store=basic",
      "--no-sandbox",
      "--test-type",
      "--start-maximized",
      "--no-first-run",
      "--no-default-browser-check",
      ...proxied(environment),
      ...(url ? [url] : []),
    ]
    const start = (temporary: Record<string, string>) =>
      spawn(program, args, { env: { ...environment, ...onScreen(address), ...temporary }, stdio: "ignore", detached: true })
    if (already) {
      // Chromium hands the address to the window open on that folder, and exits.
      const failed = (error: Error) => this.#desk.say(`machine: Chromium did not take the address: ${error.message}`)
      if (url) start(holds.shortEnvironment(name)).once("error", failed)
      return ""
    }
    try {
      mkdirSync(profile.folder, { recursive: true })
      const window = start(holds.makeShortTmp(name))
      await new Promise<void>((started, failed) => {
        window.once("spawn", started)
        window.once("error", failed)
      })
      this.#open.set(name, window)
      window.once("exit", () => this.#closed(name, who, window))
      if (!isOpen(window)) this.#closed(name, who, window)
      return ""
    } catch (error) {
      holds.releaseProfile(name)
      return `Chromium did not start: ${error instanceof Error ? error.message : String(error)}`
    }
  }

  /** Its window closed by hand: the profile is given back, if it is still theirs. */
  #closed(name: string, who: string, window: ChildProcess): void {
    if (this.#open.get(name) !== window) return
    this.#open.delete(name)
    const hold = this.#desk.holds.all().get(name)
    if (hold?.holder === "person" && hold.who === who) this.#desk.holds.releaseProfile(name)
  }

  /**
   * Close the window this console opened on a profile, and give the profile back. Waited for,
   * so that a session started at once on it finds its folder free. A session's hold is not a
   * person's to give back.
   */
  async giveBack(name: string): Promise<void> {
    const window = this.#open.get(name)
    this.#open.delete(name)
    if (isOpen(window) && !(await ended(window))) this.#desk.say(`machine: the ${name} window is still closing`)
    if (this.#desk.holds.all().get(name)?.holder === "person") this.#desk.holds.releaseProfile(name)
  }

  /** Give back the profiles people have held too long; their names. */
  async expire(now = Date.now()): Promise<string[]> {
    const late = [...this.#desk.holds.all().values()].filter(
      ({ holder, since }) => holder === "person" && now - Date.parse(since) > PERSON_HOURS * 3_600_000,
    )
    for (const { profile } of late) await this.giveBack(profile)
    return late.map(({ profile }) => profile)
  }
}

/** SIGTERM, which Chromium takes as its window's ×: it writes its cookies on the way out. */
function ended(window: ChildProcess): Promise<boolean> {
  return new Promise((over) => {
    const late = setTimeout(() => over(false), CLOSING)
    window.once("exit", () => {
      clearTimeout(late)
      over(true)
    })
    try {
      process.kill(-(window.pid ?? 0), "SIGTERM")
    } catch {
      window.kill("SIGTERM")
    }
  })
}
