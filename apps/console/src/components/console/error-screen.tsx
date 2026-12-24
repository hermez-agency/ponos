import * as React from "react"
import { CatchBoundary } from "@tanstack/react-router"
import { TriangleAlert } from "lucide-react"

import { EmptyState } from "@/components/console/empty-state"
import { Button, ButtonLink } from "@/components/ui/button"
import { useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/* What is drawn when a page throws, or a part of it never arrives.
 *
 * In the first load, not behind a `lazy()`: it is what answers when a file
 * cannot be had. Its two ways out load the page anew rather than move inside
 * it — React keeps a `lazy()` that failed as failed for as long as the page
 * lives.
 */
export function ErrorScreen({ error, whole }: { error: unknown; whole?: boolean }) {
  const t = useT()
  const detail = error instanceof Error ? (error.stack?.includes(error.message) ? error.stack : `${error.message}\n${error.stack ?? ""}`) : String(error)
  return (
    <div role="alert" className={cn("flex items-center justify-center p-4", whole && "bg-background min-h-svh")}>
      <EmptyState
        icon={TriangleAlert}
        title={t("This page could not be displayed")}
        className="w-full max-w-lg min-w-0"
        action={
          <>
            <Button size="sm" onClick={() => window.location.reload()}>
              {t("Reload")}
            </Button>
            <ButtonLink
              variant="outline"
              size="sm"
              render={
                <a href="/?view=console/tickets/list">{t("Back to the board")}</a>
              }
            />
          </>
        }
      >
        {t("Check the connection, then reload.")}
        <details className="mt-3 text-left">
          <summary className="cursor-pointer text-center">{t("Technical details")}</summary>
          <pre className="mt-2 max-h-48 overflow-auto text-xs break-all whitespace-pre-wrap">{detail}</pre>
        </details>
      </EmptyState>
    </div>
  )
}

const PageError = ({ error }: { error: unknown }) => <ErrorScreen error={error} />
const WholeError = ({ error }: { error: unknown }) => <ErrorScreen error={error} whole />

/** Around what may fail: the error screen takes its place, and only its place,
 *  until `resetKey` changes. `whole` when there is no frame left around it. */
export function Guarded({ resetKey = "", whole, children }: React.PropsWithChildren<{ resetKey?: unknown; whole?: boolean }>) {
  return (
    <CatchBoundary getResetKey={() => resetKey} errorComponent={whole ? WholeError : PageError}>
      {children}
    </CatchBoundary>
  )
}
