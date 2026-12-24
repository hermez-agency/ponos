/**
 * What an entry of the vault may be: its name, its fields, its address, who is given it —
 * the rules of `vault_store.py`, without the file.
 */

import { casefold, head, trim } from "@ponos/core"
import { RESERVED_VARIABLES } from "@ponos/core/agent"

/** What `projects` holds for an entry granted to every project, those added later too. */
export const EVERY = "*"

export const ENTRY_KINDS = ["token", "login", "note"] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]

/** `value` for a token or a note, `user` and `password` for a login. */
export type EntryValues = Readonly<Partial<Record<"value" | "user" | "password", string>>>

/**
 * Below this, a value is not masked: replacing every “1234” in a transcript would mask the
 * code rather than the key. So a secret that short is refused.
 */
export const SHORTEST = 6

/** A value shorter than this has no print: four characters of eight are half of it. */
const PRINTED_FROM = 12
const URL_LENGTH = 500
const DESCRIPTION_LENGTH = 500

/** A write the vault will not make, said under the field it is about. */
export class Refused extends Error {
  readonly field: string

  constructor(field: string, message: string) {
    super(message)
    this.field = field
  }
}

export function isEntryKind(kind: string): kind is EntryKind {
  return ENTRY_KINDS.some((known) => known === kind)
}

/** The variables an entry becomes in a session. */
export function variablesOf(name: string, kind: string): string[] {
  return kind === "login" ? [`${name}_USER`, `${name}_PASSWORD`] : [name]
}

/** The variable an entry's address is given in, whatever its kind. */
export function addressVariable(name: string): string {
  return `${name}_URL`
}

/** Every variable an entry may give, its address's included: what no other entry may take. */
function namesOf(name: string, kind: string): string[] {
  return [...variablesOf(name, kind), addressVariable(name)]
}

/** Whether a variable is the runner's own, and never given to a project. */
export function isReserved(variable: string): boolean {
  return RESERVED_VARIABLES.has(variable) || variable.startsWith("PONOS_")
}

/** A name typed as one would say it, made a variable: `umami login` is `UMAMI_LOGIN`. */
export function normalizedName(name: string): string {
  const plain = trim(name)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
  return /^\d/.test(plain) ? `_${plain}` : plain
}

export function checkedName(given: string, kind: string, others: readonly { name: string; kind: string }[]): string {
  const name = normalizedName(given)
  if (!name) throw new Refused("name", "Give the entry a name, in letters or digits: UMAMI, say.")
  const mine = namesOf(name, kind)
  const own = mine.toSorted().find(isReserved)
  if (own) {
    throw new Refused("name", `${own} is Ponos's own and never given to a project: choose another name.`)
  }
  const taken = others.find((other) => namesOf(other.name, other.kind).some((variable) => mine.includes(variable)))
  if (taken) {
    throw new Refused("name", `This name is already given by the entry ${taken.name}: choose another one.`)
  }
  return name
}

function tooShort(field: string): string {
  const what = field === "password" ? "The password" : "The value"
  return (
    `${what} needs at least ${SHORTEST} characters: shorter, Ponos could not ` +
    "mask it in what a session writes."
  )
}

/** The variables of an entry and their values, each secret one long enough to be masked. */
export function checkedValues(name: string, kind: EntryKind, values: EntryValues): Record<string, string> {
  if (kind !== "login") {
    // A key pasted with its newline: kept without. A note keeps its spaces.
    const value = kind === "note" ? (values.value ?? "").replace(/^\n+|\n+$/g, "") : trim(values.value ?? "")
    if (Array.from(value).length < SHORTEST) throw new Refused("value", tooShort("value"))
    return { [name]: value }
  }
  const user = trim(values.user ?? "")
  const password = trim(values.password ?? "")
  if (!user) throw new Refused("user", "Type the user name.")
  if (Array.from(password).length < SHORTEST) throw new Refused("password", tooShort("password"))
  return { [`${name}_USER`]: user, [`${name}_PASSWORD`]: password }
}

/** The end of a value, to tell two apart: nothing for a short one, nor for a note. */
export function printOf(name: string, kind: EntryKind, held: Readonly<Record<string, string>>): string {
  if (kind === "note") return ""
  const value = Array.from(held[kind === "login" ? `${name}_PASSWORD` : name] ?? "")
  return value.length < PRINTED_FROM ? "" : `…${value.slice(-4).join("")}`
}

export function checkedDescription(description: string): string {
  return head(trim(description), DESCRIPTION_LENGTH)
}

export function checkedExpiry(given: string): string {
  const expires = trim(given)
  if (!expires) return ""
  const day = expires.slice(0, 10)
  const read = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(read.getTime()) || read.toISOString().slice(0, 10) !== day) {
    throw new Refused("expires", `${expires} is not a date: write it YYYY-MM-DD.`)
  }
  return day
}

/**
 * The address of the site an entry is for: http(s) and a host, or nothing. A bare host is
 * read as a browser's address bar reads it; any other scheme is refused, since the console
 * makes the address a link.
 */
export function checkedUrl(given: string): string {
  const typed = trim(given)
  if (!typed) return ""
  // `localhost:3000` is a host and its port, not a scheme.
  const url = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(typed) ? typed : `https://${typed}`
  const read = /^https?:\/\/[^/?#\s]+\S*$/i.test(url) && url.length <= URL_LENGTH ? URL.parse(url) : null
  if (!read) throw new Refused("url", `${url} is not the address of a site: it starts with https://.`)
  return url
}

/** The projects an entry is granted to: `[EVERY]` alone when every project is among them. */
export function checkedProjects(projects: readonly string[]): string[] {
  const kept = [...new Set(projects.map((project) => trim(project)).filter(Boolean))]
  if (kept.includes(EVERY)) return [EVERY]
  return kept.toSorted((one, other) => byCodePoint(casefold(one), casefold(other)))
}

/** The order Python sorts text in: by character, where JavaScript's is by UTF-16 unit. */
export function byCodePoint(one: string, other: string): number {
  return Buffer.compare(Buffer.from(one), Buffer.from(other))
}

/** Whether an entry granted to `projects` is given to the sessions of `project`. */
export function grants(projects: readonly string[], project: string): boolean {
  const wanted = casefold(trim(project))
  return wanted !== "" && projects.some((name) => name === EVERY || casefold(name) === wanted)
}
