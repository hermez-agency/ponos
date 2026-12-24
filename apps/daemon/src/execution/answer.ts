/** What a session leaves to say what it did, and what its last words claim — `execution.py`. */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { trim } from "@ponos/core"

export const ANSWER = "ANSWER.md"

/** The text it wrote in its folder, "" when it wrote none. */
export function answerIn(workdir: string): string {
  try {
    return trim(readFileSync(join(workdir, ANSWER), "utf8"))
  } catch {
    return ""
  }
}

/** Its answer without the RESULT line it ends on. */
export function reportIn(answer: string): string {
  const lines = trim(answer).split("\n")
  while (/^[\s*#]*result:/i.test(lines.at(-1) ?? "")) lines.pop()
  return trim(lines.join("\n"))
}

const LETTER = String.raw`[\p{L}\p{N}_]`
/** `\b` as Python means it: an accented letter is a letter. */
const EDGE = `(?:(?<=${LETTER})(?!${LETTER})|(?<!${LETTER})(?=${LETTER}))`
const words = (pattern: string): RegExp => new RegExp(pattern.replaceAll(String.raw`\b`, EDGE), "iu")

const ELSEWHERE = words(
  String.raw`\b(?:dokploy|coolify|vercel|netlify|cloudflare|hostinger|ovh|registrar|dns|slack|telegram|linkedin|google|search console|browser|navigateur|chrome|dashboard|tableau de bord|traefik|en prod(?:uction)?|in production|prod|(?:re)?deploy(?:ed|ment)?|(?:re)?d[ée]ploy[ée]e?s?|(?:re)?d[ée]ploiement|environment variables?|variables? d'environnement|env vars?)\b`,
)

/** It says it changed a file: with nothing committed, that is work lost and not work done elsewhere. */
const CODE_CLAIM = words(
  String.raw`\b(?:modified|changed|edited|rewrote|fixed|modifi[ée]e?s?|chang[ée]e?s?|[ée]dit[ée]e?s?|r[ée][ée]crit|corrig[ée]e?s?)\b[^.\n]{0,60}?\b(?:the code|code|files?|fichiers?|functions?|fonctions?|components?|composants?)\b|\b[\p{L}\p{N}_/\-]+\.(?:py|ts|tsx|js|jsx|mjs|go|rs|rb|php|java|kt|swift|vue|svelte|css|scss)\b`,
)

const SETTLED = words(
  String.raw`\b(?:rien à changer|aucun changement|aucun correctif[^.;\n]{0,30}? nécessaire|pas de PR|nothing to change|no changes? (?:needed|required)|no PR)\b|\b(?:déjà|already)\b[^.;\n]{0,40}?\b(?:corrig|répar|fusionn|en place|correct|sur main|fixed|merged|in place|on main)|(?:#\d+|\b[0-9a-f]{7,40}\b)[^;\n]{0,160}?\b(?:fusionn|merged)|\b(?:fusionn|merged)[\p{L}\p{N}_]*\b[^;\n]{0,160}?(?:#\d+|\b[0-9a-f]{7,40}\b)`,
)

/** Was the work done outside the repository? Nothing to commit is then the right ending. */
export const isDoneElsewhere = (answer: string): boolean => ELSEWHERE.test(answer) && !CODE_CLAIM.test(answer)

/** Does it say the change was there already? */
export const isSettled = (summary: string): boolean => SETTLED.test(summary) && !CODE_CLAIM.test(summary)
