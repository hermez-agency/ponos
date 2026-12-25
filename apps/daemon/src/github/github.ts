/**
 * The one door to GitHub: `gh`, under the account a repository belongs to — the `gh` half of
 * `git.py`.
 *
 * One machine may answer to two GitHubs, your own and a client's, and `gh` only ever has one
 * active: a pull request on the other is refused for reasons that read like a bug.
 * `[github]` says which owner is whose account, and every command that leaves the machine
 * runs with that account's token. A GitHub App connected from the console, or a personal
 * access token, comes before both: connecting it was the later decision (`Grants`).
 *
 * **What `gh` is handed is published** — a title, a body, a comment —, and goes out masked
 * like any other text the runner writes. Its token is in the environment, never among the
 * arguments.
 */

import { isRepositoryName, ownerOf } from "../git/repository.ts"
import { type Result, result, run, type Running, which } from "../shell.ts"

/** A token of the machine's own, before those of `gh` — see `app.ts` and `token.ts`. */
export interface Grants {
  /** The token that works that owner's repositories, or "". */
  forOwner: (owner: string) => Promise<string>
}

/** Nothing connected: `gh` answers alone. */
export const NO_GRANTS: Grants = { forOwner: () => Promise.resolve("") }

/** A refusal is kept only for this long: a `gh auth login` typed after it has to be heard. */
const FAILED_TOKEN_MS = 60_000

/** Read from the environment `gh` was given, so that the token is in no argument. */
const HELPER = '!f() { test "$1" = get && echo username=x-access-token && echo "password=$GH_TOKEN"; }; f'

/**
 * The environment that has git open github.com with `GH_TOKEN`, SSH remotes read as HTTPS:
 * told by the environment, never by `.git/config`. After whatever `base` already carried
 * this way, never over it.
 */
export function gitCredentials(
  helper = HELPER,
  base: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
  const entries = [
    // An empty helper first: whatever the machine names for github.com is set aside.
    ["credential.https://github.com.helper", ""],
    ["credential.https://github.com.helper", helper],
    ["credential.https://github.com.useHttpPath", "true"],
    ["url.https://github.com/.insteadOf", "git@github.com:"],
    ["url.https://github.com/.insteadOf", "ssh://git@github.com/"],
  ] as const
  const start = Number.parseInt(base["GIT_CONFIG_COUNT"] ?? "", 10) || 0
  const environment: Record<string, string> = { GIT_CONFIG_COUNT: String(start + entries.length) }
  for (const [index, [key, value]] of entries.entries()) {
    environment[`GIT_CONFIG_KEY_${start + index}`] = key
    environment[`GIT_CONFIG_VALUE_${start + index}`] = value
  }
  return environment
}

export class GitHub {
  readonly #accounts: Readonly<Record<string, string>>
  readonly #mask: (said: string) => string
  readonly #grants: Grants
  readonly #tokens = new Map<string, { token: string; until: number }>()

  constructor({
    accounts = {},
    mask,
    grants = NO_GRANTS,
  }: {
    accounts?: Readonly<Record<string, string>>
    mask: (said: string) => string
    grants?: Grants
  }) {
    this.#accounts = accounts
    this.#mask = mask
    this.#grants = grants
  }

  /** Whether `gh` is on this machine at all. */
  get usable(): boolean {
    return which("gh") !== ""
  }

  async #accountToken(account: string): Promise<string> {
    const held = this.#tokens.get(account)
    if (held && Date.now() < held.until) return held.token
    const asked = await run(["gh", "auth", "token", "--user", account], { timeout: 60 })
    const token = asked.ok ? asked.out : ""
    this.#tokens.set(account, { token, until: token ? Infinity : Date.now() + FAILED_TOKEN_MS })
    return token
  }

  /** Whether `gh` has a token for that account. */
  async isSignedIn(account: string): Promise<boolean> {
    return (await this.#accountToken(account)) !== ""
  }

  /**
   * What a command on that repository runs with; {} for whoever `gh` is signed in as. That
   * is also the answer for an account nobody logged in: `doctor`'s to report, not a ticket's
   * to fail on.
   */
  async environment(reference: string): Promise<Record<string, string>> {
    const owner = ownerOf(reference)
    const granted = await this.#grants.forOwner(owner)
    // Both names: a GITHUB_TOKEN inherited from elsewhere would answer the tools that read it.
    if (granted) return { GH_TOKEN: granted, GITHUB_TOKEN: granted, ...gitCredentials() }
    const account = Object.hasOwn(this.#accounts, owner) ? this.#accounts[owner] : ""
    const token = account ? await this.#accountToken(account) : ""
    return token ? { GH_TOKEN: token, GITHUB_TOKEN: token } : {}
  }

  /** One `gh` command, as the account of the repository `reference` names. */
  async gh(reference: string, args: readonly string[], options: Omit<Running, "environment"> = {}): Promise<Result> {
    if (!this.usable) return result(1, "", "gh not found")
    const environment = await this.environment(reference)
    return run(["gh", ...args.map(this.#mask)], { timeout: 60, ...options, environment })
  }

  /** What `gh` prints as JSON; undefined when it failed or printed something else. */
  async json(reference: string, args: readonly string[], options: { timeout?: number } = {}): Promise<unknown> {
    const said = await this.gh(reference, args, options)
    return said.ok ? parsed(said.out) : undefined
  }

  /**
   * What GitHub calls that repository today, or "" when it cannot say: it redirects one that
   * was renamed, and only it knows to what.
   */
  async currentName(name: string): Promise<string> {
    if (!isRepositoryName(name)) return ""
    const said = await this.gh(name, ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner", "--", name])
    return said.ok ? said.out : ""
  }
}

export function parsed(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return undefined
  }
}

/** An object of what GitHub answered; {} for anything else. */
export function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/** The objects of a list GitHub answered; none for anything else. */
export function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((one) => typeof one === "object" && one !== null && !Array.isArray(one)) : []
}

/** Text of a field, "" when it holds none. */
export function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : ""
}
