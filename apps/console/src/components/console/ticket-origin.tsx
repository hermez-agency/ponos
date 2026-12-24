import { Link } from "@tanstack/react-router"

import { useT } from "@/lib/i18n"
import type { TicketDetail } from "@/lib/types"
import { scheduleHref } from "@/resources/schedules"

/* The recurrence a ticket was born of, in the summary's right column: its name,
 * a link to its page. A recurrence deleted since leaves its name alone, as text
 * (or a dash when even the history forgot it): there is no page to open. */

export function TicketOrigin({ schedule }: { schedule: NonNullable<TicketDetail["schedule"]> }) {
  const t = useT()
  if (!schedule.exists) {
    return (
      <span data-slot="ticket-origin" title={t("This recurrence was deleted")}>
        {schedule.name || "—"}
      </span>
    )
  }
  return (
    <Link
      to={scheduleHref(schedule.id)}
      draggable={false}
      data-slot="ticket-origin"
      className="text-foreground font-medium underline-offset-2 hover:underline"
    >
      {schedule.name}
    </Link>
  )
}
