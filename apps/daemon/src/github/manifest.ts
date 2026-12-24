/**
 * A GitHub App made in one trip through the browser — the manifest half of `github_app.py`.
 *
 * GitHub makes an app out of a JSON description posted to it from a page: it shows the form
 * filled in, the person says yes, and it sends them back to the console with a code, worth
 * the app's credentials for an hour, once. Nothing to copy, no token to paste. The `state`
 * that goes out with the form is what the way back is checked against: drawn here, good for
 * an hour, and good once.
 */

import { randomBytes } from "node:crypto"

import type { Environment } from "@ponos/core/agent"

import { type App, appFrom, type GitHubApps, GitHubAppError, webOf } from "./app.ts"
import { fields, text } from "./github.ts"

/** What a code ticket does on GitHub, and nothing more: no permission on an organisation. */
const PERMISSIONS = {
  contents: "write",
  pull_requests: "write",
  metadata: "read",
  checks: "read",
  statuses: "read",
  workflows: "write",
  actions: "read",
  issues: "read",
}

/** GitHub's own ceiling for an app's name. */
export const LONGEST_NAME = 34

/**
 * Where a connection can be started from, and so where GitHub's return leads. A closed list:
 * what comes back in the address picks one of these, never a page.
 */
const ORIGINS = ["setup", "settings"] as const
export type Origin = (typeof ORIGINS)[number]

const isOrigin = (one: string): one is Origin => ORIGINS.some((known) => known === one)

/** Where the trip a `state` belongs to was started, or "": read off one that expired too. */
export function originOf(state: string): Origin | "" {
  const [origin = ""] = state.split(".")
  return isOrigin(origin) ? origin : ""
}

const STATE_MS = 3_600_000

/** The trips to GitHub that are under way. */
export class States {
  readonly #now: () => number
  readonly #drawn = new Map<string, { until: number; organisation: string }>()

  constructor(now: () => number = Date.now) {
    this.#now = now
  }

  /** Its origin is written in front of it: a restart forgets the rest, and it still has to lead back. */
  draw(origin = "", organisation = ""): string {
    const state = `${isOrigin(origin) ? `${origin}.` : ""}${randomBytes(24).toString("base64url")}`
    const now = this.#now()
    for (const [old, { until }] of this.#drawn) if (until < now) this.#drawn.delete(old)
    this.#drawn.set(state, { until: now + STATE_MS, organisation })
    return state
  }

  /** What a `state` was drawn with, once and within the hour; null otherwise. */
  take(state: string): { organisation: string } | null {
    const held = this.#drawn.get(state)
    this.#drawn.delete(state)
    return held && this.#now() <= held.until ? { organisation: held.organisation } : null
  }
}

/** “Ponos — {this installation}”, within what GitHub takes. */
export function appName(installation: string): string {
  return Array.from(`Ponos — ${installation.trim() || "console"}`).slice(0, LONGEST_NAME).join("").trimEnd()
}

export interface Trip {
  /** The console's address, as the browser reaches it. */
  console: string
  organisation?: string
  /** What this machine is called. */
  installation?: string
  origin?: string
}

/** What the console's page posts to GitHub: where, the manifest, the state. */
export function begin(states: States, trip: Trip, environment: Environment = process.env) {
  const console = trip.console.replace(/\/+$/, "")
  const organisation = (trip.organisation ?? "").trim().replace(/^@+/, "")
  const state = states.draw(trip.origin, organisation)
  const account = organisation ? `/organizations/${encodeURIComponent(organisation)}` : ""
  const manifest = {
    name: appName(trip.installation ?? ""),
    url: "https://the-ponos.app",
    redirect_url: `${console}/api/github/manifest/callback`,
    setup_url: `${console}/api/github/installed`,
    setup_on_update: true,
    public: false,
    default_permissions: PERMISSIONS,
    default_events: [],
    // A webhook needs an address even switched off; nothing listens there yet.
    hook_attributes: { url: `${console}/api/github/webhook`, active: false },
  }
  return {
    action: `${webOf(environment)}${account}/settings/apps/new?state=${state}`,
    manifest: JSON.stringify(manifest),
    state,
  }
}

/** The app GitHub created, from the code it sent back: good once, for an hour. */
export async function convert(apps: GitHubApps, code: string): Promise<App> {
  if (!/^[\w-]*[A-Za-z0-9][\w-]*$/.test(code)) throw new GitHubAppError("GitHub sent back no usable code")
  const answer = fields(await apps.call("POST", `/app-manifests/${code}/conversions`))
  const app = appFrom(answer, text(fields(answer["owner"])["login"]))
  if (!app) throw new GitHubAppError("GitHub's answer holds no app")
  return app
}
