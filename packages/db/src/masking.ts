/**
 * The keys this process knows, replaced wherever it writes — the masking of `vault.py`.
 *
 * A session handed a token may still print it, and what it prints travels into its
 * transcript, its ticket, the console and the phone. Masked by value rather than by name:
 * what leaks is never `$NPM_TOKEN`, it is what it expands to. And masked whoever read it: a
 * session may print a key it was not given, so every value the vault holds is replaced too,
 * read again each time its file changes.
 */

import { readFileSync } from "node:fs"

import { writePrivate } from "./disk.ts"
import { SHORTEST } from "./vault-entry.ts"

/** What a value is replaced with. */
export const VAULT_MASK = "••••"

/** What the masking watches: every secret value, and what changes when they do. */
export interface Watched {
  stamp: () => string | null
  values: () => string[]
}

/** As a JSON string writes it, with and without its accents escaped as the Python does. */
function spellings(value: string): string[] {
  const json = JSON.stringify(value).slice(1, -1)
  const escaped = json.replace(/[\u007f-\uffff]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`)
  return [value, json, escaped]
}

export class Masking {
  readonly #watched: Watched
  readonly #known = new Set<string>()
  #stored: string[] = []
  #from: string | null = null
  #forms: string[] = []

  constructor(watched: Watched) {
    this.#watched = watched
  }

  #spell(): void {
    const every = new Set([...this.#known, ...this.#stored].flatMap(spellings))
    // Longest first, so that a secret that contains another is masked whole.
    this.#forms = [...every].toSorted((one, other) => other.length - one.length)
  }

  /** Mask this value from now on. */
  remember(value: string): void {
    if (value.length < SHORTEST || this.#known.has(value)) return
    this.#known.add(value)
    this.#spell()
  }

  /** A key that opens nothing any more: a daemon that lends one to every session would look for them all for ever. */
  forget(value: string): void {
    if (this.#known.delete(value)) this.#spell()
  }

  /**
   * Read the vault again when it has changed. Never a reason for a write to fail: one that
   * cannot be opened masks what it masked before, until its file changes again.
   */
  #refresh(): void {
    if (this.#watched.stamp() === this.#from) return
    try {
      this.#stored = this.#watched.values().filter((value) => value.length >= SHORTEST)
    } catch {
      // What masks a line never stops it from being written.
    }
    // Stamped after: opening the file may have written to it.
    this.#from = this.#watched.stamp()
    this.#spell()
  }

  /** Every form looked for: what a session's own process is handed to mask with. */
  forms(): readonly string[] {
    this.#refresh()
    return this.#forms
  }

  readonly mask = (text: string): string => {
    this.#refresh()
    return this.#replaced(text)
  }

  #replaced(text: string): string {
    return this.#forms.reduce((masked, form) => masked.replaceAll(form, VAULT_MASK), text)
  }

  /** The same, through a JSON-shaped value. */
  masked(value: unknown): unknown {
    this.#refresh()
    return this.#forms.length > 0 ? this.#walked(value) : value
  }

  #walked(value: unknown): unknown {
    if (typeof value === "string") return this.#replaced(value)
    if (Array.isArray(value)) return value.map((item) => this.#walked(item))
    if (typeof value !== "object" || value === null) return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.#walked(item)]))
  }

  /** Mask a file another process wrote — a session's stderr — in place. */
  scrub(path: string): void {
    this.#refresh()
    if (this.#forms.length === 0) return
    try {
      const text = readFileSync(path, "utf8")
      const cleaned = this.#replaced(text)
      if (cleaned !== text) writePrivate(path, cleaned)
    } catch {
      // Gone, or not ours to rewrite.
    }
  }
}
