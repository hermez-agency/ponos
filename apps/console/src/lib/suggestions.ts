/* What an empty conversation offers to start with.
 *
 * A new conversation opened on a welcome and a blank bar: you had to know what
 * Ponos could be asked, and how. Six ways in, under the welcome, until the
 * first message is said. Two kinds, because the bar takes two kinds of line: a
 * sentence is only written into the bar, with the part left for you to say
 * already selected — sent as it is, « … » would be a question Ponos cannot
 * answer — and a `>` command, which needs nothing more, runs at once.
 *
 * The words are English, the keys the page translates them by
 * (`french.ts`), and the blank is looked for in the translated sentence: each
 * language puts it where its own grammar wants it.
 *
 * Imports nothing, so that `node --test` reads it as it is.
 */

export interface Suggestion {
  /** What the button says. */
  label: string
  /** A sentence to finish, written into the bar; or a `>` command, run. */
  line: string
}

export const SUGGESTIONS: readonly Suggestion[] = [
  { label: "Create a project", line: "Create a project named … for the repository …" },
  { label: "Create a task", line: "Create a task in the project …: …" },
  { label: "Create a recurring task", line: "Create a recurring task in the project …, every …: …" },
  { label: "See the board's status", line: ">status" },
  { label: "List the ready tickets", line: ">list" },
  { label: "Run a diagnostic", line: ">doctor" },
]

/** The part left to say, written as an ellipsis. */
export const BLANK = "…"

/** Whether choosing it runs it, rather than writing it into the bar. */
export const runs = (line: string) => line.trimStart().startsWith(">")

/** Where the caret goes in a sentence to finish: over its first blank, or at its end. */
export function blankIn(line: string): [number, number] {
  const at = line.indexOf(BLANK)
  return at < 0 ? [line.length, line.length] : [at, at + BLANK.length]
}
