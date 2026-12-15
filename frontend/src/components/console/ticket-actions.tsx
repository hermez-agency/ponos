import * as React from "react"
import { useNavigate } from "react-resource-view"

import { Button } from "@/components/ui/button"
import { useConsole } from "@/hooks/use-console"
import { api } from "@/lib/api"
import { currentBoard, patchTicket, titleOf, useBoard } from "@/lib/board-store"
import { labelOf, repliesOf } from "@/lib/decision"
import { optimistic } from "@/lib/optimistic"
import { useT } from "@/lib/i18n"
import { canAct } from "@/lib/role"
import type { ColumnKey, Solution, Ticket } from "@/lib/types"

import { boardHref } from "@/resources/tickets"

import { ConfirmDialog } from "./confirm-dialog"
import { useDecision } from "./ticket-talk"

/* What used to hide behind the "…" beside « Reread », in the rail where the
 * ticket's status is said.
 *
 * Three entries did not need a click to find: running a blocked ticket again
 * as it is, giving it up, and opening its session. The first is the way
 * forward of a ticket that waits, so it sits right under its status; the last
 * two are drawn at the foot of the rail — `order` puts them there whatever
 * comes between, on a phone as well, where the rail is the head of the page and
 * they land under the tabs. Giving up keeps the window it always asked in,
 * with the same words. */
export function TicketMoreActions({ ticket, onSession }: { ticket: Ticket; onSession: () => void }) {
  const t = useT()
  const acting = canAct()
  const { move } = useConsole()
  const board = useBoard()
  const navigate = useNavigate()
  const blocked = ticket.column === "blocked"
  const decision = useDecision(ticket, blocked)
  const solutions = decision?.solutions ?? []
  const retry = repliesOf(ticket.column, solutions).at(-1)
  const abandon = solutions.find((solution) => solution.key === "abandon")
  const [abandoning, setAbandoning] = React.useState(false)
  // Sent: the buttons are done with, though the stream has yet to say the ticket moved.
  const [sent, setSent] = React.useState(false)
  React.useEffect(() => setSent(false), [ticket.column])
  const backToBoard = () => void navigate({ to: boardHref() })

  function decide(offer: Solution, text: string) {
    const before = { column: ticket.column, status: ticket.status, sync: ticket.sync, sync_error: ticket.sync_error }
    void optimistic({
      apply: () => {
        setSent(true)
        patchTicket(ticket.id, { column: offer.column as ColumnKey, sync: "pending", sync_error: "" })
        if (offer.column === "ready") backToBoard()
      },
      request: () => api.decide(ticket.id, { key: offer.key, number: offer.number, text, model: "" }),
      rollback: () => {
        setSent(false)
        if (currentBoard()?.tickets.find((item) => item.id === ticket.id)?.column === offer.column)
          patchTicket(ticket.id, before)
      },
      failure: t("The decision was not sent"),
      success: {
        title: t("“{{title}}” moved to {{column}}", {
          title: titleOf(ticket),
          column: board.columns.find((item) => item.key === offer.column)?.name || offer.column,
        }),
      },
    })
  }

  function runAgain() {
    if (retry?.offer) return decide(retry.offer, "")
    // Nothing on offer runs it again as it is: the move back to Ready does.
    setSent(true)
    void move(ticket, "ready")
    backToBoard()
  }

  return (
    <>
      {blocked && retry && acting ? (
        <div data-slot="ticket-actions" aria-label={t("Actions")} role="group" className="flex min-w-0 flex-col">
          <Button variant="outline" size="sm" disabled={sent} onClick={runAgain}>
            {t("Run it again as it is")}
          </Button>
        </div>
      ) : null}
      <div data-slot="ticket-actions-end" style={{ order: 1 }} className="flex min-w-0 flex-col items-start gap-1">
        <Button variant="ghost" size="sm" onClick={onSession}>
          {t("See the session")}
        </Button>
        {blocked && abandon && acting ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              data-slot="ticket-abandon"
              disabled={sent}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setAbandoning(true)}
            >
              {t("Abandon the ticket")}
            </Button>
            <ConfirmDialog
              open={abandoning}
              onOpenChange={setAbandoning}
              destructive
              title={t("Abandon this ticket?")}
              description={t(labelOf(abandon))}
              confirm={t("Abandon")}
              onConfirm={() => decide(abandon, "")}
            />
          </>
        ) : null}
      </div>
    </>
  )
}
