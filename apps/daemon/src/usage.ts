/**
 * What is left of the subscription, as `/usage` shows it — the readings of `credits.py`.
 *
 * The endpoint `/usage` asks, with the sign-in the CLI keeps — read, never refreshed, which is
 * the CLI's to do. Claude Code's own cache is the fallback, and only while it is fresh: it is
 * written by an interactive session alone, and stayed at its values of 19 November for a week
 * while the limit it was meant to enforce read every window as already rolled over. Past
 * `STALE_AFTER` the figure is therefore *unknown*, never 0 %.
 */

import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { trim } from "@ponos/core"
import { expanded } from "@ponos/core/agent"

import { type Http, Unanswered } from "./http.ts"
import type { Usage } from "./reports/desk.ts"
import { nowSeconds } from "./reports/time.ts"

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
/** What lets a subscription's OAuth token in. */
const USAGE_BETA = "oauth-2025-04-20"

const STALE_AFTER = 15 * 60
/** How often the endpoint is asked, and how soon after a failure. */
const FETCH_EVERY = 3 * 60
const RETRY_AFTER = 60

/** The session and the week. The others are scoped to a model or a surface our sessions do not spend. */
const WINDOWS = ["five_hour", "seven_day"] as const

interface Window {
  name: (typeof WINDOWS)[number]
  percent: number
  /** 0 when it is not said. */
  resetsAt: number
}

export interface Reading {
  windows: Window[]
  readAt: number
}

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null

/**
 * One window; null when it says nothing usable, which is what lets a payload whose shape
 * changed read as “nobody knows”. A window whose moment has passed is empty now.
 */
function windowOf(name: Window["name"], raw: unknown): Window | null {
  if (!isFields(raw)) return null
  const { utilization: percent, resets_at: stated } = raw
  if (typeof percent !== "number") return null
  if (typeof stated !== "string" || !trim(stated)) return { name, percent, resetsAt: 0 }
  const moment = Date.parse(stated) / 1000
  if (Number.isNaN(moment)) return null
  return moment <= nowSeconds() ? { name, percent: 0, resetsAt: 0 } : { name, percent, resetsAt: moment }
}

function readingOf(raw: unknown, readAt: number): Reading | null {
  if (!isFields(raw)) return null
  const windows = WINDOWS.map((name) => windowOf(name, raw[name])).filter((window) => window !== null)
  return windows.length > 0 ? { windows, readAt } : null
}

/** The most constraining window: 20 % of the week and 97 % of the session is nothing to start. */
export function worst({ windows }: Reading): Window {
  return windows.reduce((most, one) =>
    one.percent > most.percent || (one.percent === most.percent && one.resetsAt > most.resetsAt) ? one : most,
  )
}

function fieldsIn(path: string, name: string): Fields {
  try {
    const held: unknown = JSON.parse(readFileSync(path, "utf8"))
    const found = isFields(held) ? held[name] : null
    return isFields(found) ? found : {}
  } catch {
    return {}
  }
}

/** `CLAUDE_CONFIG_DIR` moves the whole of the CLI's own folder, its store included. */
function claudeFiles(environment: NodeJS.ProcessEnv): { store: string; credentials: string } {
  const moved = trim(environment["CLAUDE_CONFIG_DIR"] ?? "")
  const home = environment["HOME"] || homedir()
  const folder = moved ? expanded(moved, home) : join(home, ".claude")
  return { store: join(moved ? folder : home, ".claude.json"), credentials: join(folder, ".credentials.json") }
}

export class SubscriptionUsage implements Usage {
  readonly #http: Http
  readonly #environment: NodeJS.ProcessEnv
  #fetched: Reading | null = null
  #next = 0
  /** Two places asking at once share one request. */
  #asking: Promise<Reading | null> | null = null

  constructor(http: Http, environment: NodeJS.ProcessEnv = process.env) {
    this.#http = http
    this.#environment = environment
  }

  async used(): Promise<Window | null> {
    const reading = await this.read()
    return reading && worst(reading)
  }

  /** The freshest reading there is, null when nobody knows. */
  async read(): Promise<Reading | null> {
    if (nowSeconds() >= this.#next) {
      this.#asking ??= this.#fetch().finally(() => {
        this.#asking = null
      })
      const found = await this.#asking
      this.#next = nowSeconds() + (found ? FETCH_EVERY : RETRY_AFTER)
      this.#fetched = found ?? this.#fetched
    }
    const cached = this.#cached()
    const fresh = [this.#fetched, readingOf(cached.windows, cached.takenAt)].filter(
      (one) => one !== null && nowSeconds() - one.readAt <= STALE_AFTER,
    )
    return fresh.reduce((latest, one) => (one && one.readAt > (latest?.readAt ?? 0) ? one : latest), null)
  }

  lastRead(): number {
    return Math.max(this.#fetched?.readAt ?? 0, this.#cached().takenAt)
  }

  /** Is there a token, and has it run out? Not the same as none at all. */
  tokenExpired(): boolean {
    const { expiresAt } = this.#signIn()
    return typeof expiresAt === "number" && expiresAt / 1000 <= nowSeconds()
  }

  /** Claude Code's cache, however old. */
  #cached(): { windows: unknown; takenAt: number } {
    const { store } = claudeFiles(this.#environment)
    const { utilization, fetchedAtMs } = fieldsIn(store, "cachedUsageUtilization")
    return { windows: utilization, takenAt: typeof fetchedAtMs === "number" ? fetchedAtMs / 1000 : 0 }
  }

  #signIn(): Fields {
    return fieldsIn(claudeFiles(this.#environment).credentials, "claudeAiOauth")
  }

  async #fetch(): Promise<Reading | null> {
    const token = this.#signIn()["accessToken"]
    if (typeof token !== "string" || !token || this.tokenExpired()) return null
    try {
      const answer = await this.#http.send("GET", USAGE_URL, {
        headers: { Authorization: `Bearer ${token}`, "anthropic-beta": USAGE_BETA, Accept: "application/json" },
        timeout: 10,
        attempts: 1,
        limit: 1_000_000,
      })
      return answer.status === 200 ? readingOf(answer.json(), nowSeconds()) : null
    } catch (error) {
      if (!(error instanceof Unanswered)) throw error
      return null
    }
  }
}
