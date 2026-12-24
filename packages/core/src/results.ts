/**
 * A ticket's result: the deliverable, kept apart from the account of the session —
 * `results.py`.
 *
 * A ticket with no repository writes its deliverable to `ANSWER.md`: that file is the
 * result, whole, and the session's message is the journal. A code ticket has no file to write its deliverable in — it would be committed with
 * the rest — so its message carries the result between two lines of their own,
 * `<result>` and `</result>`, and the rest of the message is its report.
 */

import { head, length, lines, trim, trimEnd } from "./text.ts"

/** Who wrote a version of a result. */
export const RESULT_SOURCES = ["session", "edit", "revision", "migration"] as const
export type ResultSource = (typeof RESULT_SOURCES)[number]

const BLOCK = /^[ \t]*<result>[ \t]*\n([^]*?)\n[ \t]*<\/result>[ \t]*$/gm

/**
 * The result a session wrote in its message, and the message without it. The last
 * block wins: a session that quotes the format before writing its own is not taken
 * at its quote.
 */
export function extractResult(answer: string | null | undefined): { result: string; rest: string } {
  const text = answer ?? ""
  const last = Array.from(text.matchAll(BLOCK)).at(-1)
  if (!last) return { result: "", rest: trim(text) }
  const rest = trim(text.slice(0, last.index) + text.slice(last.index + last[0].length))
  return { result: trim(last[1] ?? ""), rest: rest.replace(/\n{3,}/g, "\n\n") }
}

/** One line of Markdown without its marks, "" for a line that is only marks. */
export function plainLine(line: string): string {
  const bare = trim(line)
  if (!bare || bare.startsWith("```") || /^[|:\-\s]+$/.test(bare)) return ""
  const said = bare
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "• ")
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replaceAll(/(\*\*|__|\*|_|`)(.+?)\1/g, "$2")
  if (!said.startsWith("|")) return trim(said)
  return trim(said, "|")
    .split("|")
    .map((cell) => trim(cell))
    .filter(Boolean)
    .join(" · ")
}

/** The first lines of a result in plain words, as a card or a notification shows them. */
export function excerpt(text: string, most = 3, limit = 280): string {
  const kept: string[] = []
  // Stopping there matters: the board reads one of these per ticket, and a result can be long.
  for (const line of lines(text)) {
    const said = plainLine(line)
    if (said) kept.push(said)
    if (kept.length >= most) break
  }
  const joined = kept.join("\n")
  return length(joined) > limit ? `${trimEnd(head(joined, limit - 1))}…` : joined
}

/**
 * What the runner adds under a code session's result: the files its branch touches (`stat`,
 * as `git diff --stat` says them) and where to read the diff, under the runner's own words.
 */
export function codeAppendix(
  stat: string,
  pullRequest: string,
  { files, diff }: { files: string; diff: string },
): string {
  const touched = trimEnd(trim(stat, "\n"))
  const parts: string[] = []
  if (touched) parts.push(`**${files}**\n\n\`\`\`\n${touched}\n\`\`\``)
  if (pullRequest.startsWith("http")) parts.push(`[${diff}](${trimEnd(pullRequest, "/")}/files)`)
  return parts.join("\n\n")
}
