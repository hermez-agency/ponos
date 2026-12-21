import * as React from "react"
import { CheckIcon, CopyIcon, PencilIcon, RotateCcwIcon, TicketPlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { copy } from "@/lib/copy"
import { useFrench, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/* What can be done with one message of the conversation, under it.
 *
 * Out of the way until it is wanted: on a screen with a pointer the row shows
 * when the message is hovered or one of its buttons has the focus — a CSS
 * matter (`group-hover/said`), so that passing the mouse over a conversation
 * of sixty messages draws none of them again. A phone has no hover, and there
 * the row is always there. The tick of Copy is the row's own state: copying
 * redraws two buttons, not the message. */

/** Under each message: `Said` is the group the row shows with. */
export const SAID_GROUP = "group/said"

/** Their French, and the editing line's, fetched with the conversation: see `said-french.ts`. */
export const saidWords = () => import("@/lib/said-french").then((module) => module.SAID_FRENCH)

export function SaidActions({
  text,
  align = "start",
  onEdit,
  onTicket,
}: {
  /** What Copy puts on the clipboard: the message's Markdown. */
  text: string
  align?: "start" | "end"
  onEdit?: () => void
  onTicket?: () => void
}) {
  const t = useT()
  // Not drawn in English first: the row waits for its words, out of sight anyway.
  const worded = useFrench(saidWords)
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])
  if (!text || !worded) return null
  const copyLabel = copied ? t("Copied") : t("Copy the message")
  return (
    <div
      data-slot="said-actions"
      className={cn(
        "text-muted-foreground -my-1 flex items-center gap-0.5 transition-opacity",
        "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/said:opacity-100",
        "[@media(hover:hover)]:group-focus-within/said:opacity-100",
        align === "end" ? "justify-end" : "-ml-1.5"
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={copyLabel}
        title={copyLabel}
        data-slot="said-copy"
        data-copied={copied || undefined}
        onClick={() => void copy(text).then(setCopied)}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
      {onEdit ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("Edit and send again")}
          title={t("Edit and send again")}
          data-slot="said-edit"
          onClick={onEdit}
        >
          <PencilIcon />
        </Button>
      ) : null}
      {onTicket ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("Make a ticket of this answer")}
          title={t("Make a ticket of this answer")}
          data-slot="said-ticket"
          onClick={onTicket}
        >
          <TicketPlusIcon />
        </Button>
      ) : null}
      {/* Said to a screen reader when it happens, not only drawn as a tick. */}
      <span role="status" className="sr-only">
        {copied ? t("Copied") : ""}
      </span>
    </div>
  )
}

/** A turn that failed or was stopped, sent again: always in sight, it is the way on. */
export function RetryButton({ onClick }: { onClick: () => void }) {
  const t = useT()
  return (
    <Button type="button" variant="outline" size="xs" className="w-fit" data-slot="said-retry" onClick={onClick}>
      <RotateCcwIcon />
      {t("Try again")}
    </Button>
  )
}
