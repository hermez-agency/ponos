import type * as React from "react"
import { Markdown as Drawn } from "@ponos/chat"

import { ConsoleChat } from "./chat-kit"

/** The conversation's Markdown anywhere in the console: a ticket's page, a comment, a report. */
export function Markdown(props: React.ComponentProps<typeof Drawn>) {
  return (
    <ConsoleChat>
      <Drawn {...props} />
    </ConsoleChat>
  )
}
