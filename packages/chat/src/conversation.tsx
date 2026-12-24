import type { ReactNode } from "react"

/**
 * A conversation, drawn — and nothing decided about it.
 *
 * Every word comes from the application, in the reader's language, and what a
 * product adds under a message (a ticket, a price) comes through `extra`: the
 * package knows neither. The first stone; PON-868 brings the console's own.
 */
export interface Message {
  id: string
  role: "user" | "assistant"
  text: string
}

export interface ConversationProps {
  messages: readonly Message[]
  /** What the list and each side are called, for whoever hears the page rather than sees it. */
  labels: { conversation: string; user: string; assistant: string }
  extra?: (message: Message) => ReactNode
}

export function Conversation({ messages, labels, extra }: ConversationProps) {
  return (
    <ol aria-label={labels.conversation}>
      {messages.map((message) => (
        <li key={message.id} aria-label={labels[message.role]} data-role={message.role}>
          {message.text}
          {extra?.(message)}
        </li>
      ))}
    </ol>
  )
}
