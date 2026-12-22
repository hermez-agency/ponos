import * as React from "react"
import { ChevronRight } from "lucide-react"

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import { useT } from "@/lib/i18n"
import { RANGES, totalsSaid, useStatistics } from "@/lib/statistics-period"
import { cn } from "@/lib/utils"

import { StatisticsBand } from "./statistics"

/* A project's report, folded into one line of its tickets: what was opened,
 * closed and spent, and — unfolded — the goals it serves and its statistics.
 *
 * It was a tab of its own because, drawn over the tickets, the figures arrived
 * after them and pushed the board down. The line is as tall empty as it is
 * full, so nothing moves when its numbers answer; and what is long to draw,
 * the goals and the charts, is only fetched once it is unfolded.
 *
 * Whether it is unfolded is the address's to say (`&tab=report`, the tab's old
 * name), not this browser's: a project always opens on its tickets, and a link
 * to its report on its report. */

/* The goals it serves, with the goals' cards: a chunk the Goals page already has. */
const ProjectGoals = React.lazy(() =>
  import("./goal-cards").then((module) => ({ default: module.ProjectGoals }))
)

export function ProjectReport({
  project,
  goals,
  open,
  onOpenChange,
}: {
  /** The project's name: what its tickets, its figures and its goals carry. */
  project: string
  /** Whether a goal can name it: a goal points at a page, never at a line of the configuration. */
  goals: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} data-slot="project-report" className="min-w-0">
      <CollapsibleTrigger
        data-slot="project-report-line"
        className="bg-card hover:bg-accent/40 focus-visible:ring-ring/50 flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border px-3 text-left text-sm outline-none focus-visible:ring-[3px] sm:h-9"
      >
        <ChevronRight className={cn("size-4 shrink-0 transition-transform", open && "rotate-90")} aria-hidden />
        <span className="shrink-0 font-medium">{t("Report")}</span>
        {open ? null : <KeyFigures key={project} project={project} />}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex min-w-0 flex-col gap-6 pt-4">
        {goals ? (
          <React.Suspense fallback={null}>
            <ProjectGoals project={project} />
          </React.Suspense>
        ) : null}
        <StatisticsBand key={project} project={project} />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** The period and its four numbers. Nothing where they cannot be read: unfolded, the report says why. */
function KeyFigures({ project }: { project: string }) {
  const t = useT()
  const { period, figures, problem } = useStatistics(project)
  if (!figures) return problem ? null : <Skeleton className="h-3 w-48 max-w-full" />
  const range = RANGES.find((one) => one.key === period.range)
  return (
    <span data-slot="project-report-figures" className="text-muted-foreground min-w-0 truncate text-xs tabular-nums">
      {period.range === "custom" || !range ? `${period.from} → ${period.to}` : t(range.label)} ·{" "}
      {totalsSaid(figures.totals)}
    </span>
  )
}
