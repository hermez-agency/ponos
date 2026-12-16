import * as React from "react"
import { ChevronRight, SearchX, TriangleAlert, X } from "lucide-react"
import {
  Link,
  ListCalendar,
  useCurrentViewResourceContext,
  useListViewContext,
  type ListComponentPropsInterface,
  type RowComponentPropsInterface,
  type RowInterface,
} from "react-resource-view"

import { EmptyState } from "@/components/console/empty-state"
import {
  OutcomeOf,
  ScheduleMark,
  ScheduleSheet,
  UnreviewedBadge,
  WaitingLink,
  setDrawnOrder,
  usePeek,
  usePeeked,
} from "@/components/console/schedule-panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import { money } from "@/lib/numbers"
import { grouped, walked, type MomentKey } from "@/lib/schedule-groups"
import { filtering } from "@/lib/schedule-search"
import { cn } from "@/lib/utils"
import { ideasHref } from "@/resources/ideas"
import {
  ActiveSwitch,
  DeleteButton,
  LaunchButton,
  NextOf,
  NoSchedule,
  ProjectOf,
  ReviewBadge,
  SchedulesCount,
  ruleSaid,
  scheduleHref,
  useSchedules,
  type ScheduleItem,
} from "@/resources/schedules"

/* Two of the schedules' layouts, read when one is first drawn rather than with
 * the page — the list opens beside its panel, and its first load has a weight
 * it answers for: see `resources/schedules.tsx`. */

/* -- under a project's tab ------------------------------------------------- */

/** The count over a project's tab, of that project's schedules — and nothing written in the address, which is the project's. */
export function ProjectSchedulesTop() {
  const { drawn, problem } = useSchedules()
  const project = String(useCurrentViewResourceContext().filter?.project ?? "")
  const mine = drawn && { ...drawn, schedules: drawn.schedules.filter((schedule) => schedule.project_id === project) }
  return (
    <>
      <SchedulesCount drawn={mine} problem={problem} />
      <ScheduleSheet />
    </>
  )
}

/* The empty line under a project: the project is the list's and not a search,
 * so clearing the search keeps it, and an empty list is that project's. A
 * workspace with nowhere to write a schedule says so, as the page does. */
export function NoProjectSchedule() {
  const { drawn } = useSchedules()
  const { filterContext } = useListViewContext()
  const project = String(filterContext.filter?.project ?? "")
  if (filtering({ ...filterContext.filter, project: "" }))
    return (
      <EmptyState
        icon={SearchX}
        title={t("No schedule matches")}
        action={
          <Button variant="outline" size="sm" onClick={() => filterContext.resetFilter(project ? { project } : {})}>
            <X />
            {t("Clear the search")}
          </Button>
        }
      >
        {t("Other words or another state, and they will be back.")}
      </EmptyState>
    )
  if (drawn && !drawn.database) return <NoSchedule />
  return (
    <EmptyState robot="sleep" title={t("Nothing repeats for this project yet")}>
      {t("A schedule made here makes its tickets for this project.")}
    </EmptyState>
  )
}

/* -- the list, by moment --------------------------------------------------- */

/* What the page is opened for: what is going to run, whether it works, and
 * whether it leaves without anybody reading it. One line per schedule, in the
 * groups of `lib/schedule-groups.ts` — the paused folded at the end — and on
 * each line its mark, its whole name, its project, when it fires next, how its
 * last ticket ended, what it cost this month, and its switch. A click on the
 * line opens it in the panel over the list (`ScheduleSheet`); the switch, the
 * play button and the link to a ticket that waits for an answer are their own
 * gestures, drawn over the line's button rather than in it.
 *
 * At every width the same line: the cells wrap under the name on a phone
 * rather than being folded into a table that scrolls sideways. */

const GROUP_SAID: Record<MomentKey, string> = {
  today: "Today",
  week: "This week",
  later: "Later",
  paused: "Paused",
}

/** The time `ScheduleGroups` reads "today" against, moved on every minute. */
function useNow(): Date {
  const [now, setNow] = React.useState(() => new Date())
  React.useEffect(() => {
    const every = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(every)
  }, [])
  return now
}

export function ScheduleGroups({ rows = [] }: ListComponentPropsInterface<ScheduleItem>) {
  const now = useNow()
  const found = rows.flatMap((row) => (row.data ? [row.data] : []))
  const groups = grouped(found, now)
  const order = walked(groups).join(",")
  React.useEffect(() => {
    setDrawnOrder(order ? order.split(",") : [])
    return () => setDrawnOrder(null)
  }, [order])
  return (
    <div data-schedule-groups className="flex w-full min-w-0 flex-col gap-5">
      {groups.length ? <ScheduleColumns /> : null}
      {groups.map((group) => (
        <MomentGroup key={group.key} moment={group.key} rows={group.rows} alone={groups.length === 1} />
      ))}
    </div>
  )
}

function MomentGroup({ moment, rows, alone }: { moment: MomentKey; rows: ScheduleItem[]; alone: boolean }) {
  const peeked = usePeeked()
  // The paused are folded unless they are all there is, or one of them is open.
  const [open, setOpen] = React.useState(moment !== "paused" || alone || rows.some((row) => row.id === peeked))
  const heading = `${t(GROUP_SAID[moment])} · ${rows.length}`
  return (
    <section data-schedule-group={moment} className="flex min-w-0 flex-col gap-1.5">
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-md px-1 text-xs font-semibold tracking-wide outline-none focus-visible:ring-[3px]"
        >
          <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
          {heading}
        </button>
      </h3>
      {open ? (
        <ul className="bg-card flex min-w-0 flex-col overflow-hidden rounded-xl border">
          {rows.map((schedule) => (
            <ScheduleLine key={schedule.id} schedule={schedule} />
          ))}
        </ul>
      ) : null}
    </section>
  )
}

const money2 = (value: number) => money(value, value >= 100 ? 0 : 2)

function ScheduleLine({ schedule }: { schedule: ScheduleItem }) {
  const { open } = usePeek()
  const peeked = usePeeked()
  const on = peeked === schedule.id
  const rule = ruleSaid(schedule)
  return (
    <li
      data-schedule-item
      data-id={schedule.id}
      data-selected={on || undefined}
      className={cn(
        "relative grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b px-3 py-2.5 last:border-b-0",
        "md:grid-cols-[2rem_minmax(0,1fr)_9.5rem_7.5rem_4.5rem_5.5rem]",
        "hover:bg-accent/40 transition-colors",
        on && "bg-accent/60 before:bg-primary before:absolute before:inset-y-0 before:left-0 before:w-0.5"
      )}
    >
      <ScheduleMark schedule={schedule} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {/* The line's own button, stretched over the whole line: what is drawn
              over it — the switch, the links — stays a gesture of its own. */}
          <button
            type="button"
            data-schedule-open
            aria-current={on || undefined}
            onClick={() => open(schedule.id)}
            className={cn(
              "min-w-0 text-left text-sm font-medium break-words outline-none",
              "after:absolute after:inset-0 after:content-['']",
              "focus-visible:after:ring-ring/50 focus-visible:after:ring-[3px] focus-visible:after:ring-inset"
            )}
          >
            {schedule.name}
          </button>
          <ReviewBadge schedule={schedule} />
          <UnreviewedBadge schedule={schedule} />
          {schedule.problem ? (
            <Badge variant="destructive" className="shrink-0 px-1.5 py-0 text-[0.65rem]" title={schedule.problem}>
              <TriangleAlert />
              {t("Problem")}
            </Badge>
          ) : null}
        </span>
        <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 text-xs">
          {schedule.project || schedule.project_id ? (
            <span className="min-w-0 break-words">
              <ProjectOf said={schedule.project} page={schedule.project_id} />
            </span>
          ) : null}
          {rule ? <span>{rule}</span> : null}
          <WaitingLink schedule={schedule} />
        </span>
        {/* Under the name where the columns do not fit. */}
        <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs md:hidden">
          <span className="[&_[data-slot=badge]]:text-[0.65rem]">
            <NextOf schedule={schedule} />
          </span>
          <OutcomeOf latest={schedule.latest} />
          <span className="tabular-nums" title={t("Cost this month")}>
            {money2(schedule.month_cost ?? 0)}
          </span>
        </span>
      </div>
      <span className="hidden text-xs md:block [&_[data-slot=badge]]:text-[0.65rem]" data-schedule-next-cell>
        <NextOf schedule={schedule} />
      </span>
      <span className="hidden text-xs md:block">
        <OutcomeOf latest={schedule.latest} />
      </span>
      <span className="text-muted-foreground hidden text-right text-xs tabular-nums md:block" title={t("Cost this month")}>
        {money2(schedule.month_cost ?? 0)}
      </span>
      <span className="relative z-10 flex items-center justify-end gap-1">
        <LaunchButton id={schedule.id} />
        <ActiveSwitch id={schedule.id} on={schedule.active} name={schedule.name} />
      </span>
    </li>
  )
}

/** The names of the columns, over the groups, where there are columns. */
function ScheduleColumns() {
  return (
    <div
      aria-hidden
      className="text-muted-foreground -mb-3 hidden grid-cols-[2rem_minmax(0,1fr)_9.5rem_7.5rem_4.5rem_5.5rem] gap-x-3 px-3.5 text-[0.7rem] md:grid"
    >
      <span />
      <span>{t("Schedule")}</span>
      <span>{t("Next launch")}</span>
      <span>{t("Last result")}</span>
      <span className="text-right">{t("This month")}</span>
      <span />
    </div>
  )
}

/* -- the calendar ---------------------------------------------------------- */

/* What the calendar lays out is not the rows. A row says one date — `Next` — and
 * a schedule that fires every day is on the calendar every day, so the rows are
 * unfolded into their launches first (`lib/occurrences.ts`, the runner's own
 * rule walked forward from the very `Next` the list shows): the ones to come,
 * and `Last` as the one that has happened, drawn greyed. A schedule that is
 * off has no launch to come, whatever date it was left with.
 *
 * An hourly one is twenty-four a day, which no cell holds: a day with four
 * launches or more of the same schedule is one event, "24 launches", and its
 * hours are in the window it opens.
 */
/* Brand Assets' stone (`--muted-foreground` of its dark theme), written out:
   the calendar appends an alpha to the colour, which only a hex survives. */
const PAST_COLOR = "#a8a29e"

export interface Launch {
  id: string
  "@id": string
  title: string
  when: string
  color?: string
  kind: "past" | "upcoming"
  schedule: string
  times: number[]
  cadence: string
  at: string
  day: string
  /** The search for ideas, which is drawn here to be seen and not to be changed. */
  ideas?: boolean
}

export const ScheduleCalendar = ({ rows }: ListComponentPropsInterface<ScheduleItem>) => {
  const { drawn } = useSchedules()
  const zone = drawn?.timezone
  // Read when the calendar is first drawn, not with the page: the table is
  // what the list opens on, and its first load has a weight it answers for.
  const [walk, setWalk] = React.useState<typeof import("@/lib/occurrences") | null>(null)
  React.useEffect(() => {
    void import("@/lib/occurrences").then(setWalk)
  }, [])
  const launches = React.useMemo(() => {
    if (!walk) return []
    const found = rows.map((row) => row.data)
    const byId = new Map(found.map((schedule) => [schedule.id, schedule]))
    const pass = drawn?.ideas_pass
    const own = walk.entries(found, Date.now(), walk.zoneOf(zone))
    // The scheduled search for ideas: the server walks its rule (a cron line has no
    // cadence to walk here) and the page draws the passes it is given, read only.
    const searching = pass && (pass.active || pass.last) ? walk.listed(pass.active ? pass.upcoming : [], pass.last) : []
    const ideas = searching.map((entry): RowInterface<Launch> => {
      const name = t("Ponos finds ideas")
      const several = entry.times.length > 1
      return {
        data: {
          id: entry.key,
          "@id": entry.key,
          title: several ? t("{{count}} launches · {{name}}", { name, count: String(entry.times.length) }) : name,
          when: new Date(entry.start).toISOString(),
          color: entry.kind === "past" ? PAST_COLOR : undefined,
          kind: entry.kind,
          schedule: entry.schedule,
          times: entry.times,
          cadence: "",
          at: "",
          day: "",
          ideas: true,
        },
      }
    })
    const calendar = own.map((entry): RowInterface<Launch> => {
      const schedule = byId.get(entry.schedule)!
      const folded = entry.times.length > 1
      return {
        data: {
          id: entry.key,
          "@id": entry.key,
          title: folded
            ? t("{{count}} launches · {{name}}", { name: schedule.name, count: String(entry.times.length) })
            : schedule.name,
          when: new Date(entry.start).toISOString(),
          color: entry.kind === "past" ? PAST_COLOR : undefined,
          kind: entry.kind,
          schedule: schedule.id,
          times: entry.times,
          cadence: schedule.cadence,
          at: schedule.at,
          day: schedule.day,
        },
      }
    })
    return [...calendar, ...ideas]
  }, [rows, zone, walk, drawn?.ideas_pass])
  return <ListCalendar rows={launches} />
}

const hour = (instant: number) =>
  new Date(instant).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false })

/* The window over a launch is a portal, but React still bubbles its clicks and
 * keys up to the day cell it was opened from — which, since react-resource-view
 * 2.0, opens a new schedule on that day: "Open the schedule" opened a blank one. */
const stop = (event: React.SyntheticEvent) => event.stopPropagation()

/** What the window over a launch says: whether it has happened, when, and the way to the schedule. */
export const LaunchPreview = (props: RowComponentPropsInterface<Launch>) => (
  <div className="contents" onClick={stop} onKeyDown={stop}>
    <Preview {...props} />
  </div>
)

const Preview = ({ row }: RowComponentPropsInterface<Launch>) => {
  const launch = row?.data
  const { drawn } = useSchedules()
  const { open } = usePeek()
  if (!launch) return null
  if (launch.ideas)
    return (
      <div className="flex w-full flex-col gap-2 text-sm" data-slot="ideas-pass-launch">
        <p className="text-muted-foreground text-xs">
          {launch.kind === "past" ? t("Last pass: it has happened.") : t("Due: Ponos looks for ideas then.")}
        </p>
        {launch.times.length > 1 ? (
          <p className="font-mono text-xs leading-relaxed">{launch.times.map(hour).join(" · ")}</p>
        ) : null}
        <Link to={ideasHref()} className="text-primary underline-offset-2 hover:underline">
          {t("Change it in the Ideas page's Settings")}
        </Link>
      </div>
    )
  return (
    <div className="flex w-full flex-col gap-2 text-sm">
      <p className="text-muted-foreground text-xs">
        {launch.kind === "past" ? t("Last launch.") : t("Next launch.")}
        {launch.cadence ? ` ${t(launch.cadence)}` : ""}
      </p>
      {launch.times.length > 1 ? (
        <p className="font-mono text-xs leading-relaxed">{launch.times.map(hour).join(" · ")}</p>
      ) : null}
      <Link
        to={scheduleHref(launch.schedule)}
        onClick={(event: React.MouseEvent) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          // The same panel as a line of the list: the calendar stays behind it.
          event.preventDefault()
          open(launch.schedule)
        }}
        className="text-primary underline-offset-2 hover:underline"
      >
        {t("Open the schedule")}
      </Link>
      <span className="flex">
        <DeleteButton id={launch.schedule} name={drawn?.schedules.find((schedule) => schedule.id === launch.schedule)?.name ?? ""} className="w-auto px-2" />
      </span>
    </div>
  )
}
