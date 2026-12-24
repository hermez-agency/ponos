import * as React from "react"
import { ClockIcon } from "lucide-react"

import { useWords } from "./provider.tsx"
import { Button } from "./ui/button.tsx"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip.tsx"

/* The latest conversations, one click from the one that is open.
 *
 * A menu, and not the place where they are searched, renamed or deleted: an
 * application that has such a page links it in `footer`. The list is asked for
 * by `onOpenChange`, when somebody wants it and not before. */

/** What the menu says of a conversation; what else one holds is for `mark` and `when`. */
export interface HistoryItem {
  id: string
  title: string
}

export function History<T extends HistoryItem>({
  conversations,
  current,
  problem,
  when,
  onOpenChange,
  onPick,
  mark,
  elsewhere,
  footer,
}: {
  /** The latest first; null while they are being read. */
  conversations: readonly T[] | null
  /** The one on the screen. */
  current: string
  /** Why they could not be read. */
  problem?: string | undefined
  /** The date of its last message, as the reader writes dates. */
  when: (conversation: T) => string
  onOpenChange?: ((open: boolean) => void) | undefined
  onPick: (conversation: T) => void
  /** Beside the title of one that is not on the screen: it is answering, it was not read. */
  mark?: ((conversation: T) => React.ReactNode) | undefined
  /** Something goes on in another conversation: a dot on the button, that beats while it is answering. */
  elsewhere?: "busy" | "unread" | undefined
  footer?: React.ReactNode
}) {
  const words = useWords().history
  return (
    <DropdownMenu onOpenChange={(open) => onOpenChange?.(open)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={words.label}
                  className="relative opacity-70 hover:opacity-100"
                  data-talk-history
                  data-elsewhere={elsewhere ? true : undefined}
                >
                  <ClockIcon />
                  {elsewhere ? (
                    <span
                      aria-hidden
                      className={`bg-primary absolute top-1 right-1 size-1.5 rounded-full ${elsewhere === "busy" ? "animate-pulse" : ""}`}
                    />
                  ) : null}
                </Button>
              }
            />
          }
        />
        <TooltipContent side="bottom">{words.label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <p className="text-muted-foreground px-2 py-1.5 text-xs font-medium">{words.label}</p>
        {problem ? (
          <p role="alert" className="text-destructive px-2 py-1.5 text-sm">
            {problem}
          </p>
        ) : conversations === null ? (
          <p className="text-muted-foreground px-2 py-1.5 text-sm">{words.reading}</p>
        ) : conversations.length === 0 ? (
          <p className="text-muted-foreground px-2 py-1.5 text-sm">{words.empty}</p>
        ) : (
          <div className="max-h-72 overflow-y-auto">
            {conversations.map((conversation) => (
              <DropdownMenuItem
                key={conversation.id}
                className="flex-col items-start gap-0"
                aria-current={conversation.id === current || undefined}
                onClick={() => onPick(conversation)}
                data-session={conversation.id}
              >
                <span className="flex w-full items-center gap-2">
                  <span className="truncate font-medium">{conversation.title || words.untitled}</span>
                  {conversation.id === current ? null : mark?.(conversation)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {when(conversation)}
                  {conversation.id === current ? ` · ${words.current}` : ""}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
        {footer ? (
          <>
            <div role="separator" className="bg-border -mx-1 my-1 h-px" />
            {footer}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
