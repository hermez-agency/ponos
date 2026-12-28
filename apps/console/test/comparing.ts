/** Asking the installed console and the rewritten one the same thing, and expecting the same answer. */

import { expect } from "vitest"

import { expectKept } from "./kept.ts"
import { expectShaped } from "./shaped.ts"
import { type Answer, ask, type Asked, builtConsole, type Home, KNOWN, pythonConsole } from "./support.ts"

/** What the connection says of itself, and not the console of its answer. */
const OF_THE_WIRE = ["date", "content-length", "connection", "keep-alive", "transfer-encoding"]

/** What each console draws for itself: it cannot be the same twice. */
const DRAWN: [RegExp, string][] = [
  [/\b(a\d+\.)?\d{10}\.[0-9a-f]{64}\b/g, "SIGNED"],
  [/(code=|"access_token":"|"refresh_token":"|"client_secret":")[\w.-]{20,}/g, "$1DRAWN"],
  [/"client_id":"[^"]+"/g, '"client_id":"DRAWN"'],
  [/"(id|client_id_issued_at)":\d+/g, '"$1":0'],
  [/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[^"]*/g, "MOMENT"],
]

/**
 * A page of the door, as what it says and asks: the two are dressed apart since the robot came
 * to this one's (PON-897). Its words, its fields and the messages of its script stay the same.
 */
function undressed({ status, headers: given, body }: Answer): Answer {
  // `door.test.ts` holds the hashes to the page they come with; a HEAD has them and no page.
  const policy = given["content-security-policy"]?.replace(/ 'sha256-[^']+'/g, "")
  const headers = { ...given, ...(policy && { "content-security-policy": policy }) }
  const answer = { status, headers, body }
  if (typeof body !== "string" || !body.includes("· Ponos</title>") || !body.includes("<form")) return answer
  const all = (pattern: RegExp, text = body) => Array.from(text.matchAll(pattern), ([found]) => found)
  const page = {
    language: all(/<html[^>]*>/g),
    fields: all(/<(form|input|button)\b[^>]*>/g),
    messages: all(/^const [A-Z_]+ = .*$/gm),
    alerts: all(/role="alert"/g).length,
    // Sorted: what went wrong is said above the button here, and under it there.
    words: body.replace(/<(style|script)\b.*?<\/\1>/gs, "").split(/<[^>]*>/).map((one) => one.trim()).filter(Boolean).toSorted(),
  }
  return { ...answer, body: page }
}

/** An answer without the port it came from; `drawn`, without what was drawn for it either. */
export function alike(answer: Answer, address: string, drawn: boolean): Answer {
  const { status, headers, body } = undressed(answer)
  const { port } = new URL(address)
  const kept = Object.entries(headers).filter(([name]) => !OF_THE_WIRE.includes(name))
  const said = JSON.stringify({ status, headers: Object.fromEntries(kept), body })
    .replaceAll(`127.0.0.1:${port}`, "HERE")
    .replaceAll(`127.0.0.1%3A${port}`, "HERE")
    .replaceAll(`ponos_token_${port}`, "COOKIE")
  return JSON.parse(drawn ? DRAWN.reduce((text, [found, instead]) => text.replace(found, instead), said) : said)
}

/** The two consoles, and what one is asked and the other as well. */
export interface Pair {
  python: string
  built: string
}
export type Said = Asked | ((address: string) => Asked)

export async function pair(at: Home, code = ""): Promise<Pair> {
  const [python, built] = await Promise.all([pythonConsole(at, code), builtConsole(at)])
  return { python, built }
}

/** The same request to both; the Python's answer is the one expected. Both answers, whole. */
export async function both({ python, built }: Pair, method: string, path: string, said: Said = {}, drawn = false) {
  const asked = (address: string) => ask(address, method, path, typeof said === "function" ? said(address) : said)
  const [theirs, ours] = await Promise.all([asked(python), asked(built)])
  expect(alike(ours, built, drawn), `${method} ${path}`).toEqual(alike(theirs, python, drawn))
  expectKept(alike(ours, built, drawn), `${method} ${path}`, [], KNOWN)
  expectShaped(method, path, ours)
  return { python: theirs, built: ours }
}

export interface Tooled {
  content: { type: string; text: string }[]
  structuredContent?: Record<string, unknown>
  isError: boolean
}

/**
 * A tool of the MCP server, called with a key: what it answers, whole. Its text is the JSON
 * of its data, and compared as what it says: the Python writes `1.0` where Node writes `1`.
 */
export async function called({ python, built }: Pair, key: string, name: string, args: Record<string, unknown> = {}): Promise<Tooled> {
  const asked = async (address: string) => {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }
    const answer = await ask(address, "POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body })
    const { content = [], structuredContent, isError } = (answer.body as { result: Tooled }).result
    const text = content.map((one) => one.text).join("")
    if (!isError) expect(JSON.parse(text), name).toEqual(structuredContent)
    return { seen: alike({ ...answer, body: { structuredContent, isError, ...(isError && { text }) } }, address, false), answer }
  }
  const [theirs, ours] = await Promise.all([asked(python), asked(built)])
  expect(ours.seen, `${name} ${JSON.stringify(args)}`).toEqual(theirs.seen)
  expectKept(ours.seen, `${name} ${JSON.stringify(args)}`, [], KNOWN)
  return (ours.answer.body as { result: Tooled }).result
}

/** An address of its own for every guess: the wait after a wrong one is another case's. */
let callers = 0
export function from() {
  callers += 1
  return { "X-Forwarded-For": `203.0.113.${callers}` }
}

export function form(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString()
}

export function session({ headers }: Answer): string {
  return headers["set-cookie"]?.split(";")[0]?.split("=")[1] ?? ""
}

/** The same session to each, under the cookie of its port. */
export function holding(cookie: string, body?: unknown) {
  return (address: string): Asked => ({
    headers: { Cookie: `ponos_token_${new URL(address).port}=${cookie}` },
    ...(body !== undefined && { body }),
  })
}
