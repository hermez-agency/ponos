/**
 * Who is being spoken to in the comments of a ticket — the reading half of `conversation.py`.
 *
 * A comment can be answered rather than worked on: no status moved, nothing built. Three rules
 * keep that from turning into noise. **A thread the runner already speaks in belongs to it**;
 * a new remark elsewhere on the page stays yours. **Naming it works wherever it looks.** And
 * **work wins over talk**: a plain answer under a question a run asked is still what puts
 * the ticket back in the queue.
 *
 * And it never talks to itself. Its own voice is told by the comment's author, not by how it
 * happens to write; without an identity to compare with, it says nothing at all — a
 * conversation with oneself is the one failure here that never ends on its own.
 */

import { casefold, flat, head, length, trim, trimEnd, trimStart, WORD } from "./text.ts"
import { openings } from "./voice.ts"

/** What to call it when you want its attention: a word you would type. */
export const MENTION = "@claude"
/** Always understood too: the tool's own name is not something to declare before using it. */
const ALIASES = ["@ponos", "@runner"]

/**
 * How a comment relayed from Telegram or Slack opens, in every language: written by the
 * runner's own hand, and yours all the same — it wakes a blocked ticket like the same words
 * typed in the console.
 */
const RELAYED = openings("relayed")

/** What lifts the stop the daily cap puts on a ticket: the whole message, said to the runner. */
const RESUME = ["reprends", "reprend", "resume"]

/** Past this, the answer is a document, and a document belongs in the page. */
const ANSWER_CHARACTERS = 4000

/** What of a comment these rules read. */
export interface Spoken {
  id: string
  text: string
  author: string
  discussion: string
}

/** One discussion of a page, oldest comment first. */
export interface Thread<Comment extends Spoken = Spoken> {
  discussion: string
  comments: Comment[]
  last: Comment
}

export function isRelayed(text: string): boolean {
  const start = trimStart(text)
  return RELAYED.some((opening) => start.startsWith(opening))
}

/** A relayed comment without the line that says where it came from: an address, not a message. */
export function relayedWords(text: string): string {
  const whole = trim(text)
  if (!isRelayed(whole)) return whole
  const end = whole.indexOf("\n")
  return (end < 0 ? "" : trim(whole.slice(end + 1))) || whole
}

/** Whether this is the runner's own voice, and not merely its hand. */
export function isOurs({ author, text }: Spoken, me: string): boolean {
  return me !== "" && author === me && !isRelayed(text)
}

/**
 * The comments of a page grouped into their discussions, in order. One that names none is a
 * thread of its own: lumped together, unrelated remarks would have the runner answer a
 * question nobody asked it.
 */
export function threadsOf<Comment extends Spoken>(comments: readonly Comment[]): Thread<Comment>[] {
  const grouped = new Map<string, Thread<Comment>>()
  for (const [index, comment] of comments.entries()) {
    const key = comment.discussion || comment.id || `loose-${index}`
    const thread = grouped.get(key)
    if (!thread) grouped.set(key, { discussion: key, comments: [comment], last: comment })
    else {
      thread.comments.push(comment)
      thread.last = comment
    }
  }
  return [...grouped.values()]
}

/**
 * Every way of naming the runner. The board's own name for it too, since @-mentioning it is
 * the gesture people make — but not under four characters: a bot called “IA” would answer
 * every sentence that holds it.
 */
export function runnerNames(mention = "", integration = ""): string[] {
  const own = length(trim(integration)) >= 4 ? [trim(integration)] : []
  return [...new Set([trim(mention) || MENTION, ...ALIASES, ...own])]
}

function escaped(name: string): string {
  return trimStart(name, "@").replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
}

/**
 * Whether a comment speaks to the runner, rather than about the ticket: its name as a whole
 * word, with or without its `@`. `claudette` is somebody's name.
 */
export function isAddressed(text: string, names: readonly string[]): boolean {
  return names.some((name) => new RegExp(`(?<![${WORD}@])@?${escaped(name)}(?![${WORD}])`, "iu").test(text))
}

/** The threads of a page that wait for a reply. None when we do not know who we are. */
export function awaitingReply<Comment extends Spoken>(
  comments: readonly Comment[],
  { me, names }: { me: string; names: readonly string[] },
): Thread<Comment>[] {
  if (!me) return []
  return threadsOf(comments).filter(
    ({ last, comments: said }) =>
      trim(last.text) !== "" &&
      !isOurs(last, me) &&
      (isAddressed(last.text, names) || said.some((comment) => isOurs(comment, me))),
  )
}

/** The message without the name it opens with; one in the middle of a sentence is part of it. */
export function withoutMention(text: string, names: readonly string[]): string {
  for (const name of names) {
    const opening = new RegExp(`^\\s*@?${escaped(name)}(?![${WORD}])[\\s,:—-]*`, "iu")
    if (opening.test(text)) return trim(text.replace(opening, "")) || trim(text)
  }
  return trim(text)
}

/** Whether this comment is the word that lifts a ticket's stop. */
export function asksToResume(text: string, names: readonly string[]): boolean {
  return RESUME.includes(casefold(trim(withoutMention(relayedWords(text), names), " .!")))
}

/** A comment's place in the order the board wrote them in, 0 when it has none. */
export function commentNumber({ id }: Pick<Spoken, "id">): number {
  return /^\d+$/.test(id) ? Number(id) : 0
}

/**
 * What was said in a thread before its last comment, which is the message being answered,
 * newest last. Bounded: a thread six answers deep would spend the prompt on itself.
 */
export function transcript({ comments }: Thread, me: string, { most = 12, budget = 2000 } = {}): string[] {
  const told: string[] = []
  let left = budget
  for (const comment of comments.slice(0, -1).slice(-most).toReversed()) {
    const line = `${isOurs(comment, me) ? "you" : "them"}: ${flat(comment.text)}`
    left -= length(line)
    if (left < 0) break
    told.unshift(line)
  }
  return told
}

/** An answer cut to the length of a comment, on a paragraph if it can be. */
export function asComment(answer: string, limit = ANSWER_CHARACTERS): string {
  const whole = trim(answer)
  if (length(whole) <= limit) return whole
  const cut = head(whole, limit)
  const edge = Math.max(cut.lastIndexOf("\n"), cut.lastIndexOf(". "))
  const kept = edge > Math.floor(limit / 2) ? cut.slice(0, edge + 1) : cut
  return `${trimEnd(kept)}\n\n[…] the rest was too long for a comment — ask for it in pieces.`
}
