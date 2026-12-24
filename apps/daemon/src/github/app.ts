/**
 * GitHub reached through an app of its own, rather than through a person's `gh` —
 * `github_app.py`.
 *
 * A token of `gh auth login` is tied to somebody's account and sees every repository they
 * can. A GitHub App is installed on the repositories somebody picks, and hands out tokens
 * that last an hour and reach those alone. What it takes to make one is in `manifest.ts`,
 * what a session is given of it in `session.ts`.
 *
 * The credentials live in Ponos's vault, as one JSON value the Python reads too: a private
 * app can only be installed on the account that owns it, so a machine may have several.
 * Neither a key nor a token is ever printed: `describe` holds names. And an app GitHub no
 * longer knows, or a GitHub that does not answer, is no app: a ticket falls back on `gh`.
 */

import { createPrivateKey, type KeyObject, sign } from "node:crypto"

import type { Environment } from "@ponos/core/agent"
import type { Vault } from "@ponos/db"

import { type Answer, Http } from "../http.ts"
import { RENEW_MS } from "./credential.ts"
import { fields, rows, text } from "./github.ts"

/** The one secret of Ponos's vault that holds every app this machine created. */
export const APPS_VARIABLE = "PONOS_GITHUB_APPS"

/** A JWT may live ten minutes; drawn in the past, against a clock a little ahead of GitHub's. */
const [JWT_PAST, JWT_FUTURE] = [60, 540]
/** An installation added on GitHub is heard within minutes, without a restart. */
const INSTALLATIONS_SECONDS = 300
/** A GitHub that does not answer is not waited for again by every git command of a pass. */
const FAILED_SECONDS = 60
const TIMEOUT = 20
const REPOSITORY_PAGES = 10

export class GitHubAppError extends Error {}

/** One app this machine created, as the vault keeps it: with what GitHub gave for it once. */
export interface App {
  id: number
  slug: string
  name: string
  owner: string
  pem: string
  client_id: string
  client_secret: string
  webhook_secret: string
  html_url: string
}

export interface Installation {
  id: number
  account: string
  /** "all", or "selected". */
  selection: string
  permissions: Readonly<Record<string, unknown>>
}

export const apiOf = (environment: Environment): string =>
  (environment["PONOS_GITHUB_API"] ?? "").trim().replace(/\/+$/, "") || "https://api.github.com"
export const webOf = (environment: Environment): string =>
  (environment["PONOS_GITHUB_WEB"] ?? "").trim().replace(/\/+$/, "") || "https://github.com"

/** The headers GitHub's API is asked with. */
export function apiHeaders(bearer = ""): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(bearer && { Authorization: `Bearer ${bearer}` }),
  }
}

export const said = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const encoded = (value: string | object | Uint8Array): string =>
  (value instanceof Uint8Array ? Buffer.from(value) : Buffer.from(JSON.stringify(value))).toString("base64url")

function privateKey(pem: string): KeyObject {
  try {
    return createPrivateKey(pem)
  } catch {
    // Without its cause: nothing of a key belongs in an error.
    throw new GitHubAppError("the app's private key cannot be read")
  }
}

/** What the app proves itself with, signed RS256; `now` in seconds. */
export function jwt(app: Pick<App, "id" | "client_id" | "pem">, now: number): string {
  const moment = Math.trunc(now)
  const claims = { iat: moment - JWT_PAST, exp: moment + JWT_FUTURE, iss: app.client_id || String(app.id) }
  const signed = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded(claims)}`
  return `${signed}.${encoded(sign("sha256", Buffer.from(signed), privateKey(app.pem)))}`
}

/** An app out of what GitHub, or the vault, says of one; null when it holds none. */
export function appFrom(one: Readonly<Record<string, unknown>>, owner = text(one["owner"])): App | null {
  const [id, slug, pem] = [Number(one["id"]), text(one["slug"]), text(one["pem"])]
  if (!id || !pem) return null
  return {
    id,
    slug,
    name: text(one["name"]),
    owner,
    pem,
    client_id: text(one["client_id"]),
    client_secret: text(one["client_secret"]),
    webhook_secret: text(one["webhook_secret"]),
    html_url: text(one["html_url"]),
  }
}

export interface GitHubAppsOptions {
  vault: Pick<Vault, "own" | "keepOwn">
  http?: Http
  environment?: Environment
  /** In milliseconds. */
  now?: () => number
}

export class GitHubApps {
  readonly #vault: GitHubAppsOptions["vault"]
  readonly #http: Http
  readonly #environment: Environment
  readonly #now: () => number
  /** Per app: where it is installed, and until when that is believed. */
  readonly #installations = new Map<number, { until: number; found: Promise<Installation[]> }>()
  /** Per installation: its token, and when it lapses in milliseconds. */
  readonly #tokens = new Map<number, { token: string; until: number }>()
  /** The tokens being asked for: two commands at once are one request. */
  readonly #minting = new Map<number, Promise<string>>()
  readonly #bots = new Map<number, Promise<{ name: string; email: string }>>()

  constructor({ vault, http = new Http(), environment = process.env, now = Date.now }: GitHubAppsOptions) {
    this.#vault = vault
    this.#http = http
    this.#environment = environment
    this.#now = now
  }

  /** One request to GitHub's API, and the JSON it answers; what it refuses is thrown. */
  async call(method: string, path: string, bearer = ""): Promise<unknown> {
    let answer: Answer
    try {
      const sending = { headers: apiHeaders(bearer), timeout: TIMEOUT }
      answer = await this.#http.send(method, `${apiOf(this.#environment)}${path}`, sending)
    } catch (error) {
      throw new GitHubAppError(`GitHub did not answer: ${said(error)}`, { cause: error })
    }
    const json = answer.json()
    if (answer.status < 400) return json
    // The path, never the headers: a token or a JWT is not an error message.
    const [bare = ""] = path.split("?")
    throw new GitHubAppError(
      `GitHub refused ${method} ${bare} (${answer.status}): ${text(fields(json)["message"])}`,
    )
  }

  // -- the apps this machine holds ---------------------------------------------

  /** Every app connected here: those of the vault, else the environment's. */
  apps(): App[] {
    let kept = ""
    try {
      kept = this.#vault.own()[APPS_VARIABLE] ?? ""
    } catch {
      // A vault that does not open is `doctor`'s to say: the environment still answers.
    }
    try {
      const held: unknown = JSON.parse(kept || (this.#environment[APPS_VARIABLE] ?? ""))
      return rows(held)
        .map((one) => appFrom(one))
        .filter((app) => app !== null)
        .filter((app) => app.slug !== "")
    } catch {
      return []
    }
  }

  #write(held: readonly App[]): void {
    this.#vault.keepOwn({ [APPS_VARIABLE]: held.length > 0 ? JSON.stringify(held) : null })
    this.reread()
  }

  /** Keep an app's credentials, in place of an older one of the same account. */
  save(app: App): void {
    this.#write([...this.apps().filter((one) => one.slug !== app.slug && one.owner !== app.owner), app])
  }

  /** Drop an app's credentials from this machine, false when it had none. GitHub still has the app. */
  forget(slug: string): boolean {
    const held = this.apps()
    const kept = held.filter((one) => one.slug !== slug)
    if (kept.length === held.length) return false
    this.#write(kept)
    return true
  }

  // -- installations and their tokens ------------------------------------------

  /** Forget where the apps are installed: somebody has just changed it on GitHub. */
  reread(): void {
    this.#installations.clear()
  }

  /** Where the app is installed, as heard within the last minutes unless `fresh`. */
  installations(app: App, { fresh = false } = {}): Promise<Installation[]> {
    const held = this.#installations.get(app.id)
    if (held && !fresh && this.#now() < held.until) return held.found
    const found = this.#installed(app)
    const asked = { until: this.#now() + INSTALLATIONS_SECONDS * 1000, found }
    this.#installations.set(app.id, asked)
    found.catch(() => {
      // Unless somebody asked for them to be read again meanwhile.
      if (this.#installations.get(app.id) !== asked) return
      this.#installations.set(app.id, { until: this.#now() + FAILED_SECONDS * 1000, found: Promise.resolve([]) })
    })
    return found
  }

  async #installed(app: App): Promise<Installation[]> {
    const answer = await this.call("GET", "/app/installations?per_page=100", jwt(app, this.#now() / 1000))
    return rows(answer)
      .filter((one) => one["id"])
      .map((one) => ({
        id: Number(one["id"]),
        account: text(fields(one["account"])["login"]),
        selection: text(one["repository_selection"]),
        permissions: fields(one["permissions"]),
      }))
  }

  /** A token for that installation: the one in hand, unless it lapses soon. */
  async installationToken(app: App, installation: number): Promise<string> {
    const held = this.#tokens.get(installation)
    if (held && held.until - this.#now() > RENEW_MS) return held.token
    const asked = this.#minting.get(installation) ?? this.#minted(app, installation)
    this.#minting.set(installation, asked)
    try {
      return await asked
    } finally {
      this.#minting.delete(installation)
    }
  }

  async #minted(app: App, installation: number): Promise<string> {
    const now = this.#now()
    const answer = await this.call("POST", `/app/installations/${installation}/access_tokens`, jwt(app, now / 1000))
    const { token, expires_at: expires } = fields(answer)
    if (typeof token !== "string" || !token) throw new GitHubAppError("GitHub gave no installation token")
    this.#tokens.set(installation, { token, until: Date.parse(text(expires)) || now + 3_600_000 })
    return token
  }

  /** When a token handed out here lapses, in seconds since the epoch; 0 for one that was not. */
  lapses(token: string): number {
    const held = [...this.#tokens.values()].find((one) => one.token === token)
    return Math.trunc((held?.until ?? 0) / 1000)
  }

  /** The app and the installation that work an owner's repositories, or null. */
  async installationFor(owner: string): Promise<{ app: App; installation: Installation } | null> {
    const asked = owner.trim().toLowerCase()
    if (!asked) return null
    for (const app of this.apps()) {
      try {
        const installed = await this.installations(app)
        const installation = installed.find(({ account }) => account.toLowerCase() === asked)
        if (installation) return { app, installation }
      } catch (error) {
        if (!(error instanceof GitHubAppError)) throw error
      }
    }
    return null
  }

  /** An installation token for that owner's repositories, or "". */
  async forOwner(owner: string): Promise<string> {
    const found = await this.installationFor(owner)
    if (!found) return ""
    try {
      return await this.installationToken(found.app, found.installation.id)
    } catch (error) {
      if (error instanceof GitHubAppError) return ""
      throw error
    }
  }

  /** `owner/name` of every repository the installation reaches. */
  async repositories(app: App, installation: number): Promise<string[]> {
    const bearer = await this.installationToken(app, installation)
    const names: string[] = []
    for (let page = 1; page <= REPOSITORY_PAGES; page += 1) {
      const answer = await this.call("GET", `/installation/repositories?per_page=100&page=${page}`, bearer)
      const listed = rows(fields(answer)["repositories"])
      names.push(...listed.map((one) => text(one["full_name"])))
      if (listed.length < 100) break
    }
    return names.filter(Boolean).toSorted()
  }

  /** Whether an installation reaches that repository; null when no app is connected here. */
  async covers(name: string, owner: string): Promise<boolean | null> {
    if (this.apps().length === 0) return null
    const found = await this.installationFor(owner)
    if (!found) return false
    if (found.installation.selection === "all") return true
    try {
      const reached = await this.repositories(found.app, found.installation.id)
      return reached.some((one) => one.toLowerCase() === name.toLowerCase())
    } catch (error) {
      if (error instanceof GitHubAppError) return false
      throw error
    }
  }

  /** The name and the address its commits are signed with. */
  bot(app: App): Promise<{ name: string; email: string }> {
    const known = this.#bots.get(app.id) ?? this.#identified(app)
    this.#bots.set(app.id, known)
    return known
  }

  async #identified({ slug }: App): Promise<{ name: string; email: string }> {
    const name = `${slug}[bot]`
    // GitHub attributes a commit by the number of its account; without it, by the name alone.
    const user = await this.call("GET", `/users/${encodeURIComponent(name)}`).catch(() => null)
    const id = text(fields(user)["id"])
    return { name, email: `${id && `${id}+`}${name}@users.noreply.github.com` }
  }

  // -- what is shown of them ---------------------------------------------------

  /** Where the app is installed on an account, on GitHub. */
  installUrl(app: App): string {
    return `${webOf(this.#environment)}/apps/${app.slug}/installations/new`
  }

  /** The apps as the console and `doctor` show them: names, never a secret. */
  describe({ repositories = true } = {}) {
    return Promise.all(
      this.apps().map(async (app) => ({
        slug: app.slug,
        name: app.name,
        owner: app.owner,
        url: app.html_url,
        // Where it is deleted: the console only forgets it.
        settings_url: app.html_url.replace("/apps/", "/settings/apps/"),
        install_url: this.installUrl(app),
        ...(await this.#shownInstallations(app, repositories)),
      })),
    )
  }

  async #shownInstallations(app: App, repositories: boolean) {
    try {
      const installed = await this.installations(app, { fresh: repositories })
      const installations = await Promise.all(
        installed.map(async ({ id, account, selection }) => {
          const reached = repositories ? await this.#reached(app, id) : { repositories: [], error: "" }
          return { id, account, selection, ...reached }
        }),
      )
      return { installations, error: "" }
    } catch (error) {
      if (!(error instanceof GitHubAppError)) throw error
      return { installations: [], error: error.message }
    }
  }

  async #reached(app: App, installation: number): Promise<{ repositories: string[]; error: string }> {
    try {
      return { repositories: await this.repositories(app, installation), error: "" }
    } catch (error) {
      if (!(error instanceof GitHubAppError)) throw error
      return { repositories: [], error: error.message }
    }
  }
}
