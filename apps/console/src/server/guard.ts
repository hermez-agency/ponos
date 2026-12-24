/**
 * The door every request goes through before it reaches a route — the `Guard` of
 * `web/app.py`.
 *
 * In front of the whole application, the built files included: a route is behind it by being
 * a route, and nothing has to remember to ask. A role is enforced here too: who a request
 * comes from is known here, and so is the route.
 *
 * **The router reads the address the guard read.** A path is decoded once, here, and handed
 * on spelled one way; one that could be read two ways — a doubled slash, a dot segment
 * behind an escape — goes nowhere. Otherwise `//api/accounts` would be a reader's address
 * to one and an admin's to the other.
 */

import type { Role } from "@ponos/db"
import { HOOK_ROUTE, maskedPath, resolveTicket } from "@ponos/db"

import { html, redirect, refused, tooMany } from "./answers.ts"
import { Asking } from "./asking.ts"
import type { PonosConsole } from "./console.ts"
import { attribute, gatePage, signInPage, words } from "./pages.ts"
import { type Marks, marked } from "./marks.ts"
import { DRESS, HSTS, pagePolicy } from "./policy.ts"
import { stepsPending } from "./setup.ts"
import { GUARD_HEADER, landing, tokenPath } from "./way-in.ts"

/** The doors that carry keys of their own, or none. */
const OPEN_READS = [
  "/healthz",
  "/mcp",
  "/oauth/authorize",
  "/invite",
  // GitHub's two ways back, which come from its site and so without the cookie. The routes are to
  // be ported: each will check the state its trip left with.
  "/api/github/manifest/callback",
  "/api/github/installed",
  // What makes the console installable, which the browser fetches for itself: no secret in them.
  "/sw.js",
  "/static/manifest.webmanifest",
  "/static/offline.html",
]
const OPEN_WRITES = ["/mcp", "/oauth/register", "/oauth/token", "/oauth/authorize"]

/** The writes that produce a way in, and so cannot ask for one first. */
const OPENINGS = ["/api/login", "/api/invite", "/api/setup"]

/** What changes how the console runs, rather than the work it does — and the reads that are the same pages. */
const ADMIN_WRITES = [
  "/api/settings",
  "/api/setup/",
  "/api/github/",
  "/api/accounts",
  "/api/invitations",
  "/api/update",
  "/api/health/fix",
  "/api/mcp/",
  "/api/disk/clean",
  "/api/ideas/schedule",
  "/api/vault",
  "/api/browser",
  "/api/memories/options",
  "/api/export",
  "/api/import",
  "/api/machine",
]
const ADMIN_READS = [
  "/api/accounts",
  "/api/invitations",
  "/api/settings/folder",
  "/api/setup/",
  "/api/vault",
  "/api/browser",
  "/api/machine",
]
const PROJECT_OWN = /^\/api\/projects\/[0-9a-fA-F-]{32,36}\/(settings|delete)$/

/** The writes a reader makes all the same: they change nothing but what this browser has seen. */
const READER_WRITES = [
  "/api/notifications/read",
  "/api/refresh",
  "/api/push/subscribe",
  "/api/push/unsubscribe",
  "/api/push/test",
]

/** The role a request to `route` asks for. */
export function needed(method: string, route: string): Role {
  const within = (prefixes: readonly string[]) => prefixes.some((prefix) => route.startsWith(prefix))
  if (method === "GET") return within(ADMIN_READS) ? "admin" : "reader"
  if (READER_WRITES.includes(route)) return "reader"
  return within(ADMIN_WRITES) || PROJECT_OWN.test(route) ? "admin" : "member"
}

/** The names somebody types for a view, in either language, and where the view is. */
const READABLE: Readonly<Record<string, readonly string[]>> = {
  "tickets/list": ["/tickets", "/board", "/tableau"],
  "projects/list": ["/projets", "/projects"],
  "goals/list": ["/objectifs", "/goals"],
  "ideas/list": ["/idees", "/idées", "/ideas"],
  "schedules/list": ["/recurrences", "/récurrences", "/schedules"],
  "sessions/list": ["/conversations", "/sessions"],
  "settings/read/config": ["/reglages", "/réglages", "/settings"],
}

/** The address Ponos writes for a ticket, in a notification or a pull request, read back. */
const TICKET_ADDRESS = /^\/tickets\/([0-9a-fA-F-]{8,36}|[A-Za-z][A-Za-z0-9]*-[0-9]+)$/

/** Where an address no route serves leads somebody who typed it, "" for nowhere. */
function moved(console: PonosConsole, route: string): string {
  const view = Object.keys(READABLE).find((one) => READABLE[one]?.includes(route.toLowerCase()))
  if (view) return `/?view=console/${view}`
  const [, reference] = TICKET_ADDRESS.exec(route) ?? []
  if (!reference) return ""
  const id = resolveTicket(console.board, reference)?.id ?? reference.replaceAll("-", "").toLowerCase()
  return `/?view=console/tickets/read/${id}`
}

/** The path as the routes know it: decoded, and without a slash at its end. */
function routeOf(url: URL): string {
  const bytes = url.pathname.replace(/%(?![0-9a-fA-F]{2})/g, "%25")
  try {
    return decodeURIComponent(bytes).replace(/\/+$/, "") || "/"
  } catch {
    return "" // not UTF-8: no address of ours
  }
}

/** The address the router is handed for `route`, null for one it could read otherwise. */
function addressFor(route: string, { origin, search }: URL): URL | null {
  if (!route || route.includes("//")) return null
  const spelled = new URL(route.split("/").map(encodeURIComponent).join("/"), origin)
  if (routeOf(spelled) !== route) return null
  spelled.search = search
  return spelled
}

/** What draws a page or serves a route, once the guard let a request through. */
export type Next = (request: Request, asking: Asking) => Response | Promise<Response>

export class Guard {
  readonly #console: PonosConsole
  readonly #next: Next

  constructor(console: PonosConsole, next: Next) {
    this.#console = console
    this.#next = next
  }

  async answer(request: Request, peer: string): Promise<Response> {
    const asking = new Asking(this.#console, request, peer)
    const head = request.method === "HEAD"
    const method = head ? "GET" : request.method
    const route = routeOf(asking.url)
    let response = this.#refused(method, route, asking)
    // Its body left unread: the connection is not one to read the next request from.
    if (response && method !== "GET") response.headers.set("Connection", "close")
    response ??= await this.#through(request, method, route, asking)
    this.#note(method, route, response.status)
    return this.#dressed(response, asking, head)
  }

  /** What answers in the route's place, or null, and the route answers. */
  #refused(method: string, route: string, asking: Asking): Response | null {
    const reading = method === "GET"
    if (!asking.hostIsOurs()) return refused(403, "this console is not served under that name")
    if (!asking.funnelAllows(route)) return refused(404, "no such route")
    // The icons too: a phone fetches the installed app's without the cookie.
    const open = OPEN_READS.includes(route) || /^\/(\.well-known|static\/pwa)\//.test(route)
    if (reading && open) return null
    if (!reading && (OPEN_WRITES.includes(route) || route.startsWith(`${HOOK_ROUTE}/`))) return null
    const typed = asking.url.searchParams.getAll("token").at(-1) ?? ""
    if (reading || !OPENINGS.includes(route)) {
      asking.signedIn = asking.authorised(typed)
      if (!asking.signedIn) {
        if (asking.throttled) return tooMany(asking.throttled)
        return reading ? this.#unauthorised(route, asking, typed) : refused(401, "token missing or wrong")
      }
      if (!asking.may(needed(method, route))) return refused(403, `a ${asking.role} of this console may not do that`)
    }
    if (reading) {
      // The token arrived in the URL: into a cookie, and out of the address bar.
      if (typed && route === "/") return redirect(303, landing(asking.url.search), asking.cookie(typed))
      // The bare address of a fresh container leads to its first steps, rather than to an empty board.
      return route === "/" && !asking.url.search && stepsPending(this.#console) ? redirect(303, "/setup") : null
    }
    // A cookie alone is not consent: a page open elsewhere can post a form to this port with
    // the cookie attached, but cannot set a header of its own. The origin is the second lock.
    const ours = asking.header(GUARD_HEADER) === "1" && asking.sameOrigin()
    return ours ? null : refused(403, "this request did not come from the console")
  }

  #unauthorised(route: string, asking: Asking, typed: string): Response | null {
    // An unclaimed console is drawn by the bundle, which is no secret: the same files for everybody.
    const claim = this.#console.claimable
    // `/setup` too: the steps write themselves there, and a reload comes back to the one left.
    if (claim && (["/", "/setup", "/api/setup"].includes(route) || route.startsWith("/static/"))) return null
    if (route.startsWith("/api/") || route === "/openapi.json") return refused(401, "token missing or wrong")
    if (claim) return redirect(303, "/")
    const language = asking.language()
    if (this.#console.entry || this.#console.accounts.shared()) return html(signInPage(language), 401)
    return html(gatePage(language, this.#whereabouts(asking), whyNot(asking, typed)), 401)
  }

  /** Where this console's token can be read, on this machine, as HTML. */
  #whereabouts(asking: Asking): string {
    const { config, configFile, state } = this.#console
    if (!config.web.token) return `<code>${attribute(tokenPath(state))}</code>`
    const say = words(asking.language())
    return configFile.keptSecrets()["PONOS_WEB_TOKEN"]?.trim()
      ? say("<code>PONOS_WEB_TOKEN</code> of Ponos's vault")
      : say("the <code>PONOS_WEB_TOKEN</code> environment variable")
  }

  async #through(request: Request, method: string, route: string, asking: Asking): Promise<Response> {
    const address = addressFor(route, asking.url)
    const missing = () => refused(404, `no such route: ${route}`)
    if (!address) return missing()
    const { headers, body } = request
    const init = method === "GET" ? { method, headers } : { method, headers, body, duplex: "half" as const }
    const response = await this.#next(new Request(address, init), asking)
    if (!response.headers.get("Content-Type")?.startsWith("text/html")) return response
    if (response.status !== 404) return this.#page(response, asking, this.#stepsAt(route))
    // No route: a client of the API is told so, and a browser is taken where the name leads.
    const browsing = method === "GET" && !/^\/(api|static|\.well-known)\//.test(route)
    if (!browsing || !asking.header("Accept").includes("text/html")) return missing()
    const elsewhere = moved(this.#console, route)
    return elsewhere ? redirect(303, elsewhere) : this.#page(response, asking, { missing: true })
  }

  /** What is drawn at this address in the console's place: the first connection, or its steps. */
  #stepsAt(route: string): Marks {
    if (this.#console.claimable) return { setup: "claim" }
    return route === "/setup" ? { setup: "steps" } : {}
  }

  /** A page Start drew, whole: marked for who asked, its policy hashed from the scripts it carries. */
  async #page(response: Response, asking: Asking, marks: Marks): Promise<Response> {
    if (response.headers.has("Content-Security-Policy")) return response
    const page = marked(await response.text(), { role: asking.role, language: asking.configured(), ...marks })
    const headers = new Headers(response.headers)
    headers.set("Content-Security-Policy", pagePolicy(page, { github: this.#console.github }))
    headers.delete("Content-Length")
    return new Response(page, { status: response.status, headers })
  }

  #dressed(response: Response, asking: Asking, head: boolean): Response {
    const headers = new Headers(response.headers)
    for (const [name, value] of Object.entries(DRESS)) if (!headers.has(name)) headers.set(name, value)
    if (asking.secure()) headers.set("Strict-Transport-Security", HSTS)
    if (asking.renewed && !headers.has("Set-Cookie")) headers.set("Set-Cookie", asking.renewed)
    return new Response(head ? null : response.body, { status: response.status, headers })
  }

  /** A request that went wrong, into the journal, without its query: `?token=…` is how a console is opened. */
  #note(method: string, route: string, status: number): void {
    if (status < 400) return
    // Decoded, an address may hold a line of its own: one request, one line.
    const said = maskedPath(route).replace(/\p{Cc}/gu, (one) => encodeURIComponent(one))
    this.#console.journal(`${method} ${said} → ${status}`)
  }
}

/**
 * Why the token that came with this request did not open the door, if one did. A cookie is
 * scoped by host and not by port: another console here may have replaced this one's.
 */
function whyNot(asking: Asking, typed: string): string {
  const say = words(asking.language())
  if (typed) return say("wrong token")
  if (!asking.presented().offered) return ""
  return say(
    "The token this browser kept is not this console's: another console at this address may have replaced it.",
  )
}
