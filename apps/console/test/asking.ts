/** Asking a console something, and holding its answer to a snapshot. */

import { expect } from "vitest"

import { expectKept } from "./kept.ts"
import { expectShaped } from "./shaped.ts"
import { type Answer, ask, type Asked, HOMES, KNOWN } from "./support.ts"

/** What the connection says of itself, and not the console of its answer. */
const OF_THE_WIRE = ["date", "content-length", "connection", "keep-alive", "transfer-encoding"]

/** What a console draws: it cannot be the same twice. */
const DRAWN: [RegExp, string][] = [
  [/\b(a\d+\.)?\d{10}\.[0-9a-f]{64}\b/g, "SIGNED"],
  [/(code=|"access_token":"|"refresh_token":"|"client_secret":")[\w.-]{20,}/g, "$1DRAWN"],
  [/"client_id":"[^"]+"/g, '"client_id":"DRAWN"'],
  [/"(id|client_id_issued_at)":\d+/g, '"$1":0'],
  [/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[^"]*/g, "MOMENT"],
]

/** A page of the door, as what it says and asks: its words, its fields and the messages of its script. */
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

export type Said = Asked | ((address: string) => Asked)

/** A request and its answer, whole. */
export async function asked(address: string, method: string, path: string, said: Said = {}, drawn = false): Promise<Answer> {
  const answer = await ask(address, method, path, typeof said === "function" ? said(address) : said)
  expectKept(alike(answer, address, drawn), `${method} ${path}`, HOMES, KNOWN)
  expectShaped(method, path, answer)
  return answer
}

export interface Tooled {
  content: { type: string; text: string }[]
  structuredContent?: Record<string, unknown>
  isError: boolean
}

/** A tool of the MCP server, called with a key: what it answers, whole. */
export async function called(address: string, key: string, name: string, args: Record<string, unknown> = {}): Promise<Tooled> {
  const body = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }
  const answer = await ask(address, "POST", "/mcp", { headers: { Authorization: `Bearer ${key}` }, body })
  const { result } = answer.body as { result: Tooled }
  const { content = [], structuredContent, isError } = result
  const text = content.map((one) => one.text).join("")
  if (!isError) expect(JSON.parse(text), name).toEqual(structuredContent)
  const seen = alike({ ...answer, body: { structuredContent, isError, ...(isError && { text }) } }, address, false)
  expectKept(seen, `${name} ${JSON.stringify(args)}`, HOMES, KNOWN)
  return result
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

/** A session, under the cookie of its port. */
export function holding(cookie: string, body?: unknown) {
  return (address: string): Asked => ({
    headers: { Cookie: `ponos_token_${new URL(address).port}=${cookie}` },
    ...(body !== undefined && { body }),
  })
}
