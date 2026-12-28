import * as React from "react"
import { CircleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFrench, useT } from "@/lib/i18n"
import { isAdmin } from "@/lib/role"
import { fixParams } from "@/lib/health"
import { ask } from "@/lib/settings-store"
import { settingsHref } from "@/resources/settings"

import { ConfirmDialog } from "./confirm-dialog"
import { useHealth } from "./use-health"

/* Behind a `lazy()`: a conversation nobody could answer, said in the page's
 * language instead of Claude Code's « Please run /login ».
 *
 * The way out is the health check's own (`claude.login`): when a key saved here
 * can answer, its button is offered with the same confirmation, since it
 * changes who is billed. Once Claude Code is signed in, or the key chosen, the
 * check no longer offers it and the button goes; the sentence stays, as what
 * happened to that message. The server holds its last health answer a few
 * minutes: one older than the message knows nothing of it, and is asked again. */

const words = () => import("@/lib/health-french").then((module) => module.HEALTH_FRENCH)

export default function SignedOut({ at }: { /** When it was said, in ms. */ at: number }) {
  const t = useT()
  const worded = useFrench(words)
  const { failing, fix, recheck, report } = useHealth()
  const asked = React.useRef(false)
  const stale = report !== null && Date.parse(report.checked_at) < at
  React.useEffect(() => {
    if (!stale || asked.current) return
    asked.current = true
    recheck()
  }, [stale, recheck])
  if (!worded) return null
  const check = failing.find((one) => one.code === "claude.login" && one.fix?.action === "use_provider")
  return (
    <div
      role="alert"
      data-testid="signed-out"
      className="border-destructive/40 bg-destructive/5 flex flex-col gap-2 rounded-xl border px-3 py-2 text-sm"
    >
      <p className="flex gap-2">
        <CircleAlert className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{t("Claude Code is not signed in on this machine, so nobody answered this message.")}</span>
      </p>
      {isAdmin() ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-6">
          {check?.fix ? (
            <ConfirmDialog
              title={t(check.fix.label)}
              description={t(check.fix.confirm, fixParams(check))}
              confirm={t(check.fix.label)}
              onConfirm={() => fix(check)}
              trigger={<Button size="sm">{t(check.fix.label)}</Button>}
            />
          ) : null}
          <a
            href={settingsHref("models")}
            onClick={() => ask("claude.provider")}
            className="underline underline-offset-2"
          >
            {t("Choose who answers the sessions")}
          </a>
        </div>
      ) : null}
    </div>
  )
}
