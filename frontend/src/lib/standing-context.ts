/* The first connection's context: four answers made into one Markdown text.
 *
 * No model writes it: what somebody typed is what the sessions read, under a
 * heading for each question, and shown before it is saved. Imports nothing, so
 * that `node --test` reads it as it stands.
 *
 * The API it is saved through replaces the whole text (`POST /api/context`),
 * hence `clash`: a text written from another one than what is saved now is not
 * sent before somebody has seen both.
 */

export const QUESTIONS = ["who", "tools", "manner", "never"] as const
export type QuestionKey = (typeof QUESTIONS)[number]
export type Answers = Record<QuestionKey, string>

export const NO_ANSWERS: Answers = { who: "", tools: "", manner: "", never: "" }

/** What is being written: the answers, and — once assembled or edited — the text. */
export interface ContextDraft {
  answers: Answers
  /** The text in the editor; null while the questions are being answered, or while the saved one is only shown. */
  text: string | null
  /** The saved text this one was started from: what it would replace. */
  base: string
}

export const NO_DRAFT: ContextDraft = { answers: NO_ANSWERS, text: null, base: "" }

export const answered = (answers: Answers): boolean => QUESTIONS.some((key) => answers[key].trim())

/** The answers under their headings, in the order they were asked; a question left empty is left out. */
export function assemble(answers: Answers, headings: Record<QuestionKey, string>): string {
  return QUESTIONS.filter((key) => answers[key].trim())
    .map((key) => `## ${headings[key]}\n\n${answers[key].trim()}`)
    .join("\n\n")
}

const same = (one: string, other: string) => one.trim() === other.trim()

/** Has the saved text changed since this one was started from it? */
export const clash = (draft: ContextDraft, saved: string): boolean =>
  draft.text !== null && !same(draft.base, saved) && !same(draft.text, saved)

/** Is there something in the editor that is not saved yet? */
export const unsaved = (draft: ContextDraft, saved: string): boolean => draft.text !== null && !same(draft.text, saved)
