import { BellRing } from "lucide-react"
import { Link } from "react-resource-view"

import { titleOf, useBoard } from "@/lib/board-store"
import { useT } from "@/lib/i18n"
import { useBell } from "@/lib/notifications-store"
import { ticketHref } from "@/resources/tickets"

/* What asks for you on another project, in one line on this one's page.
 *
 * The bell says everything, whichever project it is about; a project's page has
 * its own work to show, and a full notification above its tickets is a
 * paragraph pushed between the name and the ticket running now. So what is
 * unread and belongs to another project is one short line — the project, the
 * ticket, how many more — with a way to the ticket. The whole message stays in
 * the bell, and what blocks *this* project is not here at all: it is said by
 * its own header (`ProjectProblems`) and by its tickets.
 */
export function ProjectNotice({ name }: { name: string }) {
  const t = useT()
  const { items } = useBell()
  const board = useBoard()
  const known = new Map(board.tickets.map((ticket) => [ticket.id, ticket]))
  const elsewhere = items
    .filter((item) => !item.read)
    .flatMap((item) => {
      const ticket = known.get(item.ticket)
      return ticket && ticket.project && ticket.project !== name ? [{ item, ticket }] : []
    })
  const [first, ...rest] = elsewhere
  if (!first) return null
  return (
    <div
      role="status"
      data-slot="project-notice"
      className="bg-muted/50 mb-3 flex min-h-11 min-w-0 items-center gap-2 rounded-lg border px-3 text-sm sm:min-h-9"
    >
      <BellRing className="text-warning size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{first.ticket.project}</span>
        <span className="text-muted-foreground"> · {titleOf(first.ticket)}</span>
      </span>
      {rest.length ? (
        <span className="text-muted-foreground shrink-0 font-mono text-xs">
          {t("+{{count}} more", { count: String(rest.length) })}
        </span>
      ) : null}
      <Link
        to={ticketHref(first.item.ticket)}
        className="text-primary focus-visible:ring-ring/50 -my-2 shrink-0 rounded-md px-1 py-2 font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2"
      >
        {t("Details")}
      </Link>
    </div>
  )
}
