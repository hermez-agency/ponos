/**
 * What is wrong with the installation, for the top of the dashboard, and the fixes a check
 * offers — the health half of `web/upkeep.py`.
 *
 * The daemon makes the checks: it holds GitHub's accounts, the places and the sessions they
 * read. Here the answer is kept, since it takes ten seconds on a busy day and the band asks
 * each time a page is drawn. With no daemon there is one thing to say, and the console says it.
 */

import { type Config, daemonCheck, type HealthCheck, problemsIn, systemd } from "@ponos/core/agent"

import { Refusal } from "./answers.ts"
import type { PonosConsole } from "./console.ts"

/** In ms. What the checks find changes when somebody mends it, and that asks afresh. */
const KEPT = 300_000

export interface HealthReport {
  checks: HealthCheck[]
  problems: number
  checked_at: string
}

export interface FixAsked {
  action: string
  target: string
  by: string
}

export class Health {
  readonly #console: PonosConsole
  readonly #service: typeof systemd.read
  #held: { at: number; config: Config; report: HealthReport } | null = null
  #rechecking = false

  constructor(console: PonosConsole, service = systemd.read) {
    this.#console = console
    this.#service = service
  }

  /**
   * An answer past its time is still the one given: whoever opened the dashboard then waited
   * the whole check for a band that most days says nothing. It is checked again behind the
   * answer, and what that finds reaches the page on the stream. Only « Recheck », a fix or a
   * setting saved since wait for it.
   */
  async report(fresh = false): Promise<HealthReport> {
    const held = this.#held
    if (fresh || !held || held.config !== this.#console.config) return this.#check()
    if (Date.now() - held.at > KEPT) void this.#recheck()
    return held.report
  }

  async #check(): Promise<HealthReport> {
    const { config, daemon } = this.#console
    try {
      const report = await daemon.health()
      this.#held = { at: Date.now(), config, report }
      return report
    } catch (error) {
      if (!(error instanceof Refusal && error.status === 503)) throw error
      const check = daemonCheck(await this.#service(true))
      // systemd holds it for running, and it does not answer: starting, most often.
      if (check.state === "ok") throw error
      return { checks: [check], problems: problemsIn([check]), checked_at: new Date().toISOString() }
    }
  }

  async #recheck(): Promise<void> {
    if (this.#rechecking) return
    this.#rechecking = true
    try {
      this.#console.hub.publish("health", { ...(await this.#check()) })
    } catch (error) {
      // The answer held stays, and the next page tries again.
      this.#console.journal("health: the background check failed", error instanceof Error ? error : undefined)
    } finally {
      this.#rechecking = false
    }
  }

  /** One fix a check offered, once the page says it was confirmed. */
  async fix(asked: FixAsked): Promise<HealthReport & { done: string }> {
    const done = await this.#console.daemon.fixHealth(asked)
    this.#console.watch.nudge()
    return { done, ...(await this.report(true)) }
  }
}
