import * as React from "react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import type { Orca } from "@/lib/types"

/* Orca, the GNOME screen reader: its real state, and a switch.
 *
 * Not a field of `config.toml`: it is a setting of the desktop (`gsettings`),
 * which Cua Driver's accessibility reading may leave on. Ponos gives it back
 * as it was after a session that drove the desktop (orca.py); this switch is
 * the user's own word, which wins over that. Drawn only where there is an
 * Orca to switch — a container, a server or another desktop never sees it.
 */
export function OrcaCard() {
  const t = useT()
  const [state, setState] = React.useState<Orca | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [bad, setBad] = React.useState("")

  React.useEffect(() => {
    let live = true
    api.orca().then(
      (read) => live && setState(read),
      () => undefined
    )
    return () => {
      live = false
    }
  }, [])

  if (!state || state.state === "unavailable") return null

  const toggle = async (on: boolean) => {
    setBusy(true)
    setBad("")
    try {
      setState(await api.switchOrca(on))
    } catch (error) {
      setBad(why(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-card="orca" className="gap-0 py-0">
      <CardHeader className="gap-1 px-5 pt-5 pb-3 sm:px-6">
        <CardTitle className="text-base">{t("Screen reader (Orca)")}</CardTitle>
        <CardDescription className="text-[13px]">
          {t(
            "GNOME's screen reader reads aloud and follows the focus. Ponos never turns it on by itself, and gives it back as it was after a session that drives the desktop; your own choice here wins."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-5 pb-5 text-sm sm:px-6">
        <label className="flex items-center gap-2 font-medium">
          <Switch
            checked={state.state === "on"}
            disabled={busy}
            onCheckedChange={(on) => void toggle(on)}
            data-testid="orca-switch"
          />
          {t("Screen reader (Orca)")}
        </label>
        <p className="text-muted-foreground text-[13px]" data-testid="orca-state">
          {t("Now: {{state}} · service {{service}} · start-up {{startup}}", {
            state: state.state === "on" ? t("switched on") : t("switched off"),
            service: state.service || "—",
            startup: state.startup || "—",
          })}
          {state.leased ? ` · ${t("a session is driving the desktop")}` : ""}
        </p>
        {bad ? <p className="text-destructive text-[13px]">{bad}</p> : null}
      </CardContent>
    </Card>
  )
}
