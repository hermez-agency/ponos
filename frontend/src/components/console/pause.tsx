import * as React from "react"
import { ChevronDown, Pause, PauseCircle, Play } from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useConsole } from "@/hooks/use-console"
import { api } from "@/lib/api"
import { useBoardWith } from "@/lib/board-store"
import { counted, currentLanguage, t, useFrench, useT } from "@/lib/i18n"
import { ENDS, type End, sameDay, untilOf } from "@/lib/pause"
import { canAct } from "@/lib/role"
import type { Board, RunnerPause } from "@/lib/types"

/* Ponos paused as a whole: the button beside the places, and the band over every page.
 *
 * The pause is the server's (`pause.py`): a file the daemon reads, so that a
 * pause outlives a restart and is the same whoever set it — this page, a
 * terminal (`ponos pause`), the MCP. The page only asks for it and draws what
 * the stream says (`pause` in `use-runner.ts`).
 *
 * Two modes. « Stop launching » lets the sessions in flight finish and is one
 * click; « Stop everything now » pauses them too, their work saved, and asks
 * first — the same weight as the Pause of a ticket, times every ticket in
 * progress. A length for both: until somebody resumes, an hour, tomorrow
 * morning, or a date.
 *
 * A module of its own, with its French beside it, fetched when it is drawn:
 * the first load of a French page is held to a budget (tests/test_release.py),
 * as `daemon-band.tsx` is. */

export const PAUSE_FRENCH: Record<string, string> = {
  Pause: "Pause",
  Resume: "Reprendre",
  "Pause Ponos": "Mettre Ponos en pause",
  "Stop launching": "Ne plus rien lancer",
  "Sessions in flight finish; nothing new starts.": "Les sessions en cours vont au bout ; rien de nouveau ne démarre.",
  "Stop everything now": "Tout arrêter maintenant",
  "Sessions in flight are paused too, their work saved.":
    "Les sessions en cours sont mises en pause aussi, leur travail sauvegardé.",
  "Until I resume": "Jusqu'à ce que je reprenne",
  "For an hour": "Pendant 1 h",
  "Until tomorrow 9:00": "Jusqu'à demain 9 h",
  "Until a date…": "Jusqu'à une date…",
  "Stop everything now?": "Tout arrêter maintenant ?",
  "Pause Ponos until a date": "Mettre Ponos en pause jusqu'à une date",
  "Each session in progress is paused: its work is saved on its branch and its ticket goes to Paused. They go back to Ready at the resume. Nothing new starts, nothing is merged or published until then.":
    "Chaque session en cours est mise en pause : son travail est sauvegardé sur sa branche et son ticket passe en « En pause ». Ils reviennent en « Prêt » à la reprise. Rien de nouveau ne démarre, rien n'est fusionné ni publié d'ici là.",
  "Nothing new starts, nothing is merged or published; sessions in flight finish. Ponos resumes on its own at that moment.":
    "Rien de nouveau ne démarre, rien n'est fusionné ni publié ; les sessions en cours vont au bout. Ponos reprend seul à ce moment.",
  "Resume at": "Reprendre le",
  "Stop everything": "Tout arrêter",
  "Ponos is paused": "Ponos est en pause",
  "Ponos could not be paused": "Ponos n'a pas pu être mis en pause",
  "Ponos is back at work": "Ponos reprend le travail",
  "Ponos could not be resumed": "Ponos n'a pas pu reprendre",
  "Ponos is paused since {{since}}, until {{until}}": "Ponos est en pause depuis {{since}}, jusqu'à {{until}}",
  "Ponos is paused since {{since}}, until somebody resumes it":
    "Ponos est en pause depuis {{since}}, jusqu'à ce que quelqu'un le relance",
  "{{count}} ready ticket waits": "{{count}} ticket prêt attend",
  "{{count}} ready tickets wait": "{{count}} tickets prêts attendent",
  "Nothing new starts, nothing is merged or published.": "Rien de nouveau ne démarre, rien n'est fusionné ni publié.",
  "{{count}} session was paused with it, and goes back to Ready at the resume.":
    "{{count}} session a été mise en pause avec lui, et repasse en « Prêt » à la reprise.",
  "{{count}} sessions were paused with it, and go back to Ready at the resume.":
    "{{count}} sessions ont été mises en pause avec lui, et repassent en « Prêt » à la reprise.",
  "paused by {{who}}": "mis en pause par {{who}}",
  "paused from the console": "mis en pause depuis la console",
  "paused from a terminal": "mis en pause depuis un terminal",
}

const words = () => Promise.resolve(PAUSE_FRENCH)

/** The same words, for what pauses and resumes from elsewhere — the palette. */
export const pauseWords = words

const END_WORDS: Record<End, string> = {
  manual: "Until I resume",
  hour: "For an hour",
  tomorrow: "Until tomorrow 9:00",
  date: "Until a date…",
}

const clocks = new Map<string, Intl.DateTimeFormat>()

/** A moment as somebody would say it: the hour today, the day too otherwise. */
export function clock(at: string, now = new Date()): string {
  const moment = new Date(at)
  if (Number.isNaN(moment.getTime())) return at
  const today = sameDay(moment, now)
  const key = `${currentLanguage()}|${today}`
  let format = clocks.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(
      currentLanguage(),
      today
        ? { hour: "2-digit", minute: "2-digit" }
        : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
    )
    clocks.set(key, format)
  }
  return format.format(moment)
}

function failed(title: string, error: unknown) {
  toast.error(t(title), { description: error instanceof Error ? error.message : String(error) })
}

/** Resume Ponos, said in a toast; whether it was. */
export async function resume(reload?: () => Promise<void>): Promise<boolean> {
  try {
    await api.resumeRunner()
  } catch (error) {
    failed("Ponos could not be resumed", error)
    return false
  }
  toast.success(t("Ponos is back at work"))
  await reload?.()
  return true
}

/** Pause Ponos, said in a toast; whether it was. */
export async function pause(mode: "drain" | "now", until: string, reload?: () => Promise<void>): Promise<boolean> {
  try {
    await api.pauseRunner(mode, until)
  } catch (error) {
    failed("Ponos could not be paused", error)
    return false
  }
  toast.success(t("Ponos is paused"))
  await reload?.()
  return true
}

type Asked = { mode: "drain" | "now"; end: End }

/** Pause, with its menu — or Resume, while Ponos is paused. Nothing for a reader. */
export function PauseButton() {
  const { runner, reloadState } = useConsole()
  const t = useT()
  const worded = useFrench(words)
  const [asked, setAsked] = React.useState<Asked | null>(null)
  const [picked, setPicked] = React.useState("")
  if (!worded || !runner || !canAct()) return null

  if (runner.pause) {
    return (
      <Button variant="outline" size="sm" onClick={() => void resume(reloadState)} data-slot="runner-resume">
        <Play />
        {t("Resume")}
      </Button>
    )
  }

  const choose = (mode: Asked["mode"], end: End) => {
    // One click for the gentle one: nothing in flight is touched, and Resume is beside it.
    if (mode === "drain" && end !== "date") {
      void pause(mode, untilOf(end), reloadState)
      return
    }
    setPicked("")
    setAsked({ mode, end })
  }

  const group = (mode: Asked["mode"]) =>
    ENDS.map((end) => (
      <DropdownMenuItem key={`${mode}-${end}`} onSelect={() => choose(mode, end)} data-end={end}>
        {t(END_WORDS[end])}
      </DropdownMenuItem>
    ))

  const now = asked?.mode === "now"
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label={t("Pause Ponos")} data-slot="runner-pause">
            <Pause />
            {t("Pause")}
            <ChevronDown className="opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span>{t("Stop launching")}</span>
            <span className="text-muted-foreground text-xs font-normal">
              {t("Sessions in flight finish; nothing new starts.")}
            </span>
          </DropdownMenuLabel>
          {group("drain")}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span>{t("Stop everything now")}</span>
            <span className="text-muted-foreground text-xs font-normal">
              {t("Sessions in flight are paused too, their work saved.")}
            </span>
          </DropdownMenuLabel>
          {group("now")}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={asked !== null}
        onOpenChange={(open) => (open ? undefined : setAsked(null))}
        title={now ? t("Stop everything now?") : t("Pause Ponos until a date")}
        description={
          now
            ? t(
                "Each session in progress is paused: its work is saved on its branch and its ticket goes to Paused. They go back to Ready at the resume. Nothing new starts, nothing is merged or published until then."
              )
            : t(
                "Nothing new starts, nothing is merged or published; sessions in flight finish. Ponos resumes on its own at that moment."
              )
        }
        confirm={now ? t("Stop everything") : t("Pause")}
        destructive={now}
        disabled={asked?.end === "date" && !untilOf("date", picked)}
        onConfirm={async () => (asked ? pause(asked.mode, untilOf(asked.end, picked), reloadState) : true)}
      >
        {asked?.end === "date" ? (
          <label className="flex flex-col gap-1.5 text-sm">
            <span>{t("Resume at")}</span>
            <Input
              type="datetime-local"
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
              data-slot="pause-until"
            />
          </label>
        ) : null}
      </ConfirmDialog>
    </>
  )
}

/* Who paused it: a person or an MCP client by their name; the console's own
 * token and `ponos pause` by where they were typed (`routes.py`, `__main__.py`). */
function pausedBy(who: string): string {
  if (who === "console") return t("paused from the console")
  if (who === "terminal") return t("paused from a terminal")
  return t("paused by {{who}}", { who })
}

const readyCount = (board: Board) => board.tickets.filter((ticket) => ticket.column === "ready").length

/* The pause, said over every page — as `daemon-band.tsx` says a daemon that is
 * off, in a colour of its own: nothing is broken, somebody chose this. */
export function PauseBand({ pause: held }: { pause: RunnerPause }) {
  const { reloadState } = useConsole()
  const t = useT()
  const worded = useFrench(words)
  const waiting = useBoardWith(readyCount)
  if (!worded) return null
  return (
    <Alert
      className="border-tr-violet/40 bg-tr-violet/10 [&>svg]:text-tr-violet"
      data-slot="pause-band"
    >
      <PauseCircle aria-hidden />
      <AlertTitle className="line-clamp-none">
        {held.until
          ? t("Ponos is paused since {{since}}, until {{until}}", {
              since: clock(held.since),
              until: clock(held.until),
            })
          : t("Ponos is paused since {{since}}, until somebody resumes it", { since: clock(held.since) })}
        {" — "}
        <span className="font-normal" data-slot="pause-band-count">
          {counted(waiting, "{{count}} ready ticket waits", "{{count}} ready tickets wait")}
        </span>
      </AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span>
          {t("Nothing new starts, nothing is merged or published.")}
          {held.stopped.length
            ? ` ${counted(
                held.stopped.length,
                "{{count}} session was paused with it, and goes back to Ready at the resume.",
                "{{count}} sessions were paused with it, and go back to Ready at the resume."
              )}`
            : ""}
          {held.by ? <span className="text-muted-foreground"> · {pausedBy(held.by)}</span> : null}
        </span>
        {canAct() ? (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => void resume(reloadState)}
            data-slot="pause-band-resume"
          >
            <Play />
            {t("Resume")}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
