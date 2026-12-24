/**
 * The access a ticket says it needs, on a line of its own — the reading half of `access.py`.
 *
 * `Accès requis : npm, github, coffre NPM_TOKEN, navigateur hermez`. **Declared, never
 * guessed**: a title that says « npm » is not a ticket that publishes, and inferring the need
 * would block tickets that ask for nothing. A schedule's body hands its line to every
 * occurrence.
 */

import { trim, words } from "./text.ts"

export type AccessKind = "npm" | "github" | "vault" | "browser"

/** One access a ticket's line names: its kind, "" for a word nobody knows, and which one. */
export interface Need {
  kind: AccessKind | ""
  name: string
}

/** Every word a line may name a kind with. */
const NAMED: Readonly<Record<string, AccessKind>> = {
  npm: "npm",
  github: "github",
  gh: "github",
  coffre: "vault",
  vault: "vault",
  navigateur: "browser",
  browser: "browser",
}

const LINE = /^[\s>*_-]*(?:acc[eè]s\s+requis|required\s+access)\s*\**\s*:\s*(.+)$/gim
/** A line quoted in a fenced block is an example of the line, not the ticket's. */
const FENCED = /^\s*```[\s\S]*?^\s*```/gm

/**
 * What the ticket's « Accès requis » lines name, nothing when it has none. A word nobody
 * knows is kept under the kind "": said in the log, and never a reason to hold the ticket.
 */
export function neededAccess(body: string): Need[] {
  const found = new Map<string, Need>()
  for (const [, listed = ""] of body.replace(FENCED, "").matchAll(LINE)) {
    for (const item of listed.split(/[,;]/)) {
      const need = needOf(words(trim(item.replace(/[`*]/g, ""), " .").replaceAll(":", " ")))
      if (need) found.set(`${need.kind} ${need.name}`, need)
    }
  }
  return [...found.values()]
}

function needOf(said: readonly string[]): Need | null {
  const [first, second] = said
  if (first === undefined) return null
  const word = first.toLowerCase()
  const kind = Object.hasOwn(NAMED, word) ? NAMED[word] : undefined
  if (kind === "vault" && second !== undefined) return { kind, name: second }
  if (kind === "browser" && second !== undefined) return { kind, name: (said.at(-1) ?? "").toLowerCase() }
  if (kind === "npm" || kind === "github") return { kind, name: "" }
  return { kind: "", name: said.join(" ") }
}

/** A need as a line spells it. */
export function needTold({ kind, name }: Need): string {
  return trim(`${kind} ${name}`)
}
