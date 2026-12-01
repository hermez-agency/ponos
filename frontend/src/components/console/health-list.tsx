import * as React from "react"
import { AlertTriangle, ChevronRight, ExternalLink, OctagonAlert, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { blocking, dismissKey, dismissible, fixParams, quoted } from "@/lib/health"
import type { HealthCheck } from "@/lib/types"
import { useLanguage, useT } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { isAdmin } from "@/lib/role"

import { ConfirmDialog } from "./confirm-dialog"

/* Behind a `lazy()`: the pill and the band are in the first load, their lines are not. One failing check as a line — what is wrong, the button that mends it, a
 * toggle for why and the detail — and the list of hidden ones that can be
 * shown again. Shared by the band over the dashboard and the panel of the
 * runner line's pill: the same line wherever the check is read. */

const chevron = (open: boolean) => (
  <ChevronRight
    className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform", open && "rotate-90")}
    aria-hidden
  />
)

function Problem({
  check,
  onFix,
  onHide,
}: {
  check: HealthCheck
  onFix: (check: HealthCheck) => Promise<boolean | void>
  onHide?: () => void
}) {
  const t = useT()
  const french = useLanguage() === "fr"
  const [more, setMore] = React.useState(false)
  const error = blocking(check)
  const Icon = error ? OctagonAlert : AlertTriangle
  const own = quoted(check.params, french)
  const params = quoted(fixParams(check), french)
  const detailed = Boolean(check.cause || check.steps.length || check.notes.length || check.evidence)
  return (
    <Collapsible asChild open={more} onOpenChange={setMore}>
      <li
        className={cn(
          "flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-sm",
          error ? "border-destructive/40 bg-destructive/5" : "border-amber-500/40 bg-amber-500/5"
        )}
        data-testid="health-check"
        data-code={check.code}
        data-state={check.state}
      >
        <div className="flex items-center gap-2">
          <Icon className={cn("size-4 shrink-0", error ? "text-destructive" : "text-amber-600")} />
          <p className="min-w-0 flex-1">
            <span className="font-medium">{t(check.title, own)}</span>
            <span className="text-muted-foreground"> — {t(check.said, own)}</span>
          </p>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {check.url ? (
              <Button asChild variant="outline" size="sm">
                <a href={check.url} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  {t("Open the link")}
                </a>
              </Button>
            ) : null}
            {/* A fix writes the configuration: an admin's. */}
            {check.fix && isAdmin() ? (
              <ConfirmDialog
                title={t("Configure automatically?")}
                description={t(check.fix.confirm, params)}
                confirm={t(check.fix.label)}
                onConfirm={() => onFix(check)}
                trigger={
                  <Button size="sm" data-testid="health-fix">
                    {t(check.fix.label)}
                  </Button>
                }
              />
            ) : null}
            {detailed ? (
              <CollapsibleTrigger
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex items-center gap-1 rounded-md px-1 text-xs outline-none focus-visible:ring-2"
                data-testid="health-detail-toggle"
              >
                {chevron(more)}
                {t("Details")}
              </CollapsibleTrigger>
            ) : null}
            {onHide ? (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onHide}
                aria-label={t("Hide this warning")}
                data-testid="health-dismiss"
              >
                <X />
              </Button>
            ) : null}
          </div>
        </div>
        {detailed ? (
          <CollapsibleContent className="text-muted-foreground flex flex-col gap-1 pl-6 text-xs" data-testid="health-detail">
            {check.cause ? (
              <p>
                {t("Probable cause:")} {t(check.cause, own)}
              </p>
            ) : null}
            {check.steps.length ? (
              <ol className="list-decimal pl-4">
                {check.steps.map((step) => (
                  <li key={step}>{t(step, params)}</li>
                ))}
              </ol>
            ) : null}
            {check.notes.length ? (
              <ul className="list-disc pl-4">
                {check.notes.map((note) => (
                  <li key={note.name}>
                    <span className="font-medium">{french ? `« ${note.name} »` : `“${note.name}”`}</span> : {note.said.map((said) => t(said)).join(" ; ")}
                  </li>
                ))}
              </ul>
            ) : null}
            {check.evidence ? (
              <pre className="font-mono text-[0.7rem] break-words whitespace-pre-wrap opacity-80">{check.evidence}</pre>
            ) : null}
          </CollapsibleContent>
        ) : null}
      </li>
    </Collapsible>
  )
}

/** The warnings the user hid: a line to unfold them, and each can come back. */
export function HiddenChecks({
  hidden,
  onRestore,
  onRestoreAll,
}: {
  hidden: HealthCheck[]
  onRestore: (check: HealthCheck) => void
  onRestoreAll: () => void
}) {
  const t = useT()
  const french = useLanguage() === "fr"
  const [showHidden, setShowHidden] = React.useState(false)
  if (hidden.length === 0) return null
  return (
    <div className="flex flex-col gap-2" data-testid="health-hidden">
      <div className="text-muted-foreground flex items-center gap-3 text-xs">
        <button
          type="button"
          className="hover:text-foreground underline underline-offset-2"
          onClick={() => setShowHidden(!showHidden)}
          data-testid="health-hidden-toggle"
        >
          {showHidden
            ? t("Hide the {{count}} hidden", { count: hidden.length })
            : t("Show the {{count}} hidden", { count: hidden.length })}
        </button>
        {showHidden ? (
          <button
            type="button"
            className="hover:text-foreground underline underline-offset-2"
            onClick={onRestoreAll}
            data-testid="health-restore-all"
          >
            {t("Show all again")}
          </button>
        ) : null}
      </div>
      {showHidden ? (
        <ul className="flex flex-col gap-2">
          {hidden.map((one) => (
            <li
              key={dismissKey(one)}
              className="text-muted-foreground flex items-center gap-2 rounded-lg border px-3 py-2 text-sm opacity-60"
              data-testid="health-hidden-check"
              data-code={one.code}
            >
              <p className="min-w-0 flex-1">
                <span className="font-medium">{t(one.title, quoted(one.params, french))}</span>
                <span> — {t(one.said, quoted(one.params, french))}</span>
              </p>
              <Button variant="outline" size="sm" onClick={() => onRestore(one)} data-testid="health-restore">
                {t("Show again")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** The failing checks as lines: what both the band and the pill's panel draw once opened. */
export function Problems({
  checks,
  onFix,
  onHide,
}: {
  checks: HealthCheck[]
  onFix: (check: HealthCheck) => Promise<boolean | void>
  onHide?: (check: HealthCheck) => void
}) {
  return (
    <>
      {checks.map((one) => (
        <Problem
          key={`${one.code}:${Object.values(one.params).join(":")}`}
          check={one}
          onFix={onFix}
          onHide={onHide && dismissible(one) ? () => onHide(one) : undefined}
        />
      ))}
    </>
  )
}
