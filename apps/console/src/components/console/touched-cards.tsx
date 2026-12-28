import { Link } from "@tanstack/react-router"

import { ProjectThumb } from "@/components/console/project-picture"
import { SEED, capital, columnTitle } from "@/components/console/ticket-bits"
import { titleOf, useBoard } from "@/lib/board-store"
import type { Touch } from "@/lib/agui"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { goalHref } from "@/resources/goals"
import { projectHref } from "@/resources/projects"
import { scheduleHref } from "@/resources/schedules"
import { ticketHref } from "@/resources/tickets"
import { workflowHref } from "@/resources/workflows"

/* What an answer touched on the board: one card under it for each ticket,
 * recurrence, project, goal or workflow it created, changed or deleted.
 *
 * The server says which — it saw the writes (`web/touches.py`), nothing is
 * guessed from the words of the answer — and keeps them with the exchange, so
 * the conversation reopened later still shows them. What a card shows of a
 * ticket still on the board is read again from the board, as everywhere else:
 * a ticket moved since is drawn where it is. What is left of a deleted one is
 * what the server saw before it went, greyed and without a link. */

const HREF: Record<Touch["kind"], (id: string) => string> = {
  ticket: ticketHref,
  schedule: scheduleHref,
  project: projectHref,
  goal: goalHref,
  workflow: workflowHref,
}

export function TouchedCards({ touches }: { touches: Touch[] }) {
  if (!touches.length) return null
  return (
    <ul data-slot="touched-cards" className="flex min-w-0 flex-col gap-1.5">
      {touches.map((touch) => (
        <li key={`${touch.kind}:${touch.id}`} className="min-w-0">
          <TouchedCard touch={touch} />
        </li>
      ))}
    </ul>
  )
}

function TouchedCard({ touch }: { touch: Touch }) {
  const t = useT()
  const board = useBoard()
  const deleted = touch.action === "deleted"
  // A ticket still on the board is told by the board, a deleted one by what was seen.
  const live = touch.kind === "ticket" && !deleted ? board.tickets.find((one) => one.id === touch.id) : undefined
  const title = live ? titleOf(live) : touch.title || t("(untitled ticket)")
  const ref = live?.public_id || touch.ref
  const column = live?.column ?? touch.status
  const project = live?.project ?? touch.project
  const icon = live?.project_icon ?? touch.icon
  const words = { created: t("created"), modified: t("modified"), deleted: t("deleted") }[touch.action]
  const kind = { ticket: "", schedule: t("Recurrence"), project: t("Project"), goal: t("Goal"), workflow: t("Workflow") }[touch.kind]
  const body = (
    <>
      {touch.kind !== "goal" ? (
        <ProjectThumb
          project={{ name: touch.kind === "project" ? title : project, icon }}
          className="size-7 rounded-md"
        />
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 font-mono text-[0.7rem]">
          {ref ? <span className="shrink-0 font-semibold">{ref}</span> : null}
          {kind ? <span className="shrink-0">{kind}</span> : null}
          {column ? (
            <span className="flex shrink-0 items-center gap-1">
              <span className={cn("size-1.5 rounded-full", SEED[column] ?? "bg-muted-foreground")} />
              {capital(columnTitle(column))}
            </span>
          ) : null}
          {project && touch.kind !== "project" ? <span className="min-w-0 truncate">· {project}</span> : null}
        </span>
        <span className={cn("truncate text-sm font-medium", deleted && "line-through")}>{title}</span>
      </span>
      <span
        data-slot="touched-action"
        data-action={touch.action}
        className={cn(
          "shrink-0 rounded-full border px-2 py-0.5 text-xs",
          deleted ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {words}
      </span>
    </>
  )
  const shared = "bg-card flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2"
  if (deleted)
    return (
      <div
        data-slot="touched-card"
        data-kind={touch.kind}
        data-action="deleted"
        aria-disabled="true"
        className={cn(shared, "bg-muted/40 text-muted-foreground opacity-70")}
      >
        {body}
      </div>
    )
  return (
    <Link
      to={HREF[touch.kind](touch.id)}
      draggable={false}
      data-slot="touched-card"
      data-kind={touch.kind}
      data-action={touch.action}
      className={cn(shared, "hover:bg-muted/50 transition-colors")}
    >
      {body}
    </Link>
  )
}
