import * as React from "react"
import { useLocation, useRouter } from "@tanstack/react-router"
import {
  ArrowLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitPullRequest,
  MessageCircleQuestion,
} from "lucide-react"
import { ActionList } from "react-data-form"
import { Link, ViewResourceContextProvider, useCurrentViewResourceContext } from "react-resource-view"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api, why } from "@/lib/api"
import { useFrench, useT } from "@/lib/i18n"
import { money, number } from "@/lib/numbers"
import { locale } from "@/lib/recurrence"
import { beside, grouped, walked } from "@/lib/schedule-groups"
import type {
  Schedule,
  ScheduleActivity,
  ScheduleRun,
  ScheduleTicket,
  ScheduleTicketBrief,
  StatisticsDay,
} from "@/lib/types"
import { cn } from "@/lib/utils"
import { RUN_WORDS, workflowFrench } from "@/lib/workflow-words"
import { projectHref, useProjects } from "@/resources/projects"
import { goalHref } from "@/resources/goals"
import {
  ActivateButton,
  ActiveSwitch,
  ReviewBadge,
  DeleteButton,
  LaunchButton,
  Moment,
  NextOf,
  ProjectOf,
  load,
  ruleSaid,
  scheduleHref,
  schedules,
  schedulesHref,
  type ScheduleItem,
  useSchedules,
} from "@/resources/schedules"
import { ticketHref, tickets } from "@/resources/tickets"
import { workflowHref, workflowRunHref } from "@/resources/workflows"

import { ActivityChart } from "./activity-chart"
import { EmptyState } from "./empty-state"
import { Panel } from "./frame"
import { ProjectThumb } from "./project-picture"
import { SidePanel, useOpensOverTheList } from "./record-window"
import { Robot } from "./robot"
import { Tile } from "./tile"
import { SEED, ago, columnTitle, lasted, reachable } from "./ticket-bits"

/* A schedule, opened: over the list in a panel at its right edge — Notion's
 * "side peek" — or on a page of its own. The same content in the same order
 * both ways (`ScheduleDetail`): what it is, when it fires, how its last ticket
 * ended, whether its tickets leave without a review, what they cost this month,
 * then what it asks for every time. The figures and the chart come after, in a
 * tab of their own: they answer "how has it gone", which is not the first
 * question the page is opened with.
 *
 * The panel is the ticket's shell (`SidePanel`), without its veil: the list
 * stays in use beside it. It is written in the address (`&schedule=<id>`), pushed: a link to it
 * is a link to that schedule over the list, and Back closes it — as Back from
 * the full page comes back to it. It sits over the list rather than beside it,
 * so the list keeps its width, its scroll and its row marked; a click beside it,
 * Escape or its cross closes it, and the focus goes back to the row. Previous
 * and next walk the list as it is drawn — its groups, its search — without
 * closing it, from its buttons or the arrows of the keyboard.
 *
 * What a schedule made is asked of the server when it is opened, and again when
 * its `Last` moves — a launch, a pass: see `web/lineage.py`. Its mission and
 * settings are the form of its `update` view, written in place both ways.
 */

const PEEKED = "schedule"
// Not `tab`: under a project's page the project's own tab is `tab`.
const PANE = "pane"

/** The address, with these parameters changed — an empty one taken out. */
function addressWith(pathname: string, searchStr: string, changes: Record<string, string>): string {
  const kept = searchStr
    .replace(/^\?/, "")
    .split("&")
    .filter((part) => part && !(part.split("=")[0] in changes))
  const added = Object.entries(changes)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
  return `${pathname}?${[...kept, ...added].join("&")}`
}

/** The schedule open in the panel, by its id; empty when none is. */
export function usePeeked(): string {
  return new URLSearchParams(useLocation().searchStr).get(PEEKED) ?? ""
}

/** What a ticket opened from here keeps in the address: the panel it was opened from, behind its window. */
function useKeptPeek(): string {
  const id = usePeeked()
  return id ? `${PEEKED}=${id}` : ""
}

/* Whether the panel was put in the address by a push of ours: then closing it
 * is Back, which a reload or a pasted link has none of. */
let pushed = false

/* The row the panel was last opened from, for the focus to come back to. */
let opener = ""

const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[data-schedule-item][data-id="${CSS.escape(id)}"] [data-schedule-open]`)

/* The panel is named in the address, and the list under it stays scrolled where
 * it was: `history.push` and `replace` would have the router put the page at
 * the top. */

/** Open a schedule in the panel, walk to another, or close it. */
export function usePeek(): { open: (id: string) => void; close: () => void } {
  const { pathname, searchStr } = useLocation()
  const router = useRouter()
  const current = new URLSearchParams(searchStr).get(PEEKED) ?? ""
  return {
    open: (id: string) => {
      opener = id
      const to = addressWith(pathname, searchStr, { [PEEKED]: id, [PANE]: "" })
      // From one schedule to the next is not a step to go back through.
      if (current) return void router.navigate({ to, replace: true, resetScroll: false })
      pushed = true
      void router.navigate({ to, resetScroll: false })
    },
    close: () => {
      const back = opener || current
      if (pushed) {
        pushed = false
        router.history.back()
      } else {
        const to = addressWith(pathname, searchStr, { [PEEKED]: "", [PANE]: "" })
        void router.navigate({ to, replace: true, resetScroll: false })
      }
      // Once the list has the address without the panel.
      window.setTimeout(() => rowOf(back)?.focus(), 0)
    },
  }
}

/** The tab the detail is on, by its name in the address, and the hand that changes it. */
function usePane(): [string, (tab: string) => void] {
  const { pathname, searchStr } = useLocation()
  const router = useRouter()
  const tab = new URLSearchParams(searchStr).get(PANE) ?? ""
  const pick = (value: string) =>
    void router.navigate({ to: addressWith(pathname, searchStr, { [PANE]: value }), replace: true, resetScroll: false })
  return [tab, pick]
}

/* -- the order the panel walks ------------------------------------------------- */

/* The ids as the list last drew them, published by the list: the panel walks
 * what is on the screen, search and groups included. Under the calendar there
 * is no list: every schedule then, in the list's order. */
let drawnOrder: string[] | null = null

export function setDrawnOrder(order: string[] | null) {
  drawnOrder = order
}

function useOrder(): string[] {
  const { drawn } = useSchedules()
  if (drawnOrder) return drawnOrder
  return walked(grouped(drawn?.schedules ?? [], new Date()))
}

/* -- the panel ----------------------------------------------------------------- */

const OUTSIDE_IGNORED = [
  "[data-schedule-sheet]",
  "[data-schedule-item]",
  "[role=dialog]",
  "[role=alertdialog]",
  "[role=menu]",
  "[role=listbox]",
  "[data-radix-popper-content-wrapper]",
  "[data-sonner-toaster]",
].join(",")

/** Whether something drawn over the page — a window, a confirmation — has the keyboard rather than the panel. */
const somethingOver = () => Boolean(document.querySelector("[role=dialog]:not([data-schedule-sheet]), [role=alertdialog]"))

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest("[role=tablist]") !== null)

export function ScheduleSheet() {
  const t = useT()
  const id = usePeeked()
  const { drawn } = useSchedules()
  const found = drawn?.schedules.find((schedule) => schedule.id === id)
  const { open, close } = usePeek()
  const order = useOrder()
  const previous = beside(order, id, -1)
  const next = beside(order, id, 1)
  const body = React.useRef<HTMLDivElement>(null)
  const latest = React.useRef({ open, close, previous, next })
  React.useLayoutEffect(() => {
    latest.current = { open, close, previous, next }
  })
  // A link opened cold: the rows are read for it.
  React.useEffect(() => {
    if (id && !drawn) void load().catch(() => undefined)
  }, [id, drawn])
  // Opened, or walked to another: the panel starts at its top, and has the focus.
  const shown = Boolean(found)
  React.useEffect(() => {
    if (!id) return
    body.current?.scrollTo({ top: 0 })
    body.current?.closest<HTMLElement>("[data-schedule-sheet]")?.focus({ preventScroll: true })
  }, [id, shown])
  React.useEffect(() => {
    if (!id) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || somethingOver()) return
      const { open, previous, next } = latest.current
      if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !typing(event.target)) {
        const to = event.key === "ArrowUp" ? previous : next
        if (!to || event.altKey || event.ctrlKey || event.metaKey) return
        event.preventDefault()
        open(to)
      }
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element) || target.closest(OUTSIDE_IGNORED) || somethingOver()) return
      latest.current.close()
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointer)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointer)
    }
  }, [id])
  if (!id) return null
  return (
    <SidePanel
      modal={false}
      // Not a window over the page: the list beside it is in use, and what
      // asks whether a dialog is open (the palette, the search) must not count it.
      role="complementary"
      data-schedule-sheet
      eyebrow={t("Schedule")}
      title={found?.name ?? ""}
      description={found && hasLinks(found) ? <ScheduleLinks schedule={found} /> : undefined}
      fallbackTitle={t("Schedule")}
      href={scheduleHref(id)}
      // The full page is a step forward from the panel: Back comes back to it.
      onFullPage={() => {
        pushed = false
      }}
      onClose={close}
      bodyRef={body}
      // Escape is the panel's only when nothing is drawn over it; a click
      // beside it is judged here above, where the list's rows are spared.
      onEscapeKeyDown={(event) => somethingOver() && event.preventDefault()}
      onInteractOutside={(event) => event.preventDefault()}
      // The focus goes back to the row, by `close`.
      onCloseAutoFocus={(event) => event.preventDefault()}
      actions={
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => open(previous)}
            disabled={!previous}
            aria-label={t("Previous schedule")}
            title={t("Previous schedule")}
            data-schedule-previous
          >
            <ChevronUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => open(next)}
            disabled={!next}
            aria-label={t("Next schedule")}
            title={t("Next schedule")}
            data-schedule-next
          >
            <ChevronDown />
          </Button>
        </>
      }
    >
      {found ? (
        <ScheduleDetail key={id} schedule={found} />
      ) : drawn ? (
        <EmptyState robot="sleep" title={t("This schedule is no longer on the board.")}>{null}</EmptyState>
      ) : (
        <Waiting />
      )}
    </SidePanel>
  )
}

/* -- the full page --------------------------------------------------------------- */

/** A schedule's own page: the same content as the panel, the same form. */
export function SchedulePage() {
  const t = useT()
  const context = useCurrentViewResourceContext()
  const id = String(context.id ?? "")
  const { drawn } = useSchedules()
  // Read on the way in, held rows or not: an execution it launched moves without a word to the list.
  React.useEffect(() => {
    void load().catch(() => undefined)
  }, [id])
  // The rows the list holds, fresher than the page read on the way in: a switch
  // pressed here is said at once.
  const schedule = drawn?.schedules.find((one) => one.id === id) ?? (context.data as ScheduleItem | undefined)
  if (!schedule)
    return context.error ? (
      <EmptyState robot="sleep" title={t("This schedule is no longer on the board.")}>{null}</EmptyState>
    ) : (
      <Waiting />
    )
  return (
    <div data-schedule-page className="mx-auto w-full max-w-3xl">
      <ScheduleDetail schedule={schedule} full />
    </div>
  )
}

/** The page's header: the way back and the name, where the package's own drew an Edit button and a Remove one beside it — the form is already editable, and deleting is said once, in the body. */
export function ScheduleTitle() {
  const t = useT()
  const context = useCurrentViewResourceContext()
  const { drawn } = useSchedules()
  const id = String(context.id ?? "")
  const schedule = drawn?.schedules.find((one) => one.id === id) ?? (context.data as ScheduleItem | undefined)
  return (
    <header data-slot="admin-header" className="mb-4 w-full">
      <div className="border-border border-b pb-4">
        <Link
          to={schedulesHref()}
          className="text-muted-foreground hover:text-foreground mb-1.5 inline-flex items-center gap-1 text-sm transition-colors"
        >
          <ArrowLeft className="size-4" />
          {t("Schedules")}
        </Link>
        <h2 className="min-w-0 text-2xl font-semibold tracking-tight break-words">{schedule?.name ?? t("Schedule")}</h2>
      </div>
    </header>
  )
}

/* -- what both say ------------------------------------------------------------- */

/** What a schedule is recognised by: its project's icon, or a calendar where it has none. */
export function ScheduleMark({ schedule, className }: { schedule: Pick<Schedule, "project_id" | "project" | "name">; className?: string }) {
  const known = useProjects()
  const project = known?.projects.find((one) => one.id === schedule.project_id)
  if (!project)
    return (
      <span
        aria-hidden
        className={cn("bg-muted text-muted-foreground inline-flex size-8 shrink-0 items-center justify-center rounded-lg border", className)}
      >
        <CalendarClock className="size-1/2" />
      </span>
    )
  return <ProjectThumb project={project} className={cn("size-8", className)} />
}

const OUTCOME_SAID: Record<ScheduleTicketBrief["outcome"], { label: string; seed: string }> = {
  done: { label: "Succeeded", seed: SEED.done ?? "bg-success" },
  blocked: { label: "Blocked", seed: SEED.blocked ?? "bg-warning" },
  failed: { label: "Failed", seed: SEED.failed ?? "bg-destructive" },
  cancelled: { label: "Cancelled", seed: SEED.cancelled ?? "bg-muted-foreground" },
  running: { label: "In progress", seed: SEED.running ?? "bg-primary" },
}

/** How the last ticket ended, as a dot and a word. */
export function OutcomeOf({ latest }: { latest?: ScheduleTicketBrief | null }) {
  const t = useT()
  if (!latest) return <span className="text-muted-foreground">{t("never yet")}</span>
  const said = OUTCOME_SAID[latest.outcome] ?? OUTCOME_SAID.running
  return (
    <span data-schedule-outcome={latest.outcome} className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn("size-2 rounded-full", said.seed)} />
      {t(said.label)}
    </span>
  )
}

/** How its last occurrence ended: the last ticket, or the last execution of its workflow. */
export function LastOf({ schedule }: { schedule: Pick<Schedule, "workflow" | "latest" | "last_run"> }) {
  const t = useT()
  useFrench(workflowFrench)
  if (!schedule.workflow) return <OutcomeOf latest={schedule.latest} />
  const run = schedule.last_run
  if (!run) return <span className="text-muted-foreground">{t("never yet")}</span>
  return (
    <Link to={workflowRunHref(run.id)} data-schedule-last-run={run.status} className="relative z-10 whitespace-nowrap underline-offset-2 hover:underline">
      {t(RUN_WORDS[run.status])}
    </Link>
  )
}

/** Its tickets leave without anybody reading them: said where it cannot be missed. */
export function UnreviewedBadge({ schedule }: { schedule: Pick<Schedule, "unreviewed"> }) {
  const t = useT()
  if (!schedule.unreviewed) return null
  return (
    <Badge
      variant="outline"
      data-schedule-unreviewed
      className="border-warning/50 text-warning shrink-0 px-1.5 py-0 text-[0.65rem]"
      title={t("Each ticket is validated as soon as its session succeeds, without waiting for your review.")}
    >
      {t("Leaves without review")}
    </Badge>
  )
}

/** One of its tickets waits for your answer: the way straight to it. */
export function WaitingLink({ schedule, className }: { schedule: Pick<Schedule, "waiting">; className?: string }) {
  const t = useT()
  const waiting = schedule.waiting
  const open = useOpensOverTheList(tickets, "read", waiting?.id ?? "", useKeptPeek())
  if (!waiting) return null
  return (
    <Link
      to={ticketHref(waiting.id)}
      onClick={open}
      data-schedule-waiting
      title={waiting.title}
      className={cn(
        "border-warning/40 bg-warning/10 text-warning relative z-10 inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium hover:underline",
        className
      )}
    >
      <MessageCircleQuestion className="size-3.5 shrink-0" />
      <span className="truncate">{t("Waits for your answer")}</span>
    </Link>
  )
}

const dollars = (value: number) => money(value, value >= 100 ? 0 : 2)

/* The validation word of a schedule, said as the form says it. */
const REVIEW_SAID: Record<string, string> = { "": "As the project", forced: "Never", free: "Always" }

export function ScheduleDetail({ schedule, full = false }: { schedule: Schedule; full?: boolean }) {
  const t = useT()
  const read = useActivity(schedule.id, schedule.last)
  const activity = read?.activity
  return (
    <section data-schedule-panel className="flex min-w-0 flex-col gap-5">
      <ScheduleHead schedule={schedule} full={full} />
      {schedule.problem ? (
        <Alert variant="destructive">
          <AlertDescription>{schedule.problem}</AlertDescription>
        </Alert>
      ) : null}
      {schedule.goal_lost ? (
        <Alert data-schedule-goal-lost>
          <AlertDescription>{t("Its goal is gone or over: its tickets are born without one.")}</AlertDescription>
        </Alert>
      ) : null}
      {schedule.workflow_lost ? (
        <Alert data-schedule-workflow-lost>
          <AlertDescription>{t("Its workflow was deleted: it launches nothing.")}</AlertDescription>
        </Alert>
      ) : null}
      <Facts schedule={schedule} />
      {read?.problem ? (
        <p className="text-warning border-warning/30 bg-warning/10 rounded-xl border px-4 py-2.5 text-sm">
          {read.problem}
        </p>
      ) : null}
      <ScheduleTabs schedule={schedule} activity={activity} />
    </section>
  )
}

/* -- the header ------------------------------------------------------------- */

const hasLinks = (schedule: Schedule) =>
  Boolean(schedule.project_id || (schedule.goal_id && schedule.goal && !schedule.goal_lost) || reachable(schedule.url))

/** The project it works for, the goal it serves, its page on the board. */
function ScheduleLinks({ schedule }: { schedule: Schedule }) {
  const t = useT()
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {schedule.project_id ? (
        <Link
          to={projectHref(schedule.project_id)}
          data-schedule-project
          className="hover:text-foreground underline-offset-2 hover:underline"
        >
          <ProjectOf said={schedule.project} page={schedule.project_id} />
        </Link>
      ) : null}
      {schedule.goal_id && schedule.goal && !schedule.goal_lost ? (
        <Link
          to={goalHref(schedule.goal_id)}
          data-schedule-goal
          className="hover:text-foreground underline-offset-2 hover:underline"
        >
          {schedule.goal}
        </Link>
      ) : null}
      {reachable(schedule.url) ? (
        <a
          href={schedule.url}
          target="_blank"
          rel="noreferrer noopener"
          className="hover:text-foreground inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
        >
          {t("Open the schedule's page on the board")}
          <ExternalLink className="size-3" />
        </a>
      ) : null}
    </span>
  )
}

/* On the full page: its mark, whether its tickets leave without a review, the
 * project it works for and the goal it serves — the layout's header
 * (`ScheduleTitle`) already says the name. In the panel the shell's header says
 * the name and the links. Under them, both ways, what can be done to it: the
 * switch, run it now, delete. */
function ScheduleHead({ schedule, full }: { schedule: Schedule; full: boolean }) {
  const t = useT()
  return (
    <header className="flex flex-col gap-3">
      {full ? (
        <>
          <ScheduleMark schedule={schedule} className="size-12" />
          <div className="min-w-0">
            <ReviewBadge schedule={schedule} />
            <p className="text-muted-foreground mt-1 text-sm">
              <ScheduleLinks schedule={schedule} />
            </p>
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label className="mr-1 flex items-center gap-2 text-sm">
          <ActiveSwitch id={schedule.id} on={schedule.active} name={schedule.name} />
          <span className={cn(!schedule.active && "text-muted-foreground")}>
            {schedule.active ? t("Active") : t("Paused")}
          </span>
        </label>
        <ActivateButton schedule={schedule} />
        <LaunchButton id={schedule.id} labelled />
        <DeleteButton id={schedule.id} name={schedule.name} labelled />
        {full ? null : <ReviewBadge schedule={schedule} />}
      </div>
    </header>
  )
}

/* -- the facts ------------------------------------------------------------------ */

function Fact({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", wide && "sm:col-span-2")}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  )
}

/* What the page is opened for, in the order it is asked: when, how it went, and
 * whether anybody reads what it makes. */
function Facts({ schedule }: { schedule: Schedule }) {
  const t = useT()
  const latest = schedule.latest
  const open = useOpensOverTheList(tickets, "read", latest?.id ?? "", useKeptPeek())
  return (
    <dl data-schedule-facts className="bg-card grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border p-4 sm:grid-cols-2">
      <Fact label={t("Cadence")}>{ruleSaid(schedule) || "—"}</Fact>
      <Fact label={t("Next launch")}>
        <NextOf schedule={schedule} />
      </Fact>
      <Fact label={t("Last result")} wide>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {schedule.workflow ? <LastOf schedule={schedule} /> : <OutcomeOf latest={latest} />}
          {latest ? (
            <Link
              to={ticketHref(latest.id)}
              onClick={open}
              data-schedule-latest
              className="min-w-0 truncate underline-offset-2 hover:underline"
              title={latest.title}
            >
              {latest.public_id ? `${latest.public_id} · ` : ""}
              {latest.title}
            </Link>
          ) : null}
          <WaitingLink schedule={schedule} />
        </span>
      </Fact>
      <Fact label={t("Review")}>
        <span className="flex flex-wrap items-center gap-2" data-schedule-review-said>
          {schedule.unreviewed ? <UnreviewedBadge schedule={schedule} /> : t("Waits for your review")}
          <span className="text-muted-foreground text-xs">{t(REVIEW_SAID[schedule.validation ?? ""] ?? "As the project")}</span>
        </span>
      </Fact>
      {schedule.workflow ? (
        <Fact label={t("Workflow")}>
          {schedule.workflow_lost ? (
            <span className="text-muted-foreground">{t("deleted")}</span>
          ) : (
            <Link to={workflowHref(schedule.workflow)} data-schedule-workflow className="underline-offset-2 hover:underline">
              {schedule.workflow_name}
            </Link>
          )}
        </Fact>
      ) : (
        <Fact label={t("Model")}>{schedule.model || <span className="text-muted-foreground">{t("the runner's model")}</span>}</Fact>
      )}
      <Fact label={t("This month")}>
        <span data-schedule-month-cost className="tabular-nums">
          {dollars(schedule.month_cost ?? 0)}
        </span>
      </Fact>
    </dl>
  )
}

/* -- the mission ---------------------------------------------------------------- */

/* The whole form — the mission and every setting with it, saved together, the
 * same save as the window's — in the panel as on the full page: one view of a
 * schedule, written wherever it is opened. */
function Mission({ schedule }: { schedule: Schedule }) {
  const t = useT()
  return (
    <div data-schedule-settings className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{t("Mission and settings")}</h3>
      <ViewResourceContextProvider resource={schedules} resourceAction={ActionList.update} id={schedule.id} />
    </div>
  )
}

/** What a schedule made, read when it is opened and again when its last pass moves. */
function useActivity(id: string, last: string) {
  const [read, setRead] = React.useState<{ activity?: ScheduleActivity; problem?: string } | null>(null)
  React.useEffect(() => {
    let current = true
    api
      .scheduleActivity(id)
      .then((activity) => current && setRead({ activity }))
      .catch((error) => current && setRead({ problem: why(error) }))
    return () => {
      current = false
    }
  }, [id, last])
  return read
}

/* -- the figures ------------------------------------------------------------ */

const percent = (rate: number) => `${Math.round(rate * 100)} %`

/* The columns a schedule's tickets are told by: the four the eye looks for,
 * and failed apart from cancelled — one went wrong, the other was let go. */
const STANDING: { key: string; label: string; columns: string[]; seed: string }[] = [
  { key: "done", label: "Done", columns: ["done"], seed: "bg-muted-foreground" },
  {
    key: "running",
    label: "In progress",
    columns: ["draft", "ready", "running", "review", "validated"],
    seed: SEED.running,
  },
  { key: "blocked", label: "Blocked", columns: ["blocked"], seed: SEED.blocked },
  { key: "failed", label: "Failed", columns: ["failed"], seed: SEED.failed },
  { key: "cancelled", label: "Cancelled", columns: ["cancelled"], seed: SEED.cancelled },
]

const shortDay = (point: StatisticsDay) =>
  new Date(`${point.day}T00:00:00`).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" })

function Figures({ schedule, activity }: { schedule: Schedule; activity: ScheduleActivity }) {
  const t = useT()
  const { totals } = activity
  const counts = new Map(activity.statuses.map((status) => [status.key as string, status.count]))
  // The chart adds up what the weeks cost, as the dashboard's does its days.
  const points = React.useMemo(() => {
    let spent = 0
    return activity.weeks.map((week): StatisticsDay => {
      spent += week.cost
      return { day: week.week, created: week.tickets, closed: week.done, open: week.open, cost: spent }
    })
  }, [activity.weeks])
  return (
    <div data-schedule-figures className="flex min-w-0 flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Tile label={t("Tickets")} value={number(totals.tickets)} note={t("made by this schedule")}>
          <p data-schedule-statuses className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[0.7rem] tabular-nums">
            {STANDING.map((standing) => {
              const count = standing.columns.reduce((sum, column) => sum + (counts.get(column) ?? 0), 0)
              return count ? (
                <span key={standing.key} className="inline-flex items-center gap-1" title={t(standing.label)}>
                  <span className={cn("size-1.5 rounded-full", standing.seed)} />
                  {/* The column's name, then the count: "Done 3" agrees in
                      every language, where "3 done" is "3 terminés" in one. */}
                  {t(standing.label)} {count}
                </span>
              ) : null
            })}
          </p>
        </Tile>
        <Tile
          label={t("Spent")}
          value={dollars(totals.cost)}
          note={
            totals.average_cost === null
              ? t("no session has cost anything yet")
              : t("{{cost}} per run on average", { cost: dollars(totals.average_cost) })
          }
          more={t("The Cost of every ticket it made, added up; the average is over the tickets that have one.")}
        />
        <Tile
          label={t("Average duration")}
          value={totals.average_duration === null ? "—" : lasted(totals.average_duration)}
          note={t("per ticket, all its sessions counted")}
        />
        <Tile
          label={t("Success")}
          value={totals.success === null ? "—" : percent(totals.success)}
          note={t("done, of the tickets that finished")}
          more={t("Done over done, failed and cancelled: a ticket still open has not said yet how it ends.")}
        />
        <Tile
          label={t("Last run")}
          value={<Moment value={schedule.last} />}
          note={schedule.last ? ago(schedule.last) : t("never yet")}
        />
        <Tile label={t("Next run")} value={<NextOf schedule={schedule} />} />
      </div>
      {points.length ? (
        <Panel eyebrow={t("Tickets and cost, by week")} className="min-w-0" bodyClassName="pb-3">
          <ActivityChart
            points={points}
            labels={{ created: t("Tickets"), closed: t("Done"), open: t("Still open"), spent: t("Spent per week") }}
            label={t("Tickets made each week, how many of them are done or still open, and what they cost")}
            day={shortDay}
            longDay={(point) => t("Week of {{day}}", { day: shortDay(point) })}
            height={180}
          />
        </Panel>
      ) : null}
    </div>
  )
}

/* -- the tabs ---------------------------------------------------------------- */

/* Under the facts: the objective (the mission and its settings) first, then the
 * tickets it made — what it is opened for — then its passes, then its figures
 * and their chart, which answer "how has it gone". The tab is kept in the address (`&pane=runs`). */
const TABS = ["objective", "tickets", "runs", "statistics"] as const
type Tab = (typeof TABS)[number]

function ScheduleTabs({ schedule, activity }: { schedule: Schedule; activity?: ScheduleActivity }) {
  const t = useT()
  const [named, pick] = usePane()
  const tab: Tab = TABS.includes(named as Tab) ? (named as Tab) : "objective"
  return (
    <Tabs value={tab} onValueChange={pick} className="gap-4">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="objective" data-slot="schedule-objective-tab">
          {t("Objective")}
        </TabsTrigger>
        <TabsTrigger value="tickets" data-slot="schedule-tickets-tab">
          {t("Tickets")}
        </TabsTrigger>
        <TabsTrigger value="runs" data-slot="schedule-runs-tab">
          {t("Runs")}
        </TabsTrigger>
        <TabsTrigger value="statistics" data-slot="schedule-statistics-tab">
          {t("Statistics")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="objective">
        <Mission schedule={schedule} />
      </TabsContent>
      <TabsContent value="tickets">
        {activity ? <TicketList schedule={schedule} activity={activity} /> : <Waiting />}
      </TabsContent>
      <TabsContent value="runs">{activity ? <RunList activity={activity} workflow={Boolean(schedule.workflow)} /> : <Waiting />}</TabsContent>
      <TabsContent value="statistics">
        {activity ? (
          <Figures schedule={schedule} activity={activity} />
        ) : (
          <p className="text-muted-foreground flex items-center gap-3 text-sm">
            <Robot state="thinking" size={32} />
            {t("Counting the tickets…")}
          </p>
        )}
      </TabsContent>
    </Tabs>
  )
}

const Waiting = () => (
  <div className="flex flex-col gap-2">
    <Skeleton className="h-10 w-full" />
    <Skeleton className="h-10 w-full" />
  </div>
)

const dated = (at: string) => {
  const date = at ? new Date(at) : null
  if (!date || Number.isNaN(date.getTime())) return ""
  return `${new Intl.DateTimeFormat(locale()).format(date)} - ${date.toLocaleTimeString(locale(), {
    hour: "2-digit",
    minute: "2-digit",
  })}`
}

/** A column, as its dot and its name. */
function Standing({ column }: { column: string }) {
  if (!column) return null
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn("size-1.5 rounded-full", SEED[column] ?? "bg-muted-foreground")} />
      {columnTitle(column)}
    </span>
  )
}

function TicketList({ schedule, activity }: { schedule: Schedule; activity: ScheduleActivity }) {
  const t = useT()
  if (!activity.tickets.length)
    return (
      <EmptyState robot="sleep" title={t("No ticket yet")}>
        {schedule.active
          ? t("The first one is born at the next run, or now with “Run now”.")
          : t("Turn it on, or try it once with “Run now”.")}
      </EmptyState>
    )
  return (
    <div className="flex flex-col gap-3">
      <ul data-schedule-tickets className="overflow-hidden rounded-md border">
        {activity.tickets.map((ticket) => (
          <TicketRow key={ticket.id} ticket={ticket} />
        ))}
      </ul>
      {activity.matched ? (
        <p className="text-muted-foreground text-xs">
          {t(
            activity.matched > 1
              ? "{{count}} of them were recognised by their title and their date: they were made before Ponos kept the link."
              : "{{count}} of them was recognised by its title and its date: it was made before Ponos kept the link.",
            { count: String(activity.matched) }
          )}
        </p>
      ) : null}
    </div>
  )
}

/* One ticket: its title, the way into its window over the list — the schedule
 * kept in the address, so the panel is still there behind it and when it
 * closes — and under it where it stands, when it was born, what it cost and
 * took, and its pull request. */
function TicketRow({ ticket }: { ticket: ScheduleTicket }) {
  const t = useT()
  const open = useOpensOverTheList(tickets, "read", ticket.id, useKeptPeek())
  return (
    <li data-schedule-ticket className="flex min-w-0 flex-col gap-1 border-b px-3 py-2.5 text-sm last:border-b-0">
      <Link to={ticketHref(ticket.id)} onClick={open} className="truncate font-medium hover:underline" title={ticket.title}>
        {ticket.title}
      </Link>
      <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
        <Standing column={ticket.column} />
        <span title={ticket.created}>{dated(ticket.created)}</span>
        {ticket.cost !== null ? <span>{dollars(ticket.cost)}</span> : null}
        {ticket.duration ? <span>{lasted(ticket.duration)}</span> : null}
        {reachable(ticket.pull_request) ? (
          <a
            href={ticket.pull_request}
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-foreground inline-flex items-center gap-1 underline-offset-2 hover:underline"
          >
            <GitPullRequest className="size-3.5" />
            {t("Pull request")}
          </a>
        ) : null}
      </span>
    </li>
  )
}

const OUTCOME: Record<ScheduleRun["outcome"], { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  born: { label: "Ticket created", variant: "secondary" },
  launched: { label: "Run by hand", variant: "secondary" },
  skipped: { label: "Skipped", variant: "outline" },
  failed: { label: "Error", variant: "destructive" },
}

function RunList({ activity, workflow }: { activity: ScheduleActivity; workflow: boolean }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3">
      {activity.runs.length ? (
        <ul data-schedule-runs className="overflow-hidden rounded-md border">
          {activity.runs.map((run, index) => (
            <RunRow key={`${run.at}-${index}`} run={run} workflow={workflow} />
          ))}
        </ul>
      ) : (
        <EmptyState robot="sleep" title={t("No run yet")}>
          {t("Every pass that makes a ticket, or makes none, is written here.")}
        </EmptyState>
      )}
      <p className="text-muted-foreground text-xs">
        {activity.since
          ? t("Passes that made no ticket are kept since {{date}}.", { date: dated(activity.since) })
          : t("Passes that made no ticket are kept from this version on: the ones before were never recorded.")}
      </p>
    </div>
  )
}

function RunRow({ run, workflow }: { run: ScheduleRun; workflow: boolean }) {
  const t = useT()
  const open = useOpensOverTheList(tickets, "read", run.ticket, useKeptPeek())
  const said = OUTCOME[run.outcome]
  return (
    <li
      data-schedule-run={run.outcome}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 border-b px-3 py-2.5 text-sm last:border-b-0 sm:grid-cols-[9.5rem_auto_minmax(0,1fr)]"
    >
      <span className="text-muted-foreground text-xs tabular-nums sm:pt-0.5" title={run.at}>
        {dated(run.at)}
      </span>
      <span>
        <Badge variant={said.variant} className="whitespace-nowrap">
          {t(said.label)}
        </Badge>
      </span>
      <span className="col-span-2 flex min-w-0 flex-col gap-0.5 sm:col-span-1">
        {run.ticket ? (
          <>
            <Link to={ticketHref(run.ticket)} onClick={open} className="truncate hover:underline" title={run.title}>
              {run.title || run.ticket}
            </Link>
            <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
              <Standing column={run.column} />
              {run.inferred ? <span>{t("said from the ticket")}</span> : null}
            </span>
          </>
        ) : run.run ? (
          <Link to={workflowRunHref(run.run)} data-schedule-execution className="truncate hover:underline" title={run.title}>
            {run.title}
          </Link>
        ) : (
          <span className="text-muted-foreground text-xs">
            {run.outcome !== "skipped"
              ? run.reason
              : workflow
                ? t("The execution of the previous run was still open.")
                : t("The ticket of the previous run was still open.")}
          </span>
        )}
      </span>
    </li>
  )
}
