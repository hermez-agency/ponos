/**
 * How long a sign-in lasts, and how every one of them is taken back at once —
 * `web/sessions.py`.
 *
 * Nothing is kept per browser. The cookie carries its date, signed with a key drawn once and
 * kept in `web/sessions`, beside the token. Drawing another signs every browser out, those
 * of a console already running too: the file is read again whenever it changes. A new
 * password signs everybody out as well, because what is signed includes it.
 *
 * An account's cookie says whose it is, `a<id>.` before the date; the console's own sign-in
 * has no prefix.
 */

import { createHash, createHmac, randomBytes } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"

import { trim } from "@ponos/core"
import { privateDir, sameSecret, writePrivate } from "@ponos/db"

/** Thirty days from the last request, renewed at most once a day. */
export const LIFETIME = 30 * 24 * 3600
export const RENEW_AFTER = 24 * 3600

/**
 * How long the vault stays unlocked while nobody uses it: a password typed is proof that the
 * person is in front of the browser, and each use of the vault carries it that much further.
 */
export const UNLOCKED_FOR = 15 * 60

/** Seconds since the epoch: a cookie outlives the process. */
export type WallClock = () => number
export const wallClock: WallClock = () => Date.now() / 1000

/** The account a cookie names, 0 for the console's own sign-in, and the rest of it. */
function held(cookie: string): { account: number; signed: string } | null {
  if (!cookie.startsWith("a")) return { account: 0, signed: cookie }
  const [, number, signed = ""] = /^a(\d+)\.(.*)$/s.exec(cookie) ?? []
  return Number(number) > 0 ? { account: Number(number), signed } : null
}

function digestOf(cookie: string): string {
  return createHash("sha256").update(cookie).digest("hex")
}

export class Sessions {
  readonly #path: string
  readonly #clock: WallClock
  #cached: { stamp: string; key: string } | undefined
  readonly #proven = new Map<string, number>()

  constructor(state: string, clock = wallClock) {
    this.#path = join(privateDir(join(state, "web")), "sessions")
    this.#clock = clock
  }

  #stamp(): string {
    const { mtimeNs, size } = statSync(this.#path, { bigint: true })
    return `${mtimeNs} ${size}`
  }

  #kept(): { stamp: string; key: string } | undefined {
    try {
      const stamp = this.#stamp()
      if (this.#cached?.stamp === stamp) return this.#cached
      const key = trim(readFileSync(this.#path, "utf8"))
      return key ? { stamp, key } : undefined
    } catch {
      return undefined
    }
  }

  /** The key the sessions are signed with: the one kept, or one drawn now. */
  #key(): string {
    this.#cached = this.#kept() ?? this.#draw()
    return this.#cached.key
  }

  #draw() {
    const key = randomBytes(32).toString("base64url")
    writePrivate(this.#path, `${key}\n`)
    return { stamp: this.#stamp(), key }
  }

  /** Sign every browser out: the sessions given so far are signed by nobody now. */
  revoke(): void {
    this.#cached = this.#draw()
    this.#proven.clear()
  }

  #signature(proof: string, issued: number): string {
    return createHmac("sha256", this.#key()).update(`${proof}\n${issued}`).digest("hex")
  }

  /** A session of the sign-in `proof` stands for, given now. */
  issue(proof: string, account = 0): string {
    const issued = Math.floor(this.#clock())
    const signed = `${issued}.${this.#signature(proof, issued)}`
    return account ? `a${account}.${signed}` : signed
  }

  /**
   * Whose session `cookie` is, and when it was given; null for nobody's. `proofOf` answers
   * null for an account that is not there any more: its browsers are signed out, and only
   * they.
   */
  holder(cookie: string, proofOf: (account: number) => string | null): { account: number; given: number } | null {
    const said = held(cookie)
    const [, stamp, signature] = /^(\d+)\.(.+)$/s.exec(said?.signed ?? "") ?? []
    if (!said || !stamp || !signature) return null
    const proof = proofOf(said.account)
    const given = Number(stamp)
    if (proof === null || !sameSecret(signature, this.#signature(proof, given))) return null
    const age = this.#clock() - given
    return age > LIFETIME || age < -60 ? null : { account: said.account, given }
  }

  /** Whether a session given then is old enough to be given again. */
  ages(given: number): boolean {
    return this.#clock() - given > RENEW_AFTER
  }

  /**
   * The password was typed by whoever holds `cookie`, or the vault used, just now. Kept in
   * memory: the date a cookie carries is no proof, any request renews it.
   */
  prove(cookie: string): void {
    const now = this.#clock()
    for (const [known, at] of this.#proven) if (now - at > UNLOCKED_FOR) this.#proven.delete(known)
    this.#proven.set(digestOf(cookie), now)
  }

  /** The vault closed for that browser: the next write asks for the password. */
  forget(cookie: string): void {
    this.#proven.delete(digestOf(cookie))
  }

  proven(cookie: string): boolean {
    const at = this.#proven.get(digestOf(cookie))
    return at !== undefined && this.#clock() - at <= UNLOCKED_FOR
  }
}
