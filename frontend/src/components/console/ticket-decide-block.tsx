import * as React from "react"
import { ChevronDown, Scale } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useCloseWindow } from "@/components/console/record-window"
import { TicketCi } from "@/components/console/ticket-bits"
import { isTyping } from "@/lib/hotkeys"
import { useT } from "@/lib/i18n"
import { usePhone } from "@/lib/phone"
import type { Solution, TicketDetail } from "@/lib/types"
import { cn } from "@/lib/utils"

import { TicketDecision } from "./ticket-decision-panel"

/* The decision of a ticket in review, at the foot of its result.
 *
 * It was a tab of its own, Decide, beside the Result it always came with: one
 * read the result, changed tabs to choose, and often came back to check a
 * line. Decide is a gesture, not something to read — so it is here, under what
 * it decides on, and the result is read and decided in one place.
 *
 * Folded, it is one line held to the bottom of the screen while the result
 * scrolls — the mark, why it waits, and Decide —, there without pushing the
 * result down, which a panel above it would, its fields open. Unfolded, it is
 * the panel the series draws too (`ticket-decision-panel.tsx`), as it is:
 * under the result on a large screen, scrolled to; on a phone, a sheet along
 * the bottom that leaves the top of the screen — and the tabs — in sight.
 * Open, the keys 1 to 9 pick the choice they number, as in the series, unless
 * they are typed into a field.
 *
 * Decide beside the status, and Decide on a card — through `&tab=decide` —,
 * come here: the Result tab, the block unfolded and scrolled to (`reach`).
 */
export function DecisionBlock({
  ticket,
  open,
  reach,
  onOpen,
  onFold,
  onDone,
}: {
  ticket: TicketDetail
  open: boolean
  /** When it was last asked for from elsewhere: it is scrolled to each time. */
  reach?: number
  onOpen: () => void
  onFold: () => void
  onDone: (solution: Solution) => void
}) {
  const t = useT()
  const phone = usePhone()
  // On a page, a phone's bar along the bottom is the floor; a window over the board covers it.
  const page = useCloseWindow() === null
  const block = React.useRef<HTMLElement>(null)

  React.useEffect(() => {
    if (reach && !phone) block.current?.scrollIntoView?.({ block: "nearest" })
  }, [reach, phone])
  // On a phone, the sheet takes the bottom of the screen: the tabs brought to its top, in sight above it —
  // once the address has been written again, whose navigation puts the page back at its top.
  React.useEffect(() => {
    if (!open || !phone) return
    const tabs = block.current?.closest('[data-slot="tabs"]')?.querySelector('[role="tablist"]')
    const frame = requestAnimationFrame(() => tabs?.scrollIntoView?.({ block: "start" }))
    return () => cancelAnimationFrame(frame)
  }, [open, phone])

  // The keys 1 to 9, while it is open: not in a field, nor from another window over it.
  React.useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (!/^[1-9]$/.test(event.key)) return
      const target = event.target as HTMLElement | null
      if (isTyping(target)) return
      const here = block.current
      if (!here) return
      const dialog = target?.closest?.('[role="dialog"]')
      if (dialog && !dialog.contains(here)) return
      const choice = here.querySelector<HTMLButtonElement>(`[data-key="${event.key}"]:not(:disabled)`)
      if (!choice) return
      event.preventDefault()
      choice.click()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <>
    {/* On a phone it floats over the page, held to the bar along the bottom
        even under a result too short for a line held by `sticky`: the room it
        takes is kept under the result — the sheet's too, for the page to be
        scrolled to its tabs above it. */}
    {phone ? <div aria-hidden="true" style={{ height: open ? "70dvh" : "4rem" }} /> : null}
    <section
      ref={block}
      data-slot="ticket-decide-block"
      data-state={open ? "open" : "closed"}
      aria-label={t("Your decision")}
      // The ground of the window it is in, never the page's: a black band on a
      // ticket's glass. Unfolded on a large screen, a card like the result's.
      className={cn(
        phone
          ? open
            ? "bg-window fixed inset-x-0 z-40 max-h-[70dvh] overflow-y-auto rounded-t-xl border px-4 pt-3 pb-4 shadow-lg"
            : "bg-window fixed inset-x-0 z-30 border-t px-4 py-2"
          : open
            ? "bg-card mt-6 rounded-xl border px-4 py-3"
            : "bg-window sticky bottom-0 z-10 mt-6 border-t px-4 py-2",
        !open && "shadow-[0_-4px_12px_-2px_rgb(var(--shadow-color)/var(--shadow-strength))]",
        phone && (page ? "bottom-(--bottom-nav)" : "bottom-0")
      )}
    >
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", open && "mb-4")}>
        <span
          data-slot="ticket-decide-mark"
          className="bg-info/15 text-info inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
        >
          <Scale className="size-3.5" />
          {t("To decide")}
        </span>
        <span className="text-muted-foreground flex min-w-0 flex-1 items-center gap-2 text-sm">
          <TicketCi ci={ticket.ci} slot="ticket-decide-ci" />
          <span className="min-w-0 truncate">{t("Your decision is awaited.")}</span>
        </span>
        {open ? (
          <Button type="button" variant="ghost" size="sm" data-slot="ticket-decide-fold" onClick={onFold}>
            <ChevronDown />
            {t("Fold")}
          </Button>
        ) : (
          <Button type="button" size="sm" data-slot="ticket-decide-open" onClick={onOpen}>
            <Scale />
            {t("Decide")}
          </Button>
        )}
      </div>
      {open ? <TicketDecision ticket={ticket} onDone={onDone} /> : null}
    </section>
    </>
  )
}
