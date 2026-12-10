import * as React from "react"
import { Globe, LayoutGrid, SquareTerminal, TriangleAlert, Undo2 } from "lucide-react"
import { useCurrentViewResourceContext } from "react-resource-view"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { PageHead } from "@/components/console/frame"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"
import { currentLanguage, useFrench, useT } from "@/lib/i18n"
import { machineWords, refused } from "@/lib/machine"
import type { MachineProfile, MachineState } from "@/lib/types"

/* noVNC and xterm.js, each fetched when its door is opened. */
const MachineDesktop = React.lazy(() =>
  import("./machine-desktop").then((module) => ({ default: module.MachineDesktop }))
)
const MachineTerminal = React.lazy(() =>
  import("./machine-terminal").then((module) => ({ default: module.MachineTerminal }))
)

/* The machine Ponos runs on, from the console: its desktop and a shell.
 *
 * Both give the whole machine — the vault's keys, the clones, the browsers
 * signed in to everybody's accounts — so neither opens on a click: a window
 * says so first, asks the second factor's code when there is one, and the
 * opening is written down under your name (the list at the foot of the page).
 * What it gets back is a pass for that door, spent by the desktop or the
 * terminal as it connects: a reload is another confirmation.
 *
 * The doors open only from the machine itself or the tailnet; reached from
 * anywhere else, the page says from where, and offers nothing to press.
 *
 * A browser profile is opened on the desktop as a person, through its
 * reservation: while you hold it no session takes it, and a session's own is
 * not yours to open. Its window closed, it is given back — or now, with its
 * button. */

type Door =
  | { kind: "desktop"; profile?: string }
  | { kind: "terminal" }

const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

const when = (stamp: string) => {
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return stamp
  return date.toLocaleString(currentLanguage(), { dateStyle: "medium", timeStyle: "short" })
}

export function MachinePage() {
  const t = useT()
  useFrench(machineWords)
  const Icon = useCurrentViewResourceContext().resource?.icon
  const [state, setState] = React.useState<MachineState | null>(null)
  const [problem, setProblem] = React.useState("")
  const [asking, setAsking] = React.useState<Door | null>(null)
  const [code, setCode] = React.useState("")
  const [desktop, setDesktop] = React.useState("")
  const [terminal, setTerminal] = React.useState("")

  const read = React.useCallback(async () => {
    try {
      setState(await api.machine())
      setProblem("")
    } catch (error) {
      setProblem(refused(error))
    }
  }, [])

  React.useEffect(() => {
    void read()
  }, [read])

  const ask = (door: Door) => {
    setCode("")
    setAsking(door)
  }

  const open = async (): Promise<boolean> => {
    if (!asking) return true
    try {
      const profile = asking.kind === "desktop" ? (asking.profile ?? "") : ""
      const given = await api.openMachine(asking.kind, code, profile)
      if (asking.kind === "desktop") {
        // A new pass is a new connection, even onto a desktop already shown.
        setDesktop("")
        window.setTimeout(() => setDesktop(given.pass), 0)
      } else {
        setTerminal("")
        window.setTimeout(() => setTerminal(given.pass), 0)
      }
      void read()
      return true
    } catch (error) {
      toast.error(t("The machine did not open"), { description: refused(error) })
      void read()
      return false
    }
  }

  const giveBack = async (profile: MachineProfile) => {
    try {
      await api.releaseProfile(profile.name)
      toast.success(t("{{name}} is given back.", { name: titled(profile.name) }))
    } catch (error) {
      toast.error(t("The profile was not given back"), { description: refused(error) })
    }
    void read()
  }

  const closed = !state?.reachable
  const needsCode = Boolean(state?.second_factor)

  const holder = (profile: MachineProfile) =>
    profile.holder === "session"
      ? t("Held by a session, for {{ticket}}", { ticket: profile.ticket })
      : profile.holder === "person"
        ? t("Held by {{who}} since {{when}}", { who: profile.who, when: when(profile.since) })
        : ""

  const asked =
    asking?.kind === "terminal"
      ? t("Open a terminal on the machine?")
      : asking?.kind === "desktop" && asking.profile
        ? t("Open the {{name}} profile on the desktop?", { name: titled(asking.profile) })
        : t("Open the machine's desktop?")

  return (
    <div data-machine className="flex flex-col gap-4">
      <PageHead
        icon={Icon}
        title={t("Machine")}
        blurb={t("The desktop of the machine Ponos runs on, and a shell in it.")}
        className="mb-0"
      />

      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : state === null ? (
        <p className="text-muted-foreground text-sm">{t("Reading the machine…")}</p>
      ) : (
        <>
          {closed ? (
            <Alert variant="destructive" data-machine-closed>
              <TriangleAlert />
              <AlertTitle>{t("The machine opens from this machine or the tailnet only")}</AlertTitle>
              <AlertDescription>
                {t(
                  "This page is reached from {{address}}. Open the console through Tailscale, or on the machine itself, to reach the desktop and the terminal.",
                  { address: state.address || "?" }
                )}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-lg border p-4" data-machine-door="desktop">
              <div className="flex items-center gap-2">
                <LayoutGrid className="text-muted-foreground size-4" />
                <h3 className="text-sm font-semibold">{t("Desktop")}</h3>
              </div>
              <p className="text-muted-foreground text-sm">
                {state.desktop
                  ? t("The container's screen, with the browsers the sessions drive: sign in, get past a captcha, look.")
                  : t("No desktop here: the console runs outside the container, whose screen it would show.")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={closed || !state.desktop}
                  onClick={() => ask({ kind: "desktop" })}
                  data-open-desktop
                >
                  <LayoutGrid />
                  {t("Open the desktop")}
                </Button>
              </div>
              {state.profiles.length ? (
                <ul className="divide-y rounded-md border" data-machine-profiles>
                  {state.profiles.map((profile) => (
                    <li
                      key={profile.name}
                      className="flex flex-wrap items-center gap-2 px-3 py-2"
                      data-machine-profile={profile.name}
                    >
                      <Globe className="text-muted-foreground size-4 shrink-0" />
                      <span className="min-w-48 flex-1">
                        <span className="block text-sm font-medium">{titled(profile.name)}</span>
                        {profile.holder ? (
                          <span className="text-muted-foreground block text-xs">{holder(profile)}</span>
                        ) : profile.identity ? (
                          <span className="text-muted-foreground line-clamp-1 block text-xs">{profile.identity}</span>
                        ) : null}
                      </span>
                      {profile.holder === "person" ? (
                        <Button variant="ghost" size="sm" onClick={() => void giveBack(profile)}>
                          <Undo2 />
                          {t("Give back")}
                        </Button>
                      ) : null}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={closed || !state.desktop || profile.holder === "session"}
                        onClick={() => ask({ kind: "desktop", profile: profile.name })}
                      >
                        {t("Open the {{name}} profile", { name: titled(profile.name) })}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section className="flex flex-col gap-3 rounded-lg border p-4" data-machine-door="terminal">
              <div className="flex items-center gap-2">
                <SquareTerminal className="text-muted-foreground size-4" />
                <h3 className="text-sm font-semibold">{t("Terminal")}</h3>
              </div>
              <p className="text-muted-foreground text-sm">
                {t("A shell as the user Ponos runs as, in the workspace. It is hung up when the terminal is closed.")}
              </p>
              <div>
                <Button
                  variant="secondary"
                  disabled={closed}
                  onClick={() => ask({ kind: "terminal" })}
                  data-open-terminal
                >
                  <SquareTerminal />
                  {t("Open a terminal")}
                </Button>
              </div>
            </section>
          </div>

          <React.Suspense fallback={<p className="text-muted-foreground text-sm">{t("Reading the machine…")}</p>}>
            {desktop ? (
              <MachineDesktop
                pass={desktop}
                onClose={() => setDesktop("")}
                className="h-[calc(62vw+3rem)] md:h-[min(75vh,56rem)] md:min-h-80"
              />
            ) : null}
            {terminal ? (
              <MachineTerminal
                pass={terminal}
                onClose={() => setTerminal("")}
                className="h-[min(60vh,40rem)] min-h-72"
              />
            ) : null}
          </React.Suspense>

          <section className="flex flex-col gap-2" data-machine-openings>
            <h3 className="text-sm font-semibold">{t("Latest openings")}</h3>
            {state.openings.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t("Nobody has opened the machine from here yet.")}</p>
            ) : (
              <ul className="divide-y rounded-lg border text-sm">
                {state.openings.map((opening, index) => (
                  <li key={`${opening.at}-${index}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                    <span className="text-muted-foreground shrink-0 text-xs sm:w-40">{when(opening.at)}</span>
                    <Badge variant="secondary">
                      {opening.door === "terminal" ? t("Terminal") : t("Desktop")}
                    </Badge>
                    {opening.profile ? <Badge variant="outline">{titled(opening.profile)}</Badge> : null}
                    <span className="max-sm:basis-full min-w-0 flex-1 truncate">{opening.who === "token" ? t("the console's token") : opening.who}</span>
                    <span className="text-muted-foreground font-mono text-xs">{opening.address}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(next) => (next ? null : setAsking(null))}
        title={asked}
        description={t(
          "It gives full control of the machine: the vault's keys, the repositories, and every account signed in on its browsers. The opening is written down, with your name and your address."
        )}
        confirm={t("Open it")}
        disabled={needsCode && code.replace(/\s/g, "").length !== 6}
        onConfirm={open}
      >
        {needsCode ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="machine-code">{t("The code of your authenticator app")}</Label>
            <Input
              id="machine-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="123456"
              className="font-mono tracking-widest"
            />
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
