import * as React from "react"
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { asks, sift, stopping } from "@/lib/health"
import { counted, useFrench, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

import { useHealth } from "./use-health"

/* The installation's warnings, as a pill at the right of the runner's line.
 *
 * Most of what the doctor says is information about the machine (Playwright
 * absent, a folder's rights, a repository without CI): it asks for nothing now,
 * so it does not take the most visible row of the console. What stops tickets
 * from running stays a band over the board (`health-band.tsx`, `stopping` in
 * `lib/health.ts`); everything else is counted here, grey while it only informs,
 * amber once at least one check asks for something to be done (`asks`), and
 * nothing at all while there is nothing to say. A click opens the list the band
 * used to unfold: the same lines, with hiding, fixing and "Recheck".
 *
 * Deliberately apart from the notification bell, which is the tickets' alone. */

/* The panel's lines are behind a `lazy()`: only the pill is in the first load. */
const Problems = React.lazy(() => import("./health-list").then((module) => ({ default: module.Problems })))
const HiddenChecks = React.lazy(() => import("./health-list").then((module) => ({ default: module.HiddenChecks })))

/* The checks' own sentences, in French: fetched when the pill is drawn, see `health-french.ts`. */
const words = () => import("@/lib/health-french").then((module) => module.HEALTH_FRENCH)

export function HealthPill() {
  const { report, checking, dismissed, failing, fix, hide, restore, restoreAll, recheck } = useHealth()
  const t = useT()
  const worded = useFrench(words)
  if (!report || !worded) return null

  const { visible, hidden } = sift(
    failing.filter((one) => !stopping(one)),
    dismissed
  )
  if (visible.length === 0 && hidden.length === 0) return null

  const amber = visible.some(asks)
  const label = counted(visible.length, "{{count}} warning", "{{count}} warnings")
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "focus-visible:ring-ring/50 flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium tabular-nums outline-none focus-visible:ring-2",
          amber
            ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
            : "text-muted-foreground hover:text-foreground"
        )}
        aria-label={label}
        title={label}
        data-testid="health-pill"
        data-tone={amber ? "amber" : "grey"}
      >
        <AlertTriangle className="size-3.5" aria-hidden />
        {visible.length}
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[70vh] w-[min(34rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium">{label}</p>
          <Button variant="outline" size="sm" onClick={recheck} disabled={checking} data-testid="health-recheck">
            {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {t("Recheck")}
          </Button>
        </div>
        <ul className="flex flex-col gap-2" data-testid="health-list">
          <React.Suspense fallback={null}>
            <Problems checks={visible} onFix={fix} onHide={hide} />
          </React.Suspense>
        </ul>
        <React.Suspense fallback={null}>
          <HiddenChecks hidden={hidden} onRestore={restore} onRestoreAll={restoreAll} />
        </React.Suspense>
      </PopoverContent>
    </Popover>
  )
}
