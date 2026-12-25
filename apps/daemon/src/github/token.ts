/**
 * GitHub reached with a token, for whoever has no GitHub App to set up — `github_token.py` —
 * and which of the two answers.
 *
 * A fine-grained personal access token does the work of an app in a paste. It lives in
 * Ponos's vault or in the environment, or `[github_access] token_item` names the item of a
 * vault the machine already has; never in `config.toml`, a ticket or a log. Every value read
 * is masked from then on.
 *
 * **`[github_access] mode` says who answers**: `app`, `token`, or nothing — then the App
 * where it reaches the owner, the token after it, and `gh`'s own accounts last.
 *
 * **Checked when it is saved, not at the first ticket.** Such a token does not say what it
 * may do, so `check` asks for what a ticket needs. Writing a pull request cannot be tried
 * without opening one: that is said, not guessed.
 */

import {
  type Answer,
  configPath,
  type GithubAccess,
  Http,
  installation,
  type Installation as Machine,
  readGithubAccess,
  readRaw,
  SECRETS,
  type Stored,
} from "@ponos/core/agent"
import { type ProviderName, providers, type SecretProvider, type Vault, VaultError, whereIs } from "@ponos/db"

import { apiHeaders, apiOf, type GitHubApps, said } from "./app.ts"
import { fields, gitCredentials, type Grants, rows, text } from "./github.ts"
import { appEnvironment } from "./session.ts"

/** Where a token for Ponos is made, the permissions it needs already filled in. */
export const CREATE_URL =
  "https://github.com/settings/personal-access-tokens/new" +
  "?name=Ponos&description=Ponos+runner&contents=write&pull_requests=write&metadata=read" +
  "&workflows=write&actions=read&checks=read&statuses=read&issues=read"

const VARIABLE = SECRETS["github_access.token"]
/** A keyring or a `pass` is a process, and every git command of a pass asks for the token. */
const KEPT_MS = 60_000
const TIMEOUT = 20
const PAGES = 5

export class GitHubTokenError extends Error {}

/** A permission a token lacks, and the level a code ticket needs of it. */
export interface Missing {
  permission: string
  level: string
}

export interface Checked {
  login: string
  kind: "classic" | "fine-grained"
  repositories: string[]
  writable: string[]
  /** What stops a code ticket. */
  missing: Missing[]
  /** What only some tickets need. */
  warnings: string[]
  ok: boolean
}

/** The names of the repositories the token may write to, or of those it only reads. */
function namesOf(repositories: readonly Record<string, unknown>[], writable: boolean): string[] {
  return repositories
    .filter((one) => Boolean(fields(one["permissions"])["push"]) === writable)
    .map((one) => text(one["full_name"]))
}

export interface GitHubAccessOptions {
  apps: GitHubApps
  vault: Vault
  http?: Http
  machine?: Machine
  /** In milliseconds. */
  now?: () => number
}

/** What the machine reaches GitHub with before `gh`: the App, the token, or either. */
export class GitHubAccess implements Grants {
  readonly #apps: GitHubApps
  readonly #vault: Vault
  readonly #http: Http
  readonly #machine: Machine
  readonly #now: () => number
  #kept: { until: number; token: string; source: string } | null = null

  constructor({ apps, vault, http = new Http(), machine = installation(), now = Date.now }: GitHubAccessOptions) {
    this.#apps = apps
    this.#vault = vault
    this.#http = http
    this.#machine = machine
    this.#now = now
  }

  // -- what the machine holds ---------------------------------------------------

  /** Ponos's own secrets; none from a vault that does not open, which is `doctor`'s to say. */
  #stored(): Stored {
    try {
      return this.#vault.own()
    } catch {
      return {}
    }
  }

  /** `[github_access]` as the file says it now: the console writes it as the runner runs. */
  #access(): GithubAccess {
    const secrets = this.#stored()
    const remember = (value: string) => this.#vault.masking.remember(value)
    return readGithubAccess(readRaw(configPath(this.#machine)), { machine: this.#machine, secrets, remember })
  }

  #provider(entry: string): { provider: SecretProvider; name: string; item: string } {
    const { provider: name, item } = whereIs(entry, "env")
    const from = providers(this.#vault, this.#machine.environment, this.#stored())
    // `whereIs` answers one of the providers' names, or the one it is given.
    return { provider: from[name as ProviderName], name, item }
  }

  /** The token of the machine and where it came from — a name, never the value. */
  #read(): { token: string; source: string } {
    if (this.#kept && this.#now() < this.#kept.until) return this.#kept
    const access = this.#access()
    const found = this.#fromItem(access.token_item) ?? { token: access.token, source: access.token && this.#origin() }
    if (found.token) this.#vault.masking.remember(found.token)
    this.#kept = { until: this.#now() + KEPT_MS, ...found }
    return found
  }

  #fromItem(entry: string): { token: string; source: string } | null {
    if (!entry) return null
    try {
      const { provider, item } = this.#provider(entry)
      const token = provider.read(item).trim()
      return token ? { token, source: entry } : null
    } catch (error) {
      if (error instanceof VaultError) return null
      throw error
    }
  }

  #origin(): string {
    return this.#stored()[VARIABLE]?.trim() ? "vault" : VARIABLE
  }

  /** The token this machine was given, or "". */
  token(): string {
    return this.#read().token
  }

  /** Which of the two answers first, as the file says it now: "app", "token", or "" for the App's turn. */
  mode(): string {
    return this.#access().mode
  }

  /** Where it comes from: the vault, a variable or an item — a name, never the value. */
  source(): string {
    return this.#read().source
  }

  /** Why `token_item` cannot be read, or "". */
  unavailable(): string {
    const { token_item: entry } = this.#access()
    if (!entry) return ""
    const { provider, name, item } = this.#provider(entry)
    try {
      return provider.unavailable() || (provider.read(item).trim() ? "" : `${name} holds no item '${item}'`)
    } catch (error) {
      if (error instanceof VaultError) return error.message
      throw error
    }
  }

  /** Keep a token in Ponos's vault. */
  save(token: string): void {
    this.#vault.masking.remember(token.trim())
    this.#vault.keepOwn({ [VARIABLE]: token.trim() })
    this.#kept = null
  }

  /** Drop the token from Ponos's vault, false when it had none. One the environment gives stays. */
  forget(): boolean {
    const present = Boolean(this.#stored()[VARIABLE])
    this.#vault.keepOwn({ [VARIABLE]: null })
    this.#kept = null
    return present
  }

  // -- who answers ----------------------------------------------------------------

  async forOwner(owner: string): Promise<string> {
    const { mode } = this.#access()
    if (mode === "token") return this.token() || this.#apps.forOwner(owner)
    return (await this.#apps.forOwner(owner)) || (mode === "app" ? "" : this.token())
  }

  /**
   * What a session on that owner's repository is given: the App's, else the token's, {} for
   * neither. This one does not lapse in an hour: the session is simply handed it. `state` is
   * where the App's two scripts are written.
   */
  async sessionEnvironment(owner: string, state: string): Promise<Record<string, string>> {
    const { mode } = this.#access()
    const { environment } = this.#machine
    if (mode !== "token") {
      const granted = await appEnvironment(this.#apps, owner, { state, environment })
      if (mode === "app" || granted["GH_TOKEN"]) return granted
    }
    const token = this.token()
    return token ? { GH_TOKEN: token, GITHUB_TOKEN: token, ...gitCredentials(undefined, environment) } : {}
  }

  // -- checking a token -------------------------------------------------------------

  async #get(token: string, path: string): Promise<Answer> {
    try {
      const url = `${apiOf(this.#machine.environment)}${path}`
      return await this.#http.send("GET", url, { headers: apiHeaders(token), timeout: TIMEOUT })
    } catch (error) {
      throw new GitHubTokenError(`GitHub did not answer: ${said(error)}`, { cause: error })
    }
  }

  async #reached(token: string): Promise<Record<string, unknown>[]> {
    const found: Record<string, unknown>[] = []
    for (let page = 1; page <= PAGES; page += 1) {
      const answer = await this.#get(token, `/user/repos?per_page=100&page=${page}&sort=pushed`)
      const listed = answer.status < 400 ? rows(answer.json()) : []
      found.push(...listed.filter((one) => one["full_name"]))
      if (listed.length < 100) break
    }
    return found
  }

  /** What a token is and what it lacks; throws `GitHubTokenError` when it is no token at all. */
  async check(given: string): Promise<Checked> {
    const token = given.trim()
    if (!token || /\s/.test(token)) throw new GitHubTokenError("Paste the token as GitHub shows it, on one line")
    const { status, headers, ...answer } = await this.#identified(token)
    if (status === 401) {
      throw new GitHubTokenError("GitHub refuses this token: it is mistyped, expired or revoked")
    }
    if (status >= 400 || !answer.login) {
      const told = answer.message && `: ${answer.message}`
      throw new GitHubTokenError(`GitHub could not identify this token (${status})${told}`)
    }

    // Only a classic token says its scopes; a fine-grained one has none to say.
    const written = headers.get("x-oauth-scopes")
    const classic = written !== null
    const scopes = (written ?? "").split(",").map((one) => one.trim())
    const found = await this.#reached(token)
    const [writable, readOnly] = [namesOf(found, true), namesOf(found, false)]

    const missing: Missing[] = []
    const warnings: string[] = []
    const narrow = classic && !scopes.includes("repo")
    if (narrow) missing.push({ permission: "repo", level: "scope" })
    if (classic && !scopes.includes("workflow")) {
      warnings.push("without the workflow scope, a ticket cannot change a file of .github/workflows")
    }
    if (found.length === 0) missing.push({ permission: "Repository access", level: "at least one repository" })
    else if (writable.length === 0 && !narrow) missing.push({ permission: "Contents", level: "Read and write" })
    else if (readOnly.length > 0) {
      warnings.push(`read-only on ${readOnly.toSorted().slice(0, 10).join(", ")}`)
    }
    const [first] = writable
    if (first !== undefined && !classic) {
      const pulls = await this.#get(token, `/repos/${first}/pulls?per_page=1&state=all`)
      if ([403, 404].includes(pulls.status)) missing.push({ permission: "Pull requests", level: "Read and write" })
      else warnings.push("the write access to pull requests is only seen when one is opened")
    }
    return {
      login: answer.login,
      kind: classic ? "classic" : "fine-grained",
      repositories: [...writable, ...readOnly].toSorted(),
      writable: writable.toSorted(),
      missing,
      warnings,
      ok: missing.length === 0,
    }
  }

  async #identified(token: string) {
    const answer = await this.#get(token, "/user")
    const { login, message } = fields(answer.json())
    return { status: answer.status, headers: answer.headers, login: text(login), message: text(message) }
  }

  /** The token as the console and `doctor` show it: where from, who it is — never the value. */
  async describe() {
    const { token, source } = this.#read()
    const shown = {
      configured: token !== "",
      source,
      mode: this.#access().mode,
      vault: this.unavailable(),
      create_url: CREATE_URL,
    }
    if (!token) return shown
    try {
      return { ...shown, check: await this.check(token) }
    } catch (error) {
      if (error instanceof GitHubTokenError) return { ...shown, error: error.message }
      throw error
    }
  }
}
