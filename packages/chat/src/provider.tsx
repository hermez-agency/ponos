import * as React from "react"

import type { ToolCallPart } from "./types.ts"
import type { ChatWords } from "./words.ts"

/** A line of a message that is the application's own, told from the text around it and drawn by it. */
export interface OwnLine {
  /** Whether the line, trimmed, is one of the application's. */
  reads: (line: string) => boolean
  draw: (line: string) => React.ReactNode
}

/**
 * What the application gives the whole package, once.
 *
 * Only what is said or done deep inside a message goes through here; what one
 * component needs is a prop of that component. Every part drawn reads it, so
 * it has to stay the same object from one render to the next, or a hundred
 * messages are drawn again for nothing.
 */
export interface ChatKit {
  words: ChatWords
  /** Puts a text on the clipboard and says whether it got there. Without it, no button offers to copy. */
  copy?: ((text: string) => Promise<boolean>) | undefined
  /** Says what went wrong, or that nothing was heard, where the application says such things. */
  notify?: ((kind: "error" | "info", title: string, detail?: string) => void) | undefined
  /** An error in the reader's words; its own message without it. */
  explain?: ((error: unknown) => string) | undefined
  /** The plain-words title of a tool call: only the application knows its tools. */
  describeTool?: ((call: ToolCallPart) => { title: string; subtitle?: string | undefined }) | undefined
  ownLine?: OwnLine | undefined
}

const KitContext = React.createContext<ChatKit | null>(null)

export function ChatProvider({ kit, children }: { kit: ChatKit; children?: React.ReactNode }) {
  return <KitContext value={kit}>{children}</KitContext>
}

export function useKit(): ChatKit {
  const kit = React.use(KitContext)
  if (!kit) throw new Error("@ponos/chat: this component is drawn outside a <ChatProvider>, which gives it its words")
  return kit
}

export const useWords = (): ChatWords => useKit().words

/** What went wrong, for a person. */
export const explained = (kit: ChatKit, error: unknown): string =>
  kit.explain?.(error) ?? (error instanceof Error ? error.message : String(error))
