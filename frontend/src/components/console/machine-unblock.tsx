import * as React from "react"
import { ExternalLink, MonitorPlay, RotateCcw, TriangleAlert, Undo2 } from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, why } from "@/lib/api"
import { patchTicket, titleOf } from "@/lib/board-store"
import { useFrench, useT } from "@/lib/i18n"
import { machineWords, refused } from "@/lib/machine"
import type { MachineUnblocking, Ticket } from "@/lib/types"

/* « Unblock on the machine », on a card a page stopped in a browser profile —
 * a CAPTCHA, a sign-in (`access.browser`, see `profiles.py`).
 *
 * A click, the Machine page's confirmation (the desktop is the whole machine),
 * and Ponos takes the profile for you, opens it on the container's desktop at
 * the page that stopped the session, and the desktop is drawn here, in a panel
 * over the board, under a band that says what to get past. Then one of two:
 *
 * - « I'm done, run it again »: the window closed properly, the profile given
 *   back, the ticket told where it was unblocked and made ready;
 * - « Cancel »: the window closed and the profile given back, nothing said, the
 *   ticket left blocked.
 *
 * Closing the panel otherwise is neither: the profile stays yours, and the
 * button reopens the panel on it — until the panel has been closed for
 * `[machine] unblock_minutes`, when the console gives the profile back to the
 * sessions. While it is open it says so, every `keep_seconds`.
 *
 * Behind a `lazy()`, with noVNC behind another: only an admin's card blocked
 * on a browser draws it. */

const MachineDesktop = React.lazy(() =>
  import("./machine-desktop").then((module) => ({ default: module.MachineDesktop }))
)

const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

export default function UnblockOnMachine({ ticket, filled = false }: { ticket: Ticket; filled?: boolean }) {
  const t = useT()
  useFrench(machineWords)
  const [asking, setAsking] = React.useState(false)
  const [needsCode, setNeedsCode] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [open, setOpen] = React.useState<MachineUnblocking | null>(null)
  const [shown, setShown] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  // The panel open: the profile stays yours, said every `keep_seconds`.
  React.useEffect(() => {
    if (!open || !shown) return
    const every = Math.max(10, open.keep_seconds) * 1000
    const timer = window.setInterval(() => {
      api.keepUnblocking(ticket.id).catch(() => window.clearInterval(timer))
    }, every)
    return () => window.clearInterval(timer)
  }, [open, shown, ticket.id])

  const ask = async () => {
    setCode("")
    // Whether the confirmation asks a code: the Machine page's state says it.
    try {
      setNeedsCode(Boolean((await api.machine()).second_factor))
    } catch {
      setNeedsCode(false)
    }
    setAsking(true)
  }

  const start = async (): Promise<boolean> => {
    try {
      const given = await api.unblockOnMachine(ticket.id, code)
      setOpen(given)
      setShown(true)
      return true
    } catch (error) {
      toast.error(t("The machine did not open"), { description: refused(error) })
      return false
    }
  }

  const finish = async (done: boolean) => {
    setBusy(true)
    try {
      if (done) {
        await api.unblockedOnMachine(ticket.id)
        patchTicket(ticket.id, { column: "ready" })
        toast.success(t("Unblocked on the machine: run again"), { description: titleOf(ticket) })
      } else {
        await api.cancelUnblocking(ticket.id)
        toast.success(t("{{name}} is given back.", { name: titled(open?.profile ?? "") }), {
          description: t("The ticket stays blocked."),
        })
      }
      setShown(false)
      setOpen(null)
    } catch (error) {
      toast.error(done ? t("The ticket was not run again") : t("The profile was not given back"), {
        description: refused(error) || why(error),
      })
    } finally {
      setBusy(false)
    }
  }

  // Closed without either: the profile stays yours a while, and the ticket blocked.
  const hide = () => {
    setShown(false)
    if (open)
      toast(t("The {{name}} profile stays yours for {{minutes}} minutes", {
        name: titled(open.profile),
        minutes: String(open.minutes),
      }), { description: t("The ticket stays blocked. The same button shows the desktop again.") })
  }

  const profile = open ? titled(open.profile) : ""
  return (
    <>
      <Button
        variant={filled ? "default" : "outline"}
        size="sm"
        data-unblock-machine={ticket.id}
        title={t("Open the browser profile on the machine's desktop, at the page that stopped it, and take the hand.")}
        onClick={() => void ask()}
      >
        <MonitorPlay />
        {t("Unblock on the machine")}
      </Button>

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("Unblock “{{title}}” on the machine?", { title: titleOf(ticket) })}
        description={t(
          "Ponos takes the ticket's browser profile for you — no session opens it meanwhile — opens it on the machine's desktop at the page that stopped it, and shows the desktop here. It gives full control of the machine; the opening is written down, with your name and your address."
        )}
        confirm={t("Open it")}
        disabled={needsCode && code.replace(/\s/g, "").length !== 6}
        onConfirm={start}
      >
        {needsCode ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="unblock-code">{t("The code of your authenticator app")}</Label>
            <Input
              id="unblock-code"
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

      <Dialog open={Boolean(open && shown)} onOpenChange={(next) => (next ? null : hide())}>
        <DialogContent
          data-unblock-panel={ticket.id}
          className="flex h-[94dvh] w-[min(96vw,100rem)] flex-col gap-3 p-4 sm:max-w-none"
          // The keys and the clicks are the desktop's: Escape there is a captcha's, not the panel's.
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          closeLabel={t("Close")}
        >
          <DialogHeader className="pr-8">
            <DialogTitle>{t("Unblock on the machine — {{profile}}", { profile })}</DialogTitle>
            <DialogDescription className="line-clamp-1">{titleOf(ticket)}</DialogDescription>
          </DialogHeader>
          {open ? (
            <Alert data-unblock-banner>
              <TriangleAlert />
              <AlertTitle>{open.reason || t("A page stopped the session in the {{profile}} profile", { profile })}</AlertTitle>
              <AlertDescription>
                <p>
                  {open.ask ||
                    t("Get past it on the desktop below, then click « I'm done, run it again ».")}
                </p>
                {open.url ? (
                  <a
                    className="inline-flex items-center gap-1 break-all underline underline-offset-2"
                    href={open.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="size-3 shrink-0" />
                    {open.url}
                  </a>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="min-h-0 flex-1">
            <React.Suspense fallback={<p className="text-muted-foreground text-sm">{t("Reading the machine…")}</p>}>
              {open ? <MachineDesktop pass={open.pass} onClose={hide} className="h-full" /> : null}
            </React.Suspense>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void finish(false)} data-unblock-cancel>
              <Undo2 />
              {t("Cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void finish(true)} data-unblock-done>
              <RotateCcw />
              {t("I'm done, run it again")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
