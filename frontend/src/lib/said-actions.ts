/* What a message of the conversation offers to do with it, decided without a page.
 *
 * Copy is any message's. The other three are about the end of the conversation
 * and nothing earlier: an earlier message has answers built on it, so only your
 * last one is edited and sent again (the server refuses any other —
 * `Chat._rewind`), and only a last turn that failed or was stopped is tried
 * again. A ticket is made from any answer: the answer is its body, its first
 * line its title, the conversation a link under it.
 *
 * Imports nothing, so that `node --test` reads it as it stands.
 */

/** A message as `useChat` holds it: only what is read here. */
export interface SaidMessage {
  id: string
  role: string
  parts: ReadonlyArray<{ type: string; content?: unknown }>
  metadata?: unknown
}

const ponos = (message: SaidMessage) =>
  ((message.metadata as { ponos?: { role?: string; error?: string; attachments?: { id: string }[] } } | undefined)
    ?.ponos ?? {})

/** The words of a message, as written: an answer's Markdown, your message's text. */
export function markdownOf(message: SaidMessage): string {
  return message.parts
    .filter((part) => part.type === "text" && typeof part.content === "string")
    .map((part) => String(part.content).trim())
    .filter(Boolean)
    .join("\n\n")
}

/** The ids of the files a message of yours carried, for it to carry them again. */
export const attachedTo = (message: SaidMessage): string[] =>
  (ponos(message).attachments ?? []).map((file) => file.id).filter(Boolean)

/** A turn that ended before its answer: an error, or a stop. */
export function unfinished(message: SaidMessage): boolean {
  const { role, error } = ponos(message)
  return message.role === "assistant" && (role === "error" || role === "stopped" || Boolean(error))
}

/** What the end of the conversation offers: your last message to edit, a failed last turn to try again. */
export function endsOf(messages: ReadonlyArray<SaidMessage>): { editable: string; retryable: string } {
  let you = -1
  for (let index = messages.length - 1; index >= 0; index--)
    if (messages[index].role === "user") {
      you = index
      break
    }
  if (you < 0) return { editable: "", retryable: "" }
  const last = messages[messages.length - 1]
  return {
    editable: messages[you].id,
    retryable: last !== messages[you] && unfinished(last) ? last.id : "",
  }
}

/** Your message an answer replied to: the last of yours before it. */
export function askedBefore(messages: ReadonlyArray<SaidMessage>, answer: string): SaidMessage | undefined {
  const index = messages.findIndex((message) => message.id === answer)
  for (let n = index - 1; n >= 0; n--) if (messages[n].role === "user") return messages[n]
  return undefined
}

/** How long a proposed title may be: a card's line, not a paragraph. */
export const TITLE = 80

/** A title for a ticket made from `markdown`: its first line, without its marks, cut at a sentence. */
export function titleFrom(markdown: string): string {
  const line =
    markdown
      .split("\n")
      .map((one) =>
        one
          .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, "")
          .replace(/[*_`~]+/g, "")
          .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
          .trim()
      )
      .find((one) => one && !/^[-=|:\s]+$/.test(one)) ?? ""
  const sentence = /^(.+?[.!?])(\s|$)/.exec(line)?.[1] ?? line
  const said = sentence.replace(/[.:;,]+$/, "").trim()
  return said.length <= TITLE ? said : `${said.slice(0, TITLE - 1).trimEnd()}…`
}

/** The address that opens a conversation, from anywhere: see `TalkDrawer`. */
export const conversationLink = (origin: string, chat: string) => `${origin}/?chat=${encodeURIComponent(chat)}`

/** What the new ticket is filled with: the answer, and the conversation it came from under it. */
export function ticketFrom(markdown: string, link: string, label: string): { title: string; body: string } {
  return { title: titleFrom(markdown), body: `${markdown.trim()}\n\n---\n\n[${label}](${link})` }
}
