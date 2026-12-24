import * as React from "react"
import { AlertTriangle } from "lucide-react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { asks, sift } from "@/lib/health"
import { counted, useFrench } from "@/lib/i18n"
import type { HealthCheck } from "@/lib/types"
import { cn } from "@/lib/utils"

import { useHealth } from "./use-health"

/* What the doctor already knows is wrong with a project, in its header.
 *
 * "Diagnose" lives in the project's menu: it opens a ticket, a session that
 * goes looking. But when the health checks have found something on this very
 * project — a path that is no repository, a remote that does not answer — the
 * diagnosis is already made, and hiding it behind a menu would send somebody
 * to ask a session for what the console knows. So it is said in the header,
 * the way the runner's pill says it: a count, and the same lines behind it,
 * with their cause, their steps and their fix.
 *
 * Only what the server reported, and only what asks for something to be done
 * (`asks`): "no local copy yet, cloned at the first ticket" is how a project
 * starts, not a problem. Nothing reported, nothing drawn. */

/* The lines are the pill's, behind a `lazy()` as there. */
const Problems = React.lazy(() => import("./health-list").then((module) => ({ default: module.Problems })))

/* The checks' own sentences, in French: see `health-french.ts`. */
const words = () => import("@/lib/health-french").then((module) => module.HEALTH_FRENCH)

/** The checks of a report that are about this project, and ask for something. */
export function problemsOf(checks: HealthCheck[], name: string): HealthCheck[] {
  return checks.filter((check) => check.group === "projects" && check.params.project === name && asks(check))
}

export function ProjectProblems({ name }: { name: string }) {
  const { report, dismissed, failing, fix, hide } = useHealth()
  const worded = useFrench(words)
  if (!report || !worded) return null
  const { visible } = sift(problemsOf(failing, name), dismissed)
  if (visible.length === 0) return null
  const red = visible.some((check) => check.state === "error")
  const label = counted(visible.length, "{{count}} known problem", "{{count}} known problems")
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "focus-visible:ring-ring/50 flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium tabular-nums outline-none focus-visible:ring-2",
          red
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "border-warning/40 bg-warning/10 text-warning"
        )}
        data-slot="project-problems"
        data-tone={red ? "red" : "amber"}
      >
        <AlertTriangle className="size-3.5" aria-hidden />
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[70vh] w-[min(34rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto">
        <p className="text-sm font-medium">{label}</p>
        <ul className="flex flex-col gap-2" data-slot="project-problems-list">
          <React.Suspense fallback={null}>
            <Problems checks={visible} onFix={fix} onHide={hide} />
          </React.Suspense>
        </ul>
      </PopoverContent>
    </Popover>
  )
}
