import * as React from "react"
import { ChevronRight, Loader2, OctagonAlert, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { stopping } from "@/lib/health"
import { counted, useFrench, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

import { useHealth } from "./use-health"

/* What stops the runner from taking tickets, at the top of the dashboard.
 *
 * A badly configured Ponos fails without a word — tickets that do not start —
 * so the page that is opened every day says it. The checks are the server's
 * (`health/`, which `ponos doctor` also prints); the band draws only those that
 * stop tickets (`stopping` in `lib/health.ts`: the board unreadable, `claude`
 * or `git` unusable, the daemon off, a project's repository not found…), and
 * nothing at all otherwise. Everything else the doctor says — information
 * about the machine, a pull request that cannot open, a notification channel —
 * is the pill of the runner's line (`health-pill.tsx`): a band that is always
 * there is a band nobody reads, and one that takes a whole row for a warning
 * pushes the board out of the first screen.
 *
 * Folded or not, the band takes its place in the page's flow, above the
 * runner's line. It is one line while folded — a count, "Recheck" — and, unfolded,
 * each check is a line of its own (what is wrong, and the button that mends
 * it). The choice is kept with the browser, like the CI block's of a ticket;
 * until there is one, the band is folded — except when a key saved here could
 * answer in the place of a Claude Code signed out: one button away from
 * working again is not something to unfold first. */

/* The lines are behind a `lazy()`: they are drawn only once somebody opens the band. */
const Problems = React.lazy(() => import("./health-list").then((module) => ({ default: module.Problems })))

const OPEN_KEY = "ponos-health-open"

/* The checks' own sentences, in French: fetched when the band is drawn, see `health-french.ts`. */
const words = () => import("@/lib/health-french").then((module) => module.HEALTH_FRENCH)

/* Whether the list is unfolded: folded until chosen otherwise, and the choice
 * outlives the page. */
function useOpen() {
  const [chosen, setChosen] = React.useState<boolean | null>(() => {
    try {
      const kept = localStorage.getItem(OPEN_KEY)
      return kept === null ? null : kept === "open"
    } catch {
      return null
    }
  })
  const choose = React.useCallback((next: boolean) => {
    setChosen(next)
    try {
      localStorage.setItem(OPEN_KEY, next ? "open" : "folded")
    } catch {
      // Storage off: the choice lasts as long as the tab.
    }
  }, [])
  return [chosen, choose] as const
}

export function HealthBand() {
  const t = useT()
  const { report, checking, failing, fix, recheck } = useHealth()
  const [chosen, choose] = useOpen()
  const worded = useFrench(words)

  const checks = failing.filter(stopping)
  if (!report || !worded || checks.length === 0) return null
  const open = chosen ?? checks.some((check) => check.fix?.action === "use_provider")

  return (
    <section className="py-3" data-testid="health-band">
      <Collapsible open={open} onOpenChange={choose} className="bg-card rounded-xl border shadow-lg">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <CollapsibleTrigger
            className="focus-visible:ring-ring/50 flex min-w-0 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2"
            data-testid="health-toggle"
          >
            <ChevronRight
              className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform", open && "rotate-90")}
              aria-hidden
            />
            <OctagonAlert className="text-destructive size-4 shrink-0" />
            <span className="min-w-0 truncate text-sm font-medium">
              {counted(
                checks.length,
                "{{count}} thing to fix before tickets can run",
                "{{count}} things to fix before tickets can run"
              )}
            </span>
          </CollapsibleTrigger>
          <Button variant="outline" size="sm" onClick={recheck} disabled={checking} data-testid="health-recheck">
            {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {t("Recheck")}
          </Button>
        </div>
        <CollapsibleContent>
          <ul className="flex flex-col gap-2 px-4 pb-3">
            <React.Suspense fallback={null}>
              <Problems checks={checks} onFix={fix} />
            </React.Suspense>
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}
