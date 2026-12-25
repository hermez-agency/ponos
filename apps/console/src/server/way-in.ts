/**
 * What opens a console: its token, its own sign-in, and the installation code of one nobody
 * has claimed — the constants and the decisions of `web/server.py`.
 */

import { createHmac, randomBytes, randomInt } from "node:crypto"
import { existsSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"

import { trim } from "@ponos/core"
import type { Config } from "@ponos/core/agent"
import { digest, isDigest, matchesPassword, privateDir, sameSecret, writePrivate } from "@ponos/db"

/**
 * A browser keys cookies by host, not by port: two consoles at one address would take turns
 * in one cookie. `COOKIE`, the name of before, is still read.
 */
export const COOKIE = "ponos_token"

/**
 * A header no cross-origin form, image or script tag can set: what tells “the console asked
 * this” from “some page you had open asked this”.
 */
export const GUARD_HEADER = "X-Ponos"

export const LOOPBACK: readonly string[] = ["127.0.0.1", "::1", "localhost", "[::1]"]

/** The headers a proxy adds: a request carrying one is not somebody at this machine. */
export const FORWARDED = ["Forwarded", "X-Forwarded-For", "X-Forwarded-Proto", "X-Forwarded-Host", "X-Real-IP"]

function webDir(state: string): string {
  return privateDir(join(state, "web"))
}

export function tokenPath(state: string): string {
  return join(webDir(state), "token")
}

/** The console's token: the configured one, or one drawn once and kept, so that a bookmark holds. */
export function consoleToken({ web }: Config, state: string): string {
  if (web.token) return web.token
  const path = tokenPath(state)
  try {
    const kept = trim(readFileSync(path, "utf8"))
    if (kept) return kept
  } catch {
    // Not drawn yet.
  }
  const fresh = randomBytes(24).toString("base64url")
  writePrivate(path, `${fresh}\n`)
  return fresh
}

const elsewhere = (state: string): string => join(webDir(state), "token.configured")

/** The console runs on a token this process cannot read. */
export function tokenOutOfReach({ web }: Config, state: string): boolean {
  return !web.token && existsSync(elsewhere(state))
}

/**
 * Note whether the console that listens runs on a configured token, not the token: a session
 * asked for it would otherwise draw a fresh one that opens nothing.
 */
export function rememberToken({ web }: Config, state: string): void {
  const marker = elsewhere(state)
  if (web.token) writePrivate(marker, "the console runs on a configured token: PONOS_WEB_TOKEN\n")
  else rmSync(marker, { force: true })
}

/**
 * Where a `?token=…` address goes once the token is in a cookie: everything it carried but
 * the token, since the rest is a destination.
 */
export function landing(query: string): string {
  const rest = [...new URLSearchParams(query)].filter(([name, value]) => name !== "token" && value)
  return rest.length > 0 ? `/?${new URLSearchParams(rest)}` : "/"
}

/** The console's own sign-in: an email, a password's digest, and what its sessions are signed from. */
export interface SignIn {
  email: string
  digest: string
  proof: string
}

/**
 * How this console is opened when it is not with its token: null unless both halves are set.
 *
 * `proof` is derived rather than drawn, so that a restart signs nobody out and a new password
 * signs everybody out.
 */
export function signInOf({ web }: Config, token: string): SignIn | null {
  const email = trim(web.email)
  if (!email || !web.password) return null
  const proof = createHmac("sha256", token).update(`${email.toLowerCase()}\n${web.password}`).digest("hex")
  // A password in clear is the environment's: past this line, nothing holds it as it was typed.
  return { email, digest: isDigest(web.password) ? web.password : digest(web.password), proof }
}

/** Both halves compared before the answer: an early “no” would tell which emails exist. */
export function opens(entry: SignIn, email: string, password: string): boolean {
  const known = sameSecret(trim(email).toLowerCase(), entry.email.toLowerCase())
  const right = matchesPassword(password, entry.digest)
  return known && right
}

/**
 * Has anybody decided how this console is opened? Neither a sign-in nor a token written on
 * purpose: the token drawn on first start is not a decision.
 */
export function claimable({ web }: Config, entry: SignIn | null): boolean {
  return entry === null && !web.token
}

/** No 0 and O, no 1 and I: nothing a log line read off a phone gets wrong. */
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** Eight letters, drawn once per start of a console nobody has claimed. */
export function installationCode(): string {
  const drawn = Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)] ?? "").join("")
  return `${drawn.slice(0, 4)}-${drawn.slice(4)}`
}

const bare = (code: string) => code.replace(/[^0-9A-Za-z]/g, "").toUpperCase()

/** The code as somebody types it: any case, with or without its dash. */
export function sameCode(offered: string, expected: string): boolean {
  return expected !== "" && sameSecret(bare(offered), bare(expected))
}
