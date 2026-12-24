/**
 * The keys of the MCP server: how a client learns where to get one, the consent that is
 * worth one, and what a request without one is told — the OAuth doors of `web/app.py`.
 */

import { AUTH_METHODS, type Form, type Grant, isDatabaseFailure, OAuthError, sameSecret, SCOPES, sentBack } from "@ponos/db"

import { bodyOf, type Call, html, NotThere, redirect, refused, waited } from "./answers.ts"
import { consentPage, consentRefused, filled, words } from "./pages.ts"
import { pagePolicy } from "./policy.ts"
import { opens } from "./way-in.ts"

/** Where a client learns how to get a key: RFC 9728, then RFC 8414. */
export function discovery(route: string, base: string) {
  if (route.startsWith("oauth-protected-resource")) {
    return {
      resource: `${base}/mcp`,
      resource_name: "Ponos",
      authorization_servers: [base],
      scopes_supported: SCOPES,
      bearer_methods_supported: ["header"],
    }
  }
  if (route.startsWith("oauth-authorization-server") || route.startsWith("openid-configuration")) {
    return {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      scopes_supported: SCOPES,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: AUTH_METHODS,
      authorization_response_iss_parameter_supported: true,
    }
  }
  throw new NotThere(`no such route: /.well-known/${route}`)
}

/**
 * The key a request to the MCP server carries, or the 401 that says where to get one: it is
 * what makes a client offer to connect, with no key as with one expired or taken back.
 */
export function granted({ console, asking }: Call): Grant | Response {
  const header = asking.header("Authorization")
  const presented = /^bearer /i.test(header) ? header.slice(7).trim() : ""
  let grant: Grant | null
  try {
    grant = console.oauth.check(presented)
  } catch (error) {
    if (!isDatabaseFailure(error)) throw error
    return refused(500, "the keys cannot be read")
  }
  if (grant) return grant
  const metadata = `${asking.base()}/.well-known/oauth-protected-resource/mcp`
  const answer = refused(401, "a token for this server is needed")
  const invalid = presented ? ', error="invalid_token"' : ""
  answer.headers.set("WWW-Authenticate", `Bearer resource_metadata="${metadata}"${invalid}`)
  return answer
}

/** A form, as OAuth posts one, or JSON, which some clients send instead; null for one too large. */
export async function formOf(request: Request): Promise<Form | null> {
  const body = await bodyOf(request)
  if (body === null) return null
  const type = (request.headers.get("Content-Type") ?? "").split(";")[0]?.trim()
  if (type !== "application/json") return Object.fromEntries(new URLSearchParams(body))
  try {
    const said: unknown = JSON.parse(body || "{}")
    if (typeof said !== "object" || said === null || Array.isArray(said)) return {}
    return Object.fromEntries(Object.entries(said).map(([name, value]) => [name, String(value)]))
  } catch {
    return {}
  }
}

/** Where a client goes once the page is answered: 302, as RFC 6749 has it. */
function back(redirectUri: string, values: Form): Response {
  return redirect(302, sentBack(redirectUri, values))
}

/** A key for the MCP server is the console's to give, not a member's. */
function alreadyIn({ asking }: Call): boolean {
  return asking.authorised() && asking.may("admin")
}

/** The consent page: which client, asking for what — and, signed out, who you are. */
export function authorisation(call: Call, params: Form, said = "", status = 200): Response {
  const { console, asking } = call
  const language = asking.language()
  if (console.claimable) return html(consentRefused(language, "This console has not been set up yet."), 403)
  try {
    const asked = console.oauth.asked(params)
    const known = console.oauth.consented(asked.client.id)
    const door = console.entry ? "password" : "token"
    const page = consentPage(language, { asked, params, needs: alreadyIn(call) ? "" : door, known, said })
    return html(page, status, {
      "Content-Security-Policy": pagePolicy(page, { leaves: true }),
      // The client that opened this page waits for its answer, in the window it opened.
      "Cross-Origin-Opener-Policy": "unsafe-none",
    })
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error
    const { redirect: where, state } = error
    if (!where) return html(consentRefused(language, error.message), 400)
    return back(where, { error: error.error, error_description: error.message, state, iss: asking.base() })
  }
}

/** The credentials typed on the consent page: the sign-in's, or the token. */
function proven({ console }: Call, form: Form): boolean {
  if (console.entry) return opens(console.entry, form["email"] ?? "", form["password"] ?? "")
  const offered = (form["token"] ?? "").trim()
  return offered !== "" && sameSecret(offered, console.token)
}

/**
 * The consent page, answered: a code back to the client, or a refusal. Posted by that page
 * and by nothing else: its `Origin` is checked, and the cookie is `SameSite=Strict`, so a
 * page elsewhere posting this form arrives signed out, and has to know the password.
 */
export function consent(call: Call, form: Form): Response {
  const { console, asking } = call
  if (!asking.sameOrigin()) return refused(403, "this request did not come from the console")
  if (console.claimable) return refused(403, "this console has not been set up yet")
  const asked = quietlyAsked(call, form)
  if (!asked) return authorisation(call, form)
  const { redirectUri, state } = asked
  const iss = asking.base()
  if (form["decision"] !== "allow") return back(redirectUri, { error: "access_denied", state, iss })
  if (!alreadyIn(call)) {
    const say = words(asking.language())
    const knocker = asking.knocker()
    const wait = console.attempts.admit(knocker)
    if (wait) {
      const later = say("too many attempts — try again in {seconds} s")
      return authorisation(call, form, filled(later, { seconds: String(waited(wait)) }), 429)
    }
    if (!proven(call, form)) {
      return authorisation(call, form, say(console.entry ? "wrong email or password" : "wrong token"), 401)
    }
    console.attempts.forgive(knocker)
  }
  const scopes = form["write"] ? asked.scopes : asked.scopes.filter((scope) => scope === "read")
  return back(redirectUri, { code: console.oauth.code(asked, scopes), state, iss })
}

function quietlyAsked({ console }: Call, form: Form) {
  try {
    return console.oauth.asked(form)
  } catch (error) {
    if (error instanceof OAuthError) return null
    throw error
  }
}

/** The client's id and secret in an `Authorization: Basic`, null when it sends none. */
export function basicOf(header: string): [string, string] | null {
  if (!/^basic /i.test(header)) return null
  const pair = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(header.slice(6).trim(), "base64"))
  const colon = pair.indexOf(":")
  const [id, secret] = colon < 0 ? [pair, ""] : [pair.slice(0, colon), pair.slice(colon + 1)]
  return [decodeURIComponent(id), decodeURIComponent(secret)]
}
