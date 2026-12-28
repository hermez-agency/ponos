/**
 * Who answers a session: the CLI signed in as you, an Anthropic key, or OpenRouter — `provider.py`.
 *
 * The subscription is the only one that keeps Claude in Chrome, and whose credits come in
 * windows worth waiting for. A key is billed by the token, and waits for nothing. A file that
 * names none reads the way it always did.
 *
 * The checks say whether a choice *works*, not merely whether it is filled in: a key with a
 * typo is otherwise found out by the first ticket, on a server, hours later, by nobody.
 */

import { trim } from "@ponos/core"
import {
  type Answer,
  type Config,
  type Http,
  isSlug,
  OPENROUTER,
  openrouterBase,
  providerOf,
  type PROVIDERS,
  routed,
  Unanswered,
} from "@ponos/core/agent"

import { isTable } from "./guards/decision.ts"
import { textOf } from "./session/stream.ts"
import { NOT_FOUND, run, TIMED_OUT, which } from "./shell.ts"

export type Provider = (typeof PROVIDERS)[number]

type Choice = Pick<Config, "claude" | "openrouter">

export { providerOf }

const ANTHROPIC_MODELS = "https://api.anthropic.com/v1/models"

export const PROVIDER_NAMES: Readonly<Record<Provider, string>> = {
  cli: "Claude Code CLI (subscription)",
  api_key: "Anthropic API key",
  openrouter: "OpenRouter",
}

/** What somebody types to sign the CLI in. */
export const LOGIN = "claude auth login"
/** The other way to hand a server the subscription: what `claude setup-token` draws elsewhere. */
export const OAUTH_TOKEN_VARIABLE = "CLAUDE_CODE_OAUTH_TOKEN"

/** In seconds. */
const CHECK_TIMEOUT = 15
/** In seconds it is the year 5138, in milliseconds March 1973: no sign-in ends on either. */
const MILLISECONDS = 1e11

/**
 * What a session is started with, on top of what it inherits.
 *
 * The OpenRouter key whatever the provider; an Anthropic one only when it is the provider,
 * since it would quietly take the place of the subscription. A session asked to run on a
 * slug talks to OpenRouter in any case: nowhere else does the slug mean anything.
 */
export function providerEnvironment({ claude, openrouter }: Choice, model = ""): Record<string, string> {
  const provider = providerOf({ claude, openrouter })
  const there = (provider === "openrouter" && openrouter.route_sessions) || isSlug(model)
  return {
    ...(openrouter.key && {
      OPENROUTER_API_KEY: openrouter.key,
      OPENROUTER_BASE_URL: openrouterBase(openrouter),
      ...(there && routed(openrouter)),
    }),
    ...(provider === "api_key" && claude.api_key && { ANTHROPIC_API_KEY: claude.api_key }),
  }
}

/** Enough of a key to recognise it by. */
export function maskedKey(key: string): string {
  const secret = trim(key)
  if (secret.length <= 12) return secret ? "set" : ""
  return `${secret.slice(0, 6)}…${secret.slice(-4)}`
}

/** Does it work, and in a sentence, who or why. */
export interface Check {
  ok: boolean
  said: string
}

export interface LoginCheck extends Check {
  /** When the sign-in reaches its fixed end, in seconds since the epoch; 0 when it names none. */
  endsAt: number
  /** A CLI that is missing or silent says nothing about the sign-in. */
  answered: boolean
}

/** `loginExpiresAt`, in seconds: an ISO date today, a number read all the same. */
function moment(value: unknown): number {
  if (typeof value === "number") return value > MILLISECONDS ? value / 1000 : value
  if (typeof value !== "string" || !/^\s*\d{4}-\d\d/.test(value)) return 0
  return Date.parse(trim(value)) / 1000 || 0
}

const silent = (said: string): LoginCheck => ({ ok: false, said, endsAt: 0, answered: false })
const known = (ok: boolean, said: string, endsAt = 0): LoginCheck => ({ ok, said, endsAt, answered: true })

function parsed(text: string): Record<string, unknown> {
  try {
    const read: unknown = JSON.parse(text)
    return isTable(read) ? read : {}
  } catch {
    return {}
  }
}

/**
 * Is Claude Code signed in with an account, and not with a key? Every key is taken out of its
 * environment: one would answer “logged in” for an account nobody signed into.
 */
export async function checkLogin(): Promise<LoginCheck> {
  const binary = which("claude")
  if (!binary) return silent("claude is not installed")
  const keys = { ANTHROPIC_API_KEY: undefined, ANTHROPIC_AUTH_TOKEN: undefined, ANTHROPIC_BASE_URL: undefined }
  const { code, out, err } = await run([binary, "auth", "status"], { environment: keys, timeout: CHECK_TIMEOUT })
  if (code === TIMED_OUT || code === NOT_FOUND) return silent(`claude auth status: ${err.trim()}`)
  const status = parsed(out)
  if (!status["loggedIn"]) return known(false, `not signed in — ${LOGIN}`)
  if (status["authMethod"] === "oauth_token") return known(true, `subscription token (${OAUTH_TOKEN_VARIABLE})`)
  const endsAt = moment(status["loginExpiresAt"])
  if (endsAt && endsAt <= Date.now() / 1000) return known(false, `the sign-in has ended — ${LOGIN}`, endsAt)
  const who = textOf(status["email"]) || textOf(status["orgName"]) || "an account"
  const plan = textOf(status["subscriptionType"])
  return known(true, plan ? `${who} (${plan})` : who, endsAt)
}

async function asked(
  http: Http,
  service: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  accepted: (answer: Answer) => string,
): Promise<Check> {
  try {
    const answer = await http.send("GET", url, { headers, timeout: CHECK_TIMEOUT })
    if (answer.status === 200) return { ok: true, said: `accepted by ${service} — ${accepted(answer)}` }
    if (answer.status === 401 || answer.status === 403) return { ok: false, said: `${service} refused this key` }
    return { ok: false, said: `${service} answered ${answer.status}` }
  } catch (error) {
    if (!(error instanceof Unanswered)) throw error
    return { ok: false, said: `${service} could not be reached: ${error.message}` }
  }
}

/** An Anthropic key, asked to list the models it can use. */
export async function checkAnthropicKey(http: Http, key: string): Promise<Check> {
  if (!key) return { ok: false, said: "no key" }
  const headers = { "x-api-key": key, "anthropic-version": "2023-06-01" }
  return asked(http, "Anthropic", ANTHROPIC_MODELS, headers, () => maskedKey(key))
}

export interface KeyCheck extends Check {
  /** When the key itself ends, in seconds since the epoch; 0 when it does not. */
  endsAt: number
  /** The dollars left under its limit, null when it has none. */
  left: number | null
}

/** An OpenRouter key, asked what it is. */
export async function checkOpenrouterKey(http: Http, key: string, base_url = OPENROUTER.base_url): Promise<KeyCheck> {
  const standing: Pick<KeyCheck, "endsAt" | "left"> = { endsAt: 0, left: null }
  if (!key) return { ok: false, said: "no key", ...standing }
  const url = `${openrouterBase({ base_url })}/key`
  const check = await asked(http, "OpenRouter", url, { Authorization: `Bearer ${key}` }, (answer) => {
    const said = answer.json()
    const data = isTable(said) && isTable(said["data"]) ? said["data"] : {}
    standing.endsAt = moment(data["expires_at"])
    if (typeof data["limit_remaining"] === "number") standing.left = data["limit_remaining"]
    return textOf(data["label"]) || maskedKey(key)
  })
  return { ...check, ...standing }
}

/** The provider and what it runs on, in a few words: no network, no secret. */
export function describeProvider(choice: Choice): [name: string, what: string] {
  const provider = providerOf(choice)
  const { claude, openrouter } = choice
  if (provider === "cli") return [PROVIDER_NAMES.cli, "claude login"]
  if (provider === "api_key") return [PROVIDER_NAMES.api_key, maskedKey(claude.api_key) || "no key"]
  const where = openrouter.route_sessions ? "sessions on OpenRouter" : "sessions still on the CLI's sign-in"
  return [PROVIDER_NAMES.openrouter, `${maskedKey(openrouter.key) || "no key"}, ${where}`]
}

/** What makes the chosen provider unusable from the file alone, "" when nothing does. */
export function providerProblem(choice: Choice): string {
  const provider = providerOf(choice)
  if (provider === "api_key" && !choice.claude.api_key) {
    return 'claude.provider = "api_key" with no key: claude.api_key, or ANTHROPIC_API_KEY'
  }
  if (provider === "openrouter" && !choice.openrouter.key) {
    return 'claude.provider = "openrouter" with no key: openrouter.key, or OPENROUTER_API_KEY'
  }
  return ""
}
