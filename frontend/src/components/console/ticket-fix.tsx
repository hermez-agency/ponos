import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { columnTitle } from "@/components/console/ticket-bits"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { patchTicket, titleOf } from "@/lib/board-store"
import { t, useFrench } from "@/lib/i18n"
import { optimistic } from "@/lib/optimistic"
import type { Ticket } from "@/lib/types"

/* « Rebase, resolve and fix » on a card stopped short of its merge — see
 * `fixOnCard` in `ticket-bits.tsx`, which decides whether it is drawn, and
 * `decisions.py`, which writes the mission and puts the ticket back in Ready.
 * Its button, its dialog and their words are here, behind a `lazy()`: only a
 * blocked card on the merge chain draws them, and the first load of the board
 * is held to a budget (tests/test_release.py). */

/** The words of « Rebase, resolve and fix » beyond its name, in French: fetched once one is drawn. */
export const fixWords = () => import("@/lib/fix-french").then((module) => module.FIX_FRENCH)

export default function FixButton({
  ticket,
  filled,
  columns,
}: {
  ticket: Ticket
  filled: boolean
  columns: { key: string; name?: string }[]
}) {
  useFrench(fixWords)
  const before = { column: ticket.column, status: ticket.status, sync: ticket.sync, sync_error: ticket.sync_error }
  const ready = columnTitle("ready", columns.find((column) => column.key === "ready")?.name)
  return (
    <ConfirmDialog
      title={t("Rebase, resolve and fix “{{title}}”?", { title: titleOf(ticket) })}
      description={t(
        "A session takes the pull request's branch up again: it rebases it on the up-to-date base, resolves the conflicts and fixes the red jobs, then the ticket goes to {{column}} and the usual way — validation, then merge. A session that is paid for.",
        { column: ready }
      )}
      confirm={t("Rebase, resolve and fix")}
      onConfirm={() =>
        void optimistic({
          apply: () => patchTicket(ticket.id, { column: "ready", sync: "pending", sync_error: "" }),
          request: () => api.decide(ticket.id, { key: "fix" }),
          rollback: () => patchTicket(ticket.id, before),
          failure: t("The decision was not sent"),
          success: { title: t("Rebase, resolve and fix — asked"), description: titleOf(ticket) },
        })
      }
      trigger={
        <Button variant={filled ? "default" : "outline"} size="sm">
          {t("Rebase, resolve and fix")}
        </Button>
      }
    />
  )
}
