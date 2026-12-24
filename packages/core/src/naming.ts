/**
 * Naming a ticket written without a title — `naming.py`.
 *
 * Left as it is, it travels through the whole run under a constant, and worst of all in its
 * branch. So a very short session reads its content and answers one line; when it cannot run or
 * answers nothing usable, the first significant line of the content is taken instead, which
 * is what somebody naming it by hand would have copied. Neither may fail a run.
 *
 * A title does not open on the name of its project either: the card says it right above.
 */

import { flat, head, length, lines, trim, trimEnd } from "./text.ts"

/** A title is a line: it is read in a list, and worn by a branch. */
export const TITLE_LIMIT = 60
/** A session still thinking about one sentence after that misunderstood the question. */
export const NAMING_TIMEOUT_MINUTES = 2

export function namingPrompt(body: string): string {
  return `\
Below is a ticket somebody wrote without giving it a title. Give it one.

Answer with the title itself and nothing else: one line, no quotes, no full \
stop, no preamble, no explanation. ${TITLE_LIMIT} characters at most.

Write it in the language the content is written in, and say what the ticket \
asks for rather than describing the page — it will be read in a list of \
tickets, and carried by a git branch. Do not open it with the name of the \
project: it is already said beside the title.

# The ticket's content

${trim(body)}
`
}

/** The title without its project's name, when it opens on it and a separator followed by a space. */
export function unprefixed(title: string, project: string): string {
  const name = trim(project)
  if (!name || title.slice(0, name.length).toLowerCase() !== name.toLowerCase()) return title
  const [separator] = /^\s*[—–:-]\s+(?=\S)/.exec(title.slice(name.length)) ?? []
  return separator === undefined ? title : title.slice(name.length + separator.length)
}

/** Cut on a word, and said: a title chopped in the middle of one reads as a bug. */
function cut(text: string): string {
  if (length(text) <= TITLE_LIMIT) return text
  const kept = head(text, TITLE_LIMIT)
  const space = kept.lastIndexOf(" ")
  return `${trimEnd(space < 0 ? kept : kept.slice(0, space), " .,;:—-") || kept}…`
}

function titled(line: string): string {
  const bare = flat(line)
    .replace(/^(?:[-*+#>]+\s*)+/, "")
    .replace(/^\d+[.)]\s+/, "")
  return cut(trimEnd(trim(bare, " *_`\"'“”«»"), " .,;:"))
}

/**
 * The title in what the session said: its last line, since one that ignores “and nothing
 * else” prefaces its answer far more often than it follows it with an afterthought.
 */
export function namedTitle(answer: string): string {
  return titled(lines(answer).findLast((line) => trim(line)) ?? "")
}

/** The first line of the content that says something; a heading names the template, not the ticket. */
export function firstWords(body: string): string {
  for (const line of lines(body).map((one) => trim(one))) {
    if (!line || line.startsWith("#") || /^[-*_]+$/.test(line)) continue
    const title = titled(line)
    if (title) return title
  }
  return ""
}
