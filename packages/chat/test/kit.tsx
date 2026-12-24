import type * as React from "react"
import { render } from "@testing-library/react"
import { vi } from "vitest"

import { WORDS } from "../example/words.ts"
import { ChatProvider, type ChatKit } from "../src/index.ts"

/* A component drawn as an application draws it: in a provider, with the
 * example's English words, and a clipboard and notices that are watched. */

export const notify = vi.fn<NonNullable<ChatKit["notify"]>>()
export const copy = vi.fn(async (_text: string) => true)

export function draw(element: React.ReactElement, kit: Partial<ChatKit> = {}) {
  const whole: ChatKit = { words: WORDS.en, copy, notify, ...kit }
  return render(element, { wrapper: ({ children }) => <ChatProvider kit={whole}>{children}</ChatProvider> })
}
