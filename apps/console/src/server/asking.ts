/**
 * Who sent one request, and with what: the questions the guard asks of it — the `Asking` of
 * `web/app.py`.
 */

import { hostname } from "node:os"

import { trim, understood } from "@ponos/core"
import { interfaceLanguage, tailscale } from "@ponos/core/agent"
import { type Account, accountProof, ownerAccount, type Role, roleMay, sameSecret } from "@ponos/db"

import { addressOf, relayedBy } from "./attempts.ts"
import type { PonosConsole } from "./console.ts"
import { isPrivate } from "./machine/networks.ts"
import { languageOf, type PageLanguage } from "./pages.ts"
import { LIFETIME } from "./sessions.ts"
import { COOKIE, FORWARDED, LOOPBACK } from "./way-in.ts"

/** How long the token's cookie is kept. A sign-in's is `LIFETIME`. */
const TOKEN_COOKIE_AGE = 31_536_000

function isLocal(address: string): boolean {
  return address === "::1" || address.startsWith("127.") || address.startsWith("::ffff:127.")
}

/** The host a `Host` header names, without its port. */
function hostOf(header: string): string {
  return header.replace(/:[^:]*$/, "").replace(/^\[+|\]+$/g, "")
}

function urlOf(text: string): URL | null {
  return URL.canParse(text) ? new URL(text) : null
}

export class Asking {
  readonly console: PonosConsole
  readonly headers: Headers
  readonly url: URL
  /** The peer's address, before anything a proxy says. */
  readonly peer: string

  /** Who signed in, when it was a person rather than the token. */
  account: Account | null = null
  /** The token or a sign-in came with it: what `/api/setup` tells the page. */
  signedIn = false
  /** How long this address has to wait, when it got the door wrong too often. */
  throttled = 0
  /** The cookie given again with the answer: a session a day old, or one under the name of before. */
  renewed = ""

  constructor(console: PonosConsole, request: Request, peer: string) {
    this.console = console
    this.headers = request.headers
    this.url = new URL(request.url)
    this.peer = peer
  }

  header(name: string): string {
    return this.headers.get(name) ?? ""
  }

  /**
   * The `Host` header names the address this console is served on. Without this, any page
   * could point a domain of its own at 127.0.0.1 and talk to the console as the console.
   * A wider bind was asked for on purpose, and is reached under names nobody can list here:
   * the token is the guard there.
   */
  hostIsOurs(): boolean {
    const { web } = this.console.config
    const { host: bound } = this.console.bound
    if (!LOOPBACK.includes(web.host) || !LOOPBACK.includes(bound)) return true
    // `tailscale serve` relays to loopback and keeps the name it was reached under.
    const reached = urlOf(web.url)?.hostname ?? ""
    return ["127.0.0.1", "::1", "localhost", bound, web.host, reached, hostname()].includes(hostOf(this.header("Host")))
  }

  /** A request that came through Funnel reaches the MCP's doors only. */
  funnelAllows(route: string): boolean {
    return !this.throughFunnel() || tailscale.funnelAllowed(route)
  }

  /** It came by the public Internet, whatever address it says. */
  throughFunnel(): boolean {
    return this.header(tailscale.FUNNEL_HEADER) !== ""
  }

  /** Not somebody at this machine: another address, or through a proxy. */
  outside(): boolean {
    return !isLocal(this.peer) || FORWARDED.some((name) => this.header(name))
  }

  /** The browser reached the proxy in front of this console over HTTPS. */
  secure(): boolean {
    return trim(this.header("X-Forwarded-Proto").split(",")[0] ?? "").toLowerCase() === "https"
  }

  /** The `Set-Cookie` of a way in: the token's, or a sign-in's session. */
  cookie(value: string, age = TOKEN_COOKIE_AGE): string {
    const secure = this.secure() ? "; Secure" : ""
    return `${this.console.cookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`
  }

  sessionCookie(session: string): string {
    return this.cookie(session, LIFETIME)
  }

  /** The address it comes from, whole: checked against networks, where the attempts are counted. */
  address(): string {
    return relayedBy(this.peer, this.header("X-Forwarded-For"), this.console.config.web.trusted_proxies)
  }

  /**
   * From this machine, the tailnet, or a network `[machine] networks` names — never through
   * Funnel, whose peer is this machine's own `tailscaled`.
   */
  isPrivate(): boolean {
    return !this.throughFunnel() && isPrivate(this.address(), this.console.config.machine.networks)
  }

  /** Who it is, as the machine's journal writes it down. */
  who(): string {
    if (!this.account) return "token"
    const { email, id, name } = this.account
    return email || name || `account ${id}`
  }

  /** Who the attempts are counted against. */
  knocker(): string {
    return addressOf(this.peer, this.header("X-Forwarded-For"), this.console.config.web.trusted_proxies)
  }

  /**
   * The page that sent this is the console, as far as the browser says: the second lock on
   * every write. A script outside a browser sends no `Origin`, and carries the token anyway.
   */
  sameOrigin(): boolean {
    const origin = this.headers.get("Origin")
    if (origin === null) return true
    const host = this.header("Host")
    // A proxy may hand the request on under another `Host`: `web.url` names the console's too.
    return [`http://${host}`, `https://${host}`, urlOf(this.console.config.web.url)?.origin].includes(origin)
  }

  /** The request carries a token of its own, rather than the console's cookie. */
  explicit(): boolean {
    return /^bearer /i.test(this.header("Authorization")) || Boolean(this.header("X-Token"))
  }

  /** What came as a way in, and whether it was a cookie under the name of before. */
  presented(): { offered: string; moved: boolean } {
    const authorization = this.header("Authorization")
    if (/^bearer /i.test(authorization)) return { offered: trim(authorization.slice(7)), moved: false }
    if (this.header("X-Token")) return { offered: trim(this.header("X-Token")), moved: false }
    const cookies = new Map(
      this.header("Cookie")
        .split(";")
        .map((one) => [trim(one.split("=", 1)[0] ?? ""), trim(one.slice(one.indexOf("=") + 1)).replace(/^"(.*)"$/, "$1")]),
    )
    const own = cookies.get(this.console.cookie)
    return own === undefined ? { offered: cookies.get(COOKIE) ?? "", moved: cookies.has(COOKIE) } : { offered: own, moved: false }
  }

  /**
   * The token, or the cookie a sign-in left; `typed` is the token of the address.
   *
   * A token typed into the address or set in a header is an attempt, and counted; the cookie
   * is what this console gave, and a stale one is no guess. While the address waits, an
   * attempt is not even looked at.
   */
  authorised(typed = ""): boolean {
    this.renewed = ""
    const { offered, moved } = typed ? { offered: typed, moved: false } : this.presented()
    if (!offered) return false
    const { attempts, token } = this.console
    const attempt = Boolean(typed) || this.explicit()
    if (attempt) {
      this.throttled = attempts.waiting(this.knocker())
      if (this.throttled) return false
    }
    this.account = null
    if (sameSecret(offered, token)) {
      if (moved) this.renewed = this.cookie(offered)
      return true
    }
    if (this.#holds(offered, moved)) return true
    if (attempt) attempts.failed(this.knocker())
    return false
  }

  /** The session of the console's own sign-in, or of an account still there. */
  #holds(offered: string, moved: boolean): boolean {
    const { sessions, entry, accounts, token } = this.console
    const people = new Map<number, Account>()
    const proofOf = (id: number): string | null => {
      if (id === 0) return entry?.proof ?? null
      const account = accounts.find(id)
      if (!account) return null
      people.set(id, account)
      return accountProof(account, token)
    }
    const held = sessions.holder(offered, proofOf)
    if (!held) return false
    this.account = people.get(held.account) ?? ownerAccount(entry?.email ?? "")
    if (moved || sessions.ages(held.given)) {
      this.renewed = this.sessionCookie(sessions.issue(proofOf(held.account) ?? "", held.account))
    }
    return true
  }

  /** What this request may do: its account's role. The token is the machine's own. */
  get role(): string {
    return this.account?.role ?? "admin"
  }

  may(needed: Role): boolean {
    return roleMay(this.role, needed)
  }

  /**
   * The address this console is reached at, as the client reached it: the metadata a client
   * reads has to name the one it used. `web.url` when it is set and the request did not come
   * by loopback: that is for a proxy or a tunnel that says nothing of HTTPS.
   */
  base(): string {
    const host = trim(this.header("X-Forwarded-Host").split(",")[0] ?? "") || trim(this.header("Host"))
    const { url } = this.console.config.web
    if (url && !LOOPBACK.includes(hostOf(host))) return url
    const { bound } = this.console
    return `${this.secure() ? "https" : "http"}://${host || `${bound.host}:${bound.port}`}`
  }

  /** The language the configuration opens the console in, null when it says none. */
  configured(): PageLanguage | null {
    const asked = interfaceLanguage(this.console.config.runner)
    return asked ? understood(asked) : null
  }

  /** The language these pages are written in: the file's, else the browser's. */
  language(): PageLanguage {
    return this.configured() ?? languageOf(this.header("Accept-Language"))
  }
}
