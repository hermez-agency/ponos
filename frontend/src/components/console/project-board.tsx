import * as React from "react"
import { OctagonAlert, Play } from "lucide-react"
import { ChangeViewOptionComponent, Link } from "react-resource-view"

import { blockSaid, capital, columnTitle } from "@/components/console/ticket-bits"
import { TicketId } from "@/components/console/ticket-id"
import { Marked, useSearchWords, useTicketQuery } from "@/components/console/ticket-search"
import { useOpensOverTheList } from "@/components/console/record-window"
import { useBoardWith } from "@/lib/board-store"
import { useT } from "@/lib/i18n"
import { useKeepPickedLayout } from "@/lib/picked-layout"
import type { Board, Ticket } from "@/lib/types"
import { ACTIVE, TICKETS, ticketHref, tickets } from "@/resources/tickets"

/* What a project's tickets put first: the work going on, and the work stopped.
 *
 * A project is opened to see what is being done on it, and its board is the
 * dashboard's, drawn in a panel two columns wide: In progress and Blocked
 * were the fourth and fifth of seven, out of sight to the right, and a
 * ticket at work was one card among the hundreds of Done in the List. They
 * are neither moved nor renamed — the board's order is the runner's — but
 * said over the results, lit on the board, and the board opens on them.
 *
 * Said in words and a shape, not in a colour alone: In progress's dot is the
 * primary orange on the board, the colour this page keeps for what is picked
 * and for the one action it offers. Here it is a play mark in the ink of the
 * text, Blocked a stop sign, each beside the column's own name.
 *
 * Only on a project's page: the dashboard has its runner strip and its "to
 * handle" for that, and is left as it is — and fetched with a project's page,
 * out of the board's first load, which has a budget (`resources/tickets.tsx`
 * draws it through `React.lazy`). */
const ICONS: Record<(typeof ACTIVE)[number], React.ReactNode> = {
  running: <Play className="text-foreground size-3.5 shrink-0" aria-hidden />,
  blocked: <OctagonAlert className="text-warning size-3.5 shrink-0" aria-hidden />,
}

/** The mark a lit column draws in place of its dot. */
export function ActiveMark({ column }: { column: (typeof ACTIVE)[number] }) {
  return ICONS[column]
}

/* How many of each are named over the results before "N more", which filters. */
const NAMED = 5

const columnsOf = (board: Board) => board.columns

/** The head of a project's tickets: their name, and which way they are drawn.
 *
 * The package draws its own head over a list — the layout's tabs and "New
 * ticket" — and a project's page is a list of projects with its own tabs
 * over it, Columns, Cards, List: two rows of the same words, one for the
 * projects and one for their tickets, and nothing to tell them apart. This
 * one names what it is over and calls its tabs what they are, the display
 * of the tickets; the package's is not drawn (see `index.css`). "New
 * ticket" is the page's header's, not this one's (see `project-tickets.tsx`). */
export function ProjectTicketsHead() {
  const t = useT()
  const label = React.useId()
  useKeepPickedLayout(TICKETS)
  return (
    <div data-slot="project-tickets-head" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <h3 className="font-heading text-base font-semibold">{t("Project tickets")}</h3>
      <div role="group" aria-labelledby={label} data-slot="ticket-display" className="ms-auto flex items-center gap-2">
        <span id={label} className="text-muted-foreground text-xs">
          {t("Ticket display")}
        </span>
        <ChangeViewOptionComponent />
      </div>
    </div>
  )
}

/** A ticket named over the results: its title opens it over the list, as a card's does. */
function ActiveTicket({ ticket }: { ticket: Ticket }) {
  const t = useT()
  const words = useSearchWords()
  const open = useOpensOverTheList(tickets, "read", ticket.id)
  return (
    <li className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
      <Link
        to={ticketHref(ticket.id)}
        onClick={open}
        className="focus-visible:ring-ring/50 min-w-0 rounded-sm font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2"
      >
        <Marked text={ticket.title} words={words} />
      </Link>
      <TicketId id={ticket.public_id} />
      {ticket.column === "blocked" && ticket.block ? (
        <span className="text-muted-foreground text-xs">
          {t("Stopped: {{cause}}", { cause: blockSaid(ticket.block.label) })}
        </span>
      ) : null}
    </li>
  )
}

/** The tickets in progress and blocked, over a project's results — those the search keeps.
 *
 * Nothing when there are none, or when the statuses shown are a choice
 * already made in the filters: a band saying "nothing in progress" over a
 * search for Done would be saying what nobody asked. A group names its first
 * few; past them, its name filters the list on that status, the same filter
 * the bar's Status offers, and taken off the same way. */
export function ActiveWork({ shown }: { shown: Ticket[] }) {
  const t = useT()
  const columns = useBoardWith(columnsOf)
  const [query, update] = useTicketQuery()
  if (query.status.length) return null
  const groups = ACTIVE.map((key) => ({
    key,
    name: capital(columnTitle(key, columns.find((column) => column.key === key)?.name)),
    rows: shown.filter((ticket) => ticket.column === key),
  })).filter((group) => group.rows.length)
  if (!groups.length) return null
  const only = (key: string) => update((current) => ({ ...current, status: [key] }))
  return (
    <section data-slot="active-work" aria-label={t("Active work")} className="@container">
      <div className="bg-card grid gap-x-6 gap-y-3 rounded-xl border px-4 py-3 @2xl:grid-cols-2">
      {groups.map((group) => (
        <div key={group.key} data-active-group={group.key} className="flex min-w-0 flex-col gap-1.5">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            {ICONS[group.key]}
            <button
              type="button"
              onClick={() => only(group.key)}
              aria-label={t("Show only “{{column}}”", { column: group.name })}
              className="focus-visible:ring-ring/50 rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2"
            >
              {group.name}
            </button>
            <span className="text-muted-foreground bg-muted rounded-full px-2 text-xs font-normal tabular-nums">
              {group.rows.length}
            </span>
          </h4>
          <ul className="flex min-w-0 flex-col gap-1 ps-5.5">
            {group.rows.slice(0, NAMED).map((ticket) => (
              <ActiveTicket key={ticket.id} ticket={ticket} />
            ))}
          </ul>
          {group.rows.length > NAMED ? (
            <button
              type="button"
              onClick={() => only(group.key)}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 ms-5.5 self-start rounded-sm text-xs underline-offset-2 outline-none hover:underline focus-visible:ring-2"
            >
              {t("{{count}} more — show only “{{column}}”", {
                count: String(group.rows.length - NAMED),
                column: group.name,
              })}
            </button>
          ) : null}
        </div>
      ))}
      </div>
    </section>
  )
}
