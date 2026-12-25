/**
 * Which browser a ticket acts in, as its body says it — the words of `browser.py` and
 * `profiles.py`.
 *
 * Two kinds of line, read apart: `Browser: chrome` chooses between Ponos's own browser and
 * Claude in Chrome, `Navigateur : hermez` names a signed-in profile. A name nobody declared
 * is still a browser asked for: it is never replaced by another.
 */

import type { Kind } from "./board.ts"

/** The MCP server a session drives Ponos's own browser with, and so the prefix of its tools. */
export const BROWSER_SERVER = "ponos-browser"

const NAMED_BROWSER = /^[\s>*_-]*(?:browser|navigateur)\s*:\s*\**\s*(ponos|chrome|claude in chrome)\b/im
/** `Navigateur : hermez`, `Browsers: cardona, hermez`, `Profil : cardona`. */
const NAMED_PROFILES = /^[\s>*_-]*(?:browsers?|navigateurs?|profiles?|profils?)\s*:\s*(.+)$/gim

/** The browser a ticket names in its body, "" for none. */
export function namedBrowser(body: string): "" | "ponos" | "chrome" {
  const [, name] = NAMED_BROWSER.exec(body) ?? []
  if (!name) return ""
  return name.toLowerCase() === "ponos" ? "ponos" : "chrome"
}

/** Whether a line of the body names a profile, declared or not. */
export function asksForProfile(body: string): boolean {
  return body.search(NAMED_PROFILES) >= 0
}

/** The declared profiles a body names, in the order they are declared. */
export function namedProfiles(declared: readonly string[], body: string): string[] {
  const words = [...body.matchAll(NAMED_PROFILES)].flatMap(([, said = ""]) => said.toLowerCase().match(/[a-z0-9_-]+/g) ?? [])
  return declared.filter((name) => words.includes(name))
}

/** The types of ticket that act in a browser without having to say so. */
export function actsInBrowser(kind: Kind | ""): boolean {
  return kind === "external" || kind === "publication"
}
