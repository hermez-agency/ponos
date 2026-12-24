/**
 * Passwords and tokens, kept out of what a ticket says — `redaction.py`.
 *
 * An answer typed at a ticket becomes a comment, and a comment stays: it is read by
 * every run after, by whoever the page is shared with, and nothing ever deletes
 * one. So every road by which a person's words reach a ticket passes through
 * `masked` first.
 *
 * What it looks for is narrow on purpose. A comment is full of long hexadecimal
 * strings that are no secret at all — a commit, a session, a page id — and a mask
 * that ate those would make every report unreadable. So it only knows two kinds of
 * thing: a value somebody *labelled* as one (« mot de passe : … », `token=…`), and
 * tokens whose shape their issuer made recognisable on purpose. A secret with
 * neither is not found, and that is the honest limit.
 *
 * `TOKENS` is spelled as in `redaction.py` and in `apps/console/src/lib/secrets.ts`,
 * character for character: a test holds the three together.
 */

import { trimEnd, WORD } from "./text.ts"

/** What a hidden value is replaced by: no word, so that it reads in any language. */
export const MASK = "••••••"

/** Tokens that say what they are by their shape alone. */
export const TOKENS: readonly string[] = [
  String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)`,
  String.raw`\bgh[pousr]_[A-Za-z0-9]{30,}`,
  String.raw`\bgithub_pat_[A-Za-z0-9_]{30,}`,
  String.raw`\bglpat-[A-Za-z0-9_-]{20,}`,
  String.raw`\bsk-[A-Za-z0-9_-]{20,}`,
  String.raw`\bxox[abposr]-[A-Za-z0-9-]{10,}`,
  String.raw`\bnpm_[A-Za-z0-9]{30,}`,
  String.raw`\b(?:ntn|secret)_[A-Za-z0-9]{30,}`,
  String.raw`\bAKIA[0-9A-Z]{16}\b`,
  String.raw`\b\d{8,10}:AA[A-Za-z0-9_-]{30,}`,
  String.raw`\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}`,
]

// JavaScript's `\b` knows no accent, and its `$` ends after a last line break where
// Python's ends before it: the shapes are read here as Python reads them.
const BEFORE = `(?<![${WORD}])`
const AFTER = `(?![${WORD}])`
const SHAPED = new RegExp(
  TOKENS.map((pattern) =>
    pattern
      .replace(/^\\b/, () => BEFORE)
      .replace(/\\b$/, () => AFTER)
      .replace(/\|\$\)$/, () => String.raw`|(?=\n?$))`),
  )
    .map((pattern) => `(?:${pattern})`)
    .join("|"),
  "gu",
)

/** The words a person puts in front of a secret, in the two languages spoken here. */
const LABELS =
  String.raw`passwords?|passwd|pwd|pass ?phrase|mots? de passe|mdp|` +
  String.raw`tokens?|jetons?|secrets?|api[ _\-]?keys?|cl[ée]s? (?:d['’])?api|access[ _\-]?keys?|` +
  String.raw`credentials?`

// A labelled value: the label, up to four words naming what it is for (« le mot de
// passe npm de l'agence »), then `:` or `=` — or `is` / `est`, in which case the
// value has to look like a secret, a digit or a sign in it, since « le token est
// expiré » hides nothing.
const LABELLED = new RegExp(
  `(?<before>${BEFORE}(?:${LABELS})${AFTER}` +
    String.raw`(?:[ \t]+[^\s:=]+){0,4}?` +
    String.raw`(?<separator>[ \t]*[:=][ \t]*|[ \t]+(?:is|est)[ \t]+(?:[:=][ \t]*)?)` +
    String.raw`["'\x60«“]?[ \t]*)(?<value>[^\s"'\x60»”]{4,})`,
  "giu",
)

/** A password inside an address: https://user:password@host. */
const IN_URL = /(?<=:\/\/)(?<user>[^\s/:@]+):(?<value>[^\s/@]+)(?=@)/gu

/** What the console warns about, by kind, so that the list stays short. */
export const SECRET_KINDS = ["token", "password", "address"] as const
export type SecretKind = (typeof SECRET_KINDS)[number]

/** A labelled value said with `is` / `est` that is only a word: not a secret. */
function skipped(separator: string, value: string): boolean {
  return !/[:=]/.test(separator) && /^\p{L}+$/u.test(trimEnd(value, ".,;!?"))
}

/** The kinds of secret in a text, in the order of `SECRET_KINDS`; empty when none. */
export function secretsIn(text: string): SecretKind[] {
  const holds: Record<SecretKind, boolean> = {
    token: text.search(SHAPED) >= 0,
    password: Array.from(text.matchAll(LABELLED)).some(
      ({ groups }) => !skipped(groups?.["separator"] ?? "", groups?.["value"] ?? ""),
    ),
    address: text.search(IN_URL) >= 0,
  }
  return SECRET_KINDS.filter((kind) => holds[kind])
}

/** The text with every secret `secretsIn` sees replaced by `MASK`. */
export function masked(text: string): string {
  return text
    .replace(SHAPED, () => MASK)
    .replace(IN_URL, (_, user: string) => `${user}:${MASK}`)
    .replace(LABELLED, (whole, before: string, separator: string, value: string) => {
      if (skipped(separator, value) || value.startsWith(MASK)) return whole
      // The sentence's own comma stays: « est ••••••, publie » still reads. One sign
      // of the password may show with it, which tells nothing.
      return before + MASK + value.slice(trimEnd(value, ".,;").length)
    })
}
