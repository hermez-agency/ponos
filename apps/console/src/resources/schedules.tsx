import * as React from "react"
import {
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  ExternalLink,
  Loader2,
  Play,
  SearchX,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import {
  ActionList,
  SelectInputController,
  useFormContext,
  type FormInterface,
  type InputControllerComponentInterface,
} from "react-data-form"
import {
  createResourceCollection,
  createViewResource,
  generateLink,
  generateLinkByResource,
  Link,
  layout,
  useCurrentViewResourceContext,
  useListViewContext,
  useLocation,
  useNavigate,
  type ResourceDefinition,
  type RowInterface,
} from "react-resource-view"

import { ConfirmDialog } from "@/components/console/confirm-dialog"
import { EmptyState } from "@/components/console/empty-state"
import { listFilters } from "@/components/console/filter-bar"
import { EffortInputController, ModelInputController } from "@/components/console/model-input-lazy"
import { MarkdownInputController } from "@/components/console/markdown-editor"
import { choiceWord } from "@/components/console/ticket-bits"
import {
  DayInputController,
  RecurrenceFields,
  RecurrenceFoot,
  SegmentsInputController,
  TimeInputController,
} from "@/components/console/recurrence-dialog-lazy"
import { GoalOfInputController, OnInputController, PillsInputController, ProjectInputController } from "@/components/console/new-ticket-lazy"
import { PriorityInputController } from "@/components/console/priority"
import { recordWindow, useOpensOverTheList } from "@/components/console/record-window"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ApiError, api, why } from "@/lib/api"
import { t } from "@/lib/i18n"
import { count, number } from "@/lib/numbers"
import { readScore } from "@/lib/priority"
import { locale, ruleOf } from "@/lib/recurrence"
import { layoutOf, useLayoutInTheAddress } from "@/lib/resource-view"
import { useRoute } from "@/lib/router"
import { setRunnerZone } from "@/lib/runner-zone"
import { STATES, filtering, keeps } from "@/lib/schedule-search"
import type { Schedule, Schedules } from "@/lib/types"
import { canAct, readOnly } from "@/lib/role"
import type { Launch } from "@/components/console/schedule-lists"
import { PROJECTS, projectHref, projectsOnce, projectsRead, useProjects } from "@/resources/projects"
import { projectChoices, ticketHref } from "@/resources/tickets"

/* What comes back on its own, declared once for react-resource-view.
 *
 * It used to be a pane of its own: cards drawn here, a form written here, a
 * date formatted here into "in 6 days". Every one of those already exists in
 * the package the board and the projects are drawn with — so a schedule is a
 * resource like them, and what draws it is the package's table, its calendar,
 * its form and its empty page. Nothing on this screen is styled twice.
 *
 * Two layouts, and the pair is the point. **A table** to compare them, and to
 * turn one off: `Active` is the one cell that is not read-only, so unticking a
 * row in the list is the whole gesture — which is the gesture this feature was
 * designed around, since it stops everything without deleting a single row.
 * On a phone the table is a card per schedule, the same switch on each.
 * **A calendar** because the only question a schedule really answers is when
 * the next one lands, and `Next` is a date: the package lays the rows out by
 * day, week or month, and a row with no date is a row nothing is due from.
 *
 * What neither form offers is the three columns a *pass* writes back — `Next`,
 * `Last` and the ticket the last occurrence made. They are how the runner knows
 * an occurrence has been taken, and a console that let you edit them would let
 * you make an occurrence happen twice, or never. The table shows the first two,
 * read-only.
 *
 * The rows are asked for when the page is opened rather than watched like the
 * board: a schedule moves four times a day at the very most, and a tab left
 * open here has no business polling that database.
 */

export const SCHEDULES = "schedules"

/** A schedule as the views hold it: the row, its body once it is opened, and an IRI to address it by. */
export type ScheduleItem = Schedule & {
  /** What the form chooses between; the row itself only holds `workflow`. */
  launches?: "ticket" | "workflow"
  body?: string
  "@id": string
  "@type": string
}

/** What the console writes about a schedule: the columns a row is written in, and its body. */
export interface ScheduleWrite {
  id?: string
  name?: string
  cadence?: string
  at?: string
  day?: string
  active?: boolean
  model?: string
  /** `low` to `xhigh`; empty for Claude Code's default. */
  effort?: string
  /** A score from 0 to 100, as typed: empty is 50. */
  priority?: string | number | null
  type?: string
  subtype?: string
  /** The prompt every ticket is born with, copied as written: empty, they have none. */
  on?: string
  /** Their Force validated: empty inherits the project's, `forced` or `free` decides. */
  validation?: string
  /** The page of the project its tickets are for, written as `project`: empty, they come back as documents. */
  project_id?: string
  /** The page of the goal its tickets serve, written as `goal`: empty, they serve none. */
  goal_id?: string
  body?: string
  /** A ticket, the default, or a workflow: the form's own, written as `workflow`. */
  launches?: "ticket" | "workflow"
  /** The workflow it launches instead of making a ticket, by its id. */
  workflow?: string
}

export const item = (schedule: Schedule & { body?: string }): ScheduleItem => ({
  ...schedule,
  launches: schedule.workflow ? "workflow" : "ticket",
  "@id": `/api/schedules/${schedule.id}`,
  "@type": SCHEDULES,
})

/* -- what the list last read ---------------------------------------------- */

/* The payload says three things a row does not: whether the workspace has the
 * database at all, what that page is called, and whether `runner.schedule` is
 * on. All three are read outside the rows that came with them — the foot of the
 * page, the empty page, the button that writes a new row — so what the server
 * last said is kept here, the way the projects keep theirs.
 *
 * The refusal is kept with it rather than swallowed: "something went wrong" is
 * all a view component is handed, and a token that expired and a workspace
 * without that database are two different afternoons.
 */
interface LastRead {
  drawn: Schedules | null
  problem: string
}

let read: LastRead = { drawn: null, problem: "" }
const listeners = new Set<() => void>()

function publish(fresh: LastRead) {
  read = fresh
  if (fresh.drawn) setRunnerZone(fresh.drawn.timezone)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** What the list last read, redrawn with it. */
export function useSchedules(): LastRead {
  return React.useSyncExternalStore(subscribe, () => read)
}

/** The rows, and the three facts that travel with them. */
export async function load(): Promise<Schedules> {
  try {
    const fresh = await api.schedules()
    publish({ drawn: fresh, problem: "" })
    return fresh
  } catch (error) {
    publish({ drawn: null, problem: why(error) })
    throw error
  }
}

/* -- running one now -------------------------------------------------------- */

/* The schedules being launched, held outside the buttons: the row's and the
 * window's are two buttons for one schedule, and a second click on either —
 * or on the other — is the double click that must not make a second ticket.
 * The server refuses it too; this is what lets the button say so first. */
const launching = new Set<string>()
const launchListeners = new Set<() => void>()
let launchingNow: ReadonlySet<string> = new Set()

function setLaunching(id: string, on: boolean) {
  if (on) launching.add(id)
  else launching.delete(id)
  launchingNow = new Set(launching)
  launchListeners.forEach((listener) => listener())
}

function useLaunching(id: string) {
  const all = React.useSyncExternalStore(
    (listener) => {
      launchListeners.add(listener)
      return () => {
        launchListeners.delete(listener)
      }
    },
    () => launchingNow
  )
  return all.has(id)
}

/** The play button: the schedule's occurrence made now, `Next` left where it was.
 * `labelled`, in a schedule's own header, where there is room to say it. */
export function LaunchButton({ id, className, labelled = false }: { id: string; className?: string; labelled?: boolean }) {
  const busy = useLaunching(id)
  const navigate = useNavigate()
  const label = t("Run now")
  const launch = async (event: React.MouseEvent) => {
    event.stopPropagation()
    if (launching.has(id)) return
    setLaunching(id, true)
    try {
      const made = await api.launchSchedule(id)
      const run = made.run
      // Read on the press: imported at the top, the two declarations would import each other through the projects'.
      const { workflowRunHref } = await import("@/resources/workflows")
      toast.success(run ? t("Workflow launched") : t("Ticket created"), {
        description: made.title,
        action: run
          ? { label: t("Open the execution"), onClick: () => void navigate({ to: workflowRunHref(run) }) }
          : { label: t("Open the ticket"), onClick: () => void navigate({ to: ticketHref(made.ticket) }) },
      })
      // Only `Last` moved: the list is read again so that it says so.
      const fresh = await load().catch(() => null)
      const found = fresh?.schedules.find((schedule) => schedule.id === id)
      if (found) schedules.onChange.publish({ data: item(found), action: ActionList.update })
    } catch (error) {
      // A workflow that cannot be launched is refused in the words of its own pages.
      const { toldWorkflow } = await import("@/lib/workflow-words")
      toast.error(t("The schedule could not be run"), { description: toldWorkflow(why(error)) })
    } finally {
      setLaunching(id, false)
    }
  }
  if (!canAct()) return null
  return (
    <Button
      type="button"
      variant={labelled ? "outline" : "ghost"}
      size={labelled ? "sm" : "icon-sm"}
      className={className}
      disabled={busy}
      onClick={launch}
      title={label}
      aria-label={label}
      data-launch
    >
      {busy ? <Loader2 className="animate-spin" /> : <Play />}
      {labelled ? label : null}
    </Button>
  )
}

/* The trash can: the schedule goes to the board's trash after a confirmation, and
 * nothing more is born from it. The tickets it already made stay where they are.
 * Drawn wherever a schedule is — the row, the card, the window, the calendar's
 * preview — so that no layout is without the gesture. */
export function DeleteButton({
  id,
  name,
  className,
  labelled = false,
}: {
  id: string
  name: string
  className?: string
  labelled?: boolean
}) {
  const navigate = useNavigate()
  const { params } = useRoute()
  // Over a project's page, the page stays — on its schedules tab.
  const project =
    params.resourceId === PROJECTS && params.resourceAction === ActionList.read ? String(params.id ?? "") : ""
  const label = t("Delete the schedule")
  const confirm = async () => {
    try {
      await api.deleteSchedule(id)
    } catch (error) {
      toast.error(t("The schedule could not be deleted"), { description: why(error) })
      return false
    }
    toast.success(t("Schedule “{{name}}” deleted", { name }))
    const fresh = await load().catch(() => null)
    schedules.onChange.publish({
      data: item(fresh?.schedules.find((schedule) => schedule.id === id) ?? ({ id, name } as Schedule)),
      action: ActionList.delete,
    })
    // On the schedule's own page, in its window or in the panel over the list
    // there is nothing left to show: the list, the project's tab under a project.
    if (!project) void navigate({ to: schedulesHref() })
    else if (params.childViewResource || new URLSearchParams(window.location.search).has("schedule"))
      void navigate({ to: projectHref(project, "schedules") })
  }
  return (
    <ConfirmDialog
      title={t("Delete “{{name}}”?", { name })}
      description={t("It will fire no more. What it already made stays where it is.")}
      destructive
      confirm={
        <>
          <Trash2 />
          {t("Delete the schedule")}
        </>
      }
      onConfirm={confirm}
      trigger={
        <Button
          type="button"
          variant={labelled ? "outline" : "ghost"}
          size={labelled ? "sm" : "icon-sm"}
          className={className}
          title={label}
          aria-label={`${label} — ${name}`}
          data-delete-schedule
          onClick={(event) => event.stopPropagation()}
        >
          <Trash2 />
          {labelled ? t("Delete") : null}
        </Button>
      }
    />
  )
}

/* The row's own: the cell is handed the row it belongs to, as the name's is. */
const RunNow: InputControllerComponentInterface = () => {
  const { form } = useFormContext()
  const id = String((form?.data as { id?: string } | undefined)?.id ?? "")
  return id ? (
    <span className="inline-flex items-center gap-1">
      <LaunchButton id={id} />
      <DeleteButton id={id} name={String(rowOf(form).name ?? "")} />
    </span>
  ) : null
}

/* On the schedule's own page the button is the top of the form; in the window
 * it is in the header instead, so it is not drawn twice. */
function LaunchOnThePage() {
  const context = useCurrentViewResourceContext()
  const { params } = useRoute()
  const id = String(context.id ?? "")
  const here = params.resourceAction === ActionList.update && String(params.id ?? "") === id
  return id && here ? (
    <div className="mb-4 flex justify-end gap-1">
      <LaunchButton id={id} />
      <DeleteButton id={id} name={String((context.data as { name?: string } | undefined)?.name ?? "")} />
    </div>
  ) : null
}

/* -- the forms ------------------------------------------------------------- */

/* What a cadence may say: the same four `schedules.py` knows, and no free
 * text — each said as the sentence a button can carry. */
const CADENCES = (
  [
    ["Hourly", "Every hour"],
    ["Daily", "Every day"],
    ["Weekly", "Every week"],
    ["Monthly", "Every month"],
  ] as const
).map(([value, words]) => ({
  value,
  // Read from the dictionary as the button is drawn: the language can change after.
  get label() {
    return t(words)
  },
}))
/* What a schedule fires: a ticket, as they all did, or a workflow. */
const LAUNCHES = (
  [
    ["ticket", "A ticket"],
    ["workflow", "A workflow"],
  ] as const
).map(([value, words]) => ({
  value,
  get label() {
    return t(words)
  },
}))
/* Their Review (Force validated), as a ticket says it: as the project, never, or always. */
const VALIDATIONS = (
  [
    ["", "As the project"],
    ["forced", "Never"],
    ["free", "Always"],
  ] as const
).map(([value, words]) => ({
  value,
  get label() {
    return t(words)
  },
}))
/* The type and the sub-type its tickets are born with, as the server offers
 * them: only where the Schedules database has the column (`ponos init` adds
 * it), and in the board's words. Empty is an answer: the runner then guesses
 * each ticket's, as it does for one written by hand — and a long brief is
 * what a classifier reads as writing, which is why a schedule can say. */
const choicesOf = (key: "type" | "subtype") => read.drawn?.choices?.[key] ?? []

/* The eight fields a schedule is written in, drawn by `RecurrenceFields` in
 * the window the list opens (see `recurrence-dialog.tsx`).
 *
 * A label is translated by the package as it draws it; the sentence under a
 * field and the greyed example in it are not — they are used as they are
 * given. Those are read from the dictionary as the field is drawn, which is
 * what the getters are for: the declaration is built once, and the language
 * can change after it.
 *
 * A step of a workflow borrows its type, its model, its effort and its review
 * from here (see `workflow-node-settings.tsx`).
 */
export const fields = {
  name: {
    label: "Ticket title",
    required: true,
    get placeholder() {
      return t("Weekly dependency review")
    },
    validator: (value: unknown) => {
      if (!String(value ?? "").trim()) throw new Error(t("A schedule needs a name"))
      return value
    },
  },
  launches: {
    label: "Launches",
    required: true,
    controller: SegmentsInputController,
    valueOptions: LAUNCHES,
  },
  // Drawn only for a schedule that launches one (see `RecurrenceFields`).
  workflow: {
    label: "Workflow",
    controller: PillsInputController,
    getValueOptions: async () =>
      (await api.workflows()).workflows.map((workflow) => ({ value: workflow.id, label: workflow.name })),
    get description() {
      return t("Launched as it is at that moment. None is launched while the previous execution is still open.")
    },
  },
  cadence: {
    label: "Cadence",
    // Required, so a press on the chosen one does not let it go: a schedule
    // without a cadence is one the runner cannot read.
    required: true,
    controller: SegmentsInputController,
    valueOptions: CADENCES,
    // "When?" over it says what it is: the label is for the screen reader.
    className: "[&_[data-slot=field-label]]:sr-only",
  },
  // Drawn only for a weekly or a monthly one, in the shape that cadence gives it.
  day: { label: "Day", controller: DayInputController },
  at: { label: "Time", controller: TimeInputController },
  // The chat's own picker: none chosen is an answer, the ticket then takes the
  // runner's model. A slug written here is the board's word for it, untranslated.
  model: {
    label: "Model",
    controller: ModelInputController,
    get placeholder() {
      return t("the runner's model")
    },
  },
  // Without `max`: like Fable, it is chosen on a ticket, by a person (effort.py).
  effort: {
    label: "Effort",
    controller: EffortInputController,
    valueOptions: ["low", "medium", "high", "xhigh"].map((value) => ({ value, label: value })),
  },
  priority: {
    label: "Priority",
    controller: PriorityInputController,
    validator: (value: unknown) => {
      if (readScore(value) === undefined) throw new Error(t("A priority is a number from 0 to 100."))
      return value
    },
  },
  type: {
    label: "Type",
    controller: SegmentsInputController,
    getValueOptions: async () =>
      choicesOf("type").map((choice) => ({ ...choice, label: choiceWord(choice.label) })),
    hidden: () => !choicesOf("type").length,
    get description() {
      return t("The road every ticket takes. Empty, the runner deduces it.")
    },
  },
  subtype: {
    label: "Sub-type",
    controller: PillsInputController,
    getValueOptions: async () => choicesOf("subtype"),
    // Drawn only beside an empty type or code (see `RecurrenceFields`): it is
    // ignored on a ticket of another type, as on the board.
    hidden: () => !choicesOf("subtype").length,
  },
  validation: {
    label: "Review",
    controller: SegmentsInputController,
    valueOptions: VALIDATIONS,
    get description() {
      return t("Never: each ticket is validated as soon as its session succeeds; always: it waits for your review; as the project: its setting.")
    },
  },
  // The project its tickets are for, chosen as a new ticket's is: by its page,
  // which is what the row holds beside the name the list says.
  project_id: {
    label: "Project",
    controller: ProjectInputController,
    getValueOptions: projectChoices,
  },
  // The prompt each ticket is born with, as the ticket page writes it.
  on: { label: "Automation (On)", controller: OnInputController },
  // The goal every ticket it makes serves: none unless chosen.
  goal_id: { label: "Goal", controller: GoalOfInputController },
  // The page body, and the part of a schedule that says what to do: every
  // occurrence is born with it copied under its first line.
  body: {
    label: "What Ponos must do every time",
    get description() {
      return t("Copied into every ticket created.")
    },
    get placeholder() {
      return t(
        "Run npm outdated in the repository, update what can be, and open a pull request. Done when the CI is green."
      )
    },
    controller: MarkdownInputController,
  },
  // Said by the box at the foot of the window: see `RecurrenceFoot`. Sent
  // although drawn nowhere — a hidden field is left out of what react-data-form
  // 0.4 submits unless it is kept.
  active: { hidden: () => true, keepHiddenValue: true },
} satisfies FormInterface["inputs"]

/* A new row starts weekly, on Monday at nine — the example the summary under
 * the cadence then reads back — and unticked: the server writes it so
 * whatever the form says, and `createItem` ticks it straight after when the
 * box at the foot asked for it. */
const createForm: FormInterface = {
  components: { formInputs: RecurrenceFields, formSubmitAction: RecurrenceFoot },
  inputs: {
    ...fields,
    launches: { ...fields.launches, defaultValue: "ticket" },
    cadence: { ...fields.cadence, defaultValue: "Weekly" },
    day: { ...fields.day, defaultValue: "Monday" },
    at: { ...fields.at, defaultValue: "09:00" },
    active: { ...fields.active, defaultValue: false },
  },
}

const editForm: FormInterface = {
  components: { formInputs: RecurrenceFields, formSubmitAction: RecurrenceFoot },
  inputs: fields,
}

/* The name, as the way into the schedule: the window over the list, as a
 * ticket's title opens its own over the board — and the page it is written on,
 * where its history is (the comments, the edits, what a form does not draw),
 * one icon further. The table's cell and the phone's card draw the
 * same one. */
export function ScheduleName({ id, name, url, review }: { id: string; name: string; url: string; review?: boolean }) {
  // Over a project's page, the window keeps the tab it was opened from in the address.
  const scoped = useCurrentViewResourceContext().resource["@id"] === PROJECT_SCHEDULES
  const open = useOpensOverTheList(schedules, "update", id, scoped ? "tab=schedules" : "")
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {id ? (
        <Link to={scheduleHref(id)} onClick={open} className="underline-offset-2 hover:underline">
          {name}
        </Link>
      ) : (
        name
      )}
      <ReviewBadge schedule={{ review }} />
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className="text-muted-foreground hover:text-foreground shrink-0"
          title={t("Open the schedule's page on the board")}
          aria-label={t("Open the schedule's page on the board")}
        >
          <ExternalLink className="size-3.5" />
        </a>
      ) : null}
    </span>
  )
}

/* The package's own way of drawing a cell is a controller, handed its own
 * field and nothing else: the row it belongs to is the form it was built from. */
const rowOf = (form: { data?: unknown } | undefined) => (form?.data ?? {}) as Partial<ScheduleItem>

const PageLink: InputControllerComponentInterface = ({ formInput }) => {
  const { form } = useFormContext()
  const data = rowOf(form)
  return <ScheduleName
      id={String(data.id ?? "")}
      name={String(formInput.value ?? "")}
      url={String(data.url ?? "")}
      review={data.review === true && data.active !== true}
    />
}

/* The rule, in one sentence: "Every Monday at 09:00". It replaced three
 * columns — the cadence, the hour, the day — that said an hourly schedule ran
 * "at 00:00" on no day at all. A cadence the runner does not know has no
 * sentence: it is drawn as the board says it. */
export const ruleSaid = (schedule: Partial<Schedule>) => {
  const cadence = String(schedule.cadence ?? "")
  const rule = ruleOf({ cadence, at: String(schedule.at ?? ""), day: String(schedule.day ?? "") })
  return rule || (cadence ? t(cadence) : "")
}

const RuleCell: InputControllerComponentInterface = () => {
  const { form } = useFormContext()
  return <>{ruleSaid(rowOf(form))}</>
}

/* A date as the package's table says one, on one line: the package's own breaks
 * between the year's digits on a narrow screen. Nothing at all where there is
 * no date — "never yet" is an empty cell, not a dash in a badge. */
export function Moment({ value }: { value: string }) {
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return null
  const day = new Intl.DateTimeFormat(locale()).format(date)
  const hour = date.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })
  return (
    <Badge variant="secondary" className="whitespace-nowrap">
      {`${day} - ${hour}`}
    </Badge>
  )
}

/* When the next ticket is born. The server sends nothing for a schedule that is
 * off, since nothing will be; said here in a word rather than left blank, so an
 * empty cell is not read as a date that failed to load. */
export function NextOf({ schedule }: { schedule: Partial<Schedule> }) {
  if (schedule.active !== true) return <span className="text-muted-foreground">{t("paused")}</span>
  return <Moment value={String(schedule.next ?? "")} />
}

const NextMoment: InputControllerComponentInterface = () => {
  const { form } = useFormContext()
  return <NextOf schedule={rowOf(form)} />
}

const LastMoment: InputControllerComponentInterface = ({ formInput }) => <Moment value={String(formInput.value ?? "")} />

/* The project a schedule points at, by name.
 *
 * The rows do not wait for the list of projects: the server writes the name
 * when it already knows it, and the page it points at always. A row whose name
 * is not known yet is drawn with a skeleton in its place, filled in once the
 * list the projects page reads has arrived — asked once, whatever the number
 * of rows. */
export function ProjectOf({ said, page }: { said: string; page: string }) {
  const known = useProjects()
  const wanted = !said && Boolean(page)
  const [unread, setUnread] = React.useState(false)
  React.useEffect(() => {
    // A list that cannot be read leaves the cell empty, as a project with no
    // name would; the schedule itself is still there. Asked for a name the
    // server did not know, and for whether the project is archived.
    if (page) void projectsOnce().catch(() => wanted && setUnread(true))
  }, [page, wanted])
  const project = known?.projects.find((one) => one.id === page)
  // Archived: its schedule makes nothing until the project is unarchived — said
  // beside the name, so a schedule that seems stuck says why.
  const shelved = project?.shelved ? (
    <Badge variant="secondary" data-slot="schedule-project-archived" className="text-muted-foreground ml-1.5 rounded-full px-1.5 py-0 text-[0.65rem] font-medium">
      {t("project archived")}
    </Badge>
  ) : null
  if (!wanted)
    return (
      <>
        {said}
        {shelved}
      </>
    )
  if (!known) return unread ? null : <Skeleton className="h-3 w-20" />
  return (
    <>
      {project?.name ?? ""}
      {shelved}
    </>
  )
}

const ProjectName: InputControllerComponentInterface = ({ formInput }) => {
  const { form } = useFormContext()
  return <ProjectOf said={String(formInput.value ?? "")} page={String(rowOf(form).project_id ?? "")} />
}

/* The switch that turns a schedule on or off, and nothing else.
 *
 * Written as the one column it is, rather than left to the package: a cell it
 * is given a controller for is saved with the row's other cells — and only
 * those, so the hour and the day the rule column says in a sentence, and the
 * model a row does not show, would be written back empty. It moves as it is
 * pressed, and back if the board refuses. */
function useFlip(id: string) {
  const [pressed, setPressed] = React.useState<boolean | null>(null)
  const flip = async (wanted: boolean) => {
    setPressed(wanted)
    try {
      await api.saveSchedule(id, { active: wanted })
      const fresh = await load().catch(() => null)
      const found = fresh?.schedules.find((schedule) => schedule.id === id)
      if (found) schedules.onChange.publish({ data: item(found), action: ActionList.update })
    } catch (error) {
      toast.error(t("The schedule could not be saved"), { description: why(error) })
    } finally {
      setPressed(null)
    }
  }
  return { pressed, flip }
}

export function ActiveSwitch({ id, on, name }: { id: string; on: boolean; name: string }) {
  const { pressed, flip } = useFlip(id)
  return (
    <Switch
      checked={pressed ?? on}
      disabled={pressed !== null}
      onCheckedChange={(wanted) => void flip(wanted)}
      aria-label={t("{{name}} on", { name })}
    />
  )
}

/* A schedule an MCP client wrote and nobody has turned on: read it first. */
export function ReviewBadge({ schedule }: { schedule: Partial<Schedule> }) {
  if (!schedule.review || schedule.active) return null
  return (
    <Badge variant="outline" data-schedule-review className="shrink-0 px-1.5 py-0 text-[0.65rem]">
      {t("To review")}
    </Badge>
  )
}

/* The step after the reading: the same write as the switch, said as a button. */
export function ActivateButton({ schedule }: { schedule: Partial<Schedule> }) {
  const { pressed, flip } = useFlip(String(schedule.id ?? ""))
  if (!schedule.review || schedule.active) return null
  return (
    <Button size="sm" data-schedule-activate disabled={pressed !== null} onClick={() => void flip(true)}>
      {t("Activate")}
    </Button>
  )
}

const ActiveCell: InputControllerComponentInterface = ({ formInput }) => {
  const { form } = useFormContext()
  const data = rowOf(form)
  const id = String(data.id ?? "")
  return id ? <ActiveSwitch id={id} on={formInput.value === true} name={String(data.name ?? "")} /> : null
}

/* The columns of the table, and the fields the calendar's preview lists.
 *
 * Read-only, every one: the switch writes its own column (`ActiveSwitch`).
 * `Next` and `Last` are dates; `Problem` is empty on every row that is fine,
 * which is what makes it worth a column of its own.
 *
 * Model and priority are not here: they are what the ticket inherits, they are
 * in the form that writes them, and two more columns would push the dates off
 * the edge of a pane that shares its screen with the console.
 *
 * On a phone there is no table: each schedule is a card (`ScheduleCards`).
 */
const rowForm: FormInterface = {
  inputs: {
    name: { label: "Schedule", readonly: true, controller: PageLink },
    rule: { label: "Rule", readonly: true, controller: RuleCell },
    active: { label: "On", readonly: true, controller: ActiveCell },
    next: { label: "Next launch", readonly: true, controller: NextMoment },
    last: { label: "Last", readonly: true, controller: LastMoment },
    project: { label: "Project", readonly: true, controller: ProjectName },
    problem: { label: "Problem", readonly: true },
    // Last, after the dates and the problem: an action at the right of the row.
    launch: { label: "", readonly: true, controller: RunNow },
  },
}

/* -- the list, at both widths --------------------------------------------- */

/** A component read the first time it is drawn, and nothing in its place until then. */
function later<P extends object>(load: () => Promise<React.ComponentType<P>>): React.FC<P> {
  const Lazy = React.lazy(() => load().then((component) => ({ default: component })))
  return (props: P) => (
    <React.Suspense fallback={null}>
      <Lazy {...(props as P & React.JSX.IntrinsicAttributes)} />
    </React.Suspense>
  )
}

// A chunk of its own, with the calendar (`schedule-lists.tsx`): the list opens
// beside its panel, and its first load has a weight it answers for.
const lists = () => import("@/components/console/schedule-lists")
const ScheduleGroups = later(() => lists().then((module) => module.ScheduleGroups))

/* -- the panel over the list ------------------------------------------------- */

/* A schedule opened from the list or the calendar lands in a panel over its
 * right edge, written in the address (`&schedule=<id>`) — see
 * `schedule-panel.tsx`, a chunk of its own since it imports this file. Its own
 * page is the `read` view, the same content and the same form.
 *
 * The layout in columns it replaces was called `split`: an address, a bookmark
 * or a layout remembered from it opens the list, with the schedule it had
 * picked open in the panel. */
const panel = () => import("@/components/console/schedule-panel")
export const ScheduleSheet = later(() => panel().then((module) => module.ScheduleSheet))
const SchedulePage = later(() => panel().then((module) => module.SchedulePage))
const ScheduleTitle = later(() => panel().then((module) => module.ScheduleTitle))

const SPLIT = "split"

/** The layout in columns, gone: its address is the list's. */
function useNoMoreSplit() {
  const { viewVariant, setViewResource } = useCurrentViewResourceContext()
  // The address as the router has it, and the last `navigate`: for the reason
  // `useLayoutInTheAddress` gives, `window.location` would ask again, forever.
  const carried = new URLSearchParams(useLocation().searchStr).get("variant")
  const navigate = useNavigate()
  const latest = React.useRef(navigate)
  latest.current = navigate
  React.useEffect(() => {
    if (viewVariant !== SPLIT && carried !== SPLIT) return
    const search = new URLSearchParams(window.location.search)
    search.delete("variant")
    search.delete("tab")
    setViewResource((current) => ({ ...current, viewVariant: "table" }))
    void latest.current({ to: `/?${search.toString().replace(/%2F/g, "/")}`, replace: true })
  }, [viewVariant, carried, setViewResource])
}

/* -- what sits around the list -------------------------------------------- */

/** How many of them are on, said where the list opens — and why nothing was read, where nothing was;
 * and the schedule open over the list, when one is. */
function SchedulesTop() {
  const { drawn, problem } = useSchedules()
  useLayoutInTheAddress(SCHEDULES)
  // After it: both write the address while it still says `split`, and this one,
  // which keeps the schedule picked, has the last word.
  useNoMoreSplit()
  return (
    <>
      <SchedulesCount drawn={drawn} problem={problem} />
      <ScheduleSheet />
    </>
  )
}

/* The window a schedule is written in, new or opened from the list: the one a
 * ticket opens in over the board, narrower — a form of a few rows, not a page
 * to read. The same window both ways, its title saying which: a new one, or
 * the one whose name is over the title, with the way to run it now beside the
 * way to its page. The schedule inside is the `update` view, as on its page. */
const SCHEDULE_WINDOW = "overflow-hidden sm:max-w-[620px] sm:rounded-2xl"
const SUBTITLE = "Ponos creates a ticket, or launches a workflow, at the cadence you choose."

const newScheduleWindow = recordWindow({
  type: "schedule-new",
  fallbackTitle: "New recurring ticket",
  className: SCHEDULE_WINDOW,
  useHead: () => ({ title: t("New recurring ticket"), description: t(SUBTITLE) }),
})

const scheduleWindow = recordWindow({
  type: "schedule-window",
  fallbackTitle: "Edit the schedule",
  className: SCHEDULE_WINDOW,
  useHead: function useScheduleHead(id) {
    const { drawn } = useSchedules()
    return {
      eyebrow: drawn?.schedules.find((schedule) => schedule.id === id)?.name ?? "",
      title: t("Edit the schedule"),
      description: t(SUBTITLE),
      actions: id ? (
        <>
          <LaunchButton id={id} />
          <DeleteButton
            id={id}
            name={drawn?.schedules.find((schedule) => schedule.id === id)?.name ?? ""}
          />
        </>
      ) : null,
    }
  },
})

export function SchedulesCount({ drawn, problem }: LastRead) {
  if (problem)
    return (
      <Alert variant="destructive" className="mb-2">
        <AlertDescription>{problem}</AlertDescription>
      </Alert>
    )
  if (!drawn) return null
  const rows = drawn.schedules
  const active = rows.filter((schedule) => schedule.active && !schedule.problem).length
  return (
    <p className="text-muted-foreground mb-2 inline-flex items-center gap-1.5 font-mono text-[0.7rem]">
      <CalendarClock className="size-3.5" />
      {rows.length
        ? t(count(active, "{{count}} of {{total}} on", "{{count}} of {{total}} on, several").key, {
            count: number(active),
            total: number(rows.length),
          })
        : t("nothing yet")}
    </p>
  )
}

/* Two ways this page has nothing to show, and they are two different things to
 * do about it: the workspace has no such database, or the database is there and
 * empty. The create button under the sentence is the package's, and it is gone
 * in the first case — `canCreate` answers for a board that has nowhere to write
 * a row to. */
export function NoSchedule() {
  const { drawn } = useSchedules()
  const { filterContext } = useListViewContext()
  if (filtering(filterContext.filter))
    return (
      <EmptyState
        icon={SearchX}
        title={t("No schedule matches")}
        action={
          <Button variant="outline" size="sm" onClick={() => filterContext.resetFilter({})}>
            <X />
            {t("Clear the search")}
          </Button>
        }
      >
        {t("Other words, another project or another state, and they will be back.")}
      </EmptyState>
    )
  return drawn && !drawn.database ? (
    <EmptyState icon={CalendarOff} title={t("Nothing repeats here")}>
      {t("This board keeps no schedules.")}
    </EmptyState>
  ) : (
    <EmptyState robot="sleep" title={t("Nothing repeats here yet")}>
      {t("A schedule written here is a ticket that comes back on its own.")}
    </EmptyState>
  )
}

/* -- the calendar ---------------------------------------------------------- */

// With the table, in `schedule-lists.tsx`.
const ScheduleCalendar = later(() => lists().then((module) => module.ScheduleCalendar))
const LaunchPreview = later(() => lists().then((module) => module.LaunchPreview))

/* -- the search ------------------------------------------------------------ */

/* What the list last read, once it has: the projects the search offers are the
 * ones a schedule points at, and they come with the rows. */
function firstRead(): Promise<Schedules> {
  if (read.drawn) return Promise.resolve(read.drawn)
  return new Promise((resolve) => {
    const off = subscribe(() => {
      if (!read.drawn) return
      off()
      resolve(read.drawn)
    })
  })
}

/** A schedule's project by name: the server's when it knew it, the projects page's when that was read. */
const projectNameOf = (schedule: Schedule) =>
  schedule.project ||
  (projectsRead()?.projects.find((project) => project.id === schedule.project_id)?.name ?? "")

/* The search over the list, as the projects have theirs: the words of a name,
 * a project or a rule, one of the projects the schedules point at, and on or
 * paused. The labels are for a screen reader; the boxes say what they are. */
// Positioned, so the label kept for a screen reader stays inside the bar
// that scrolls on a phone: three fields are wider than 390px, and a label
// placed past the bar's edge widened the whole page.
const FILTER = "relative [&_[data-slot=field-label]]:sr-only"

// Laid out as the projects' bar is, wrapping rather than scrolling: beside the
// panel, the list's column is narrower than its three fields. The project and
// the state fold behind "Filters" there, the search beside it: on a phone the
// two buttons on a line of their own put the first schedule past 440px.
const formFilter: FormInterface = {
  components: { formInputs: listFilters({ lead: "q", grow: true, fold: true }) },
  inputs: {
    q: {
      label: "Search",
      className: FILTER,
      get placeholder() {
        return t("Search a schedule")
      },
    },
    project: {
      label: "Project",
      className: FILTER,
      get placeholder() {
        return t("All projects")
      },
      controller: SelectInputController,
      getValueOptions: async () => {
        const drawn = await firstRead()
        // Their names may need the projects page: asked once, and a list that
        // cannot be read leaves the names the server wrote.
        if (drawn.schedules.some((schedule) => schedule.project_id && !schedule.project))
          await projectsOnce().catch(() => undefined)
        const pages = new Map<string, string>()
        for (const schedule of drawn.schedules)
          if (schedule.project_id) pages.set(schedule.project_id, projectNameOf(schedule) || schedule.project_id)
        return [
          { value: "", label: t("All projects") },
          ...[...pages]
            .sort(([, one], [, other]) => one.localeCompare(other))
            .map(([value, label]) => ({ value, label })),
        ]
      },
    },
    state: {
      label: "State",
      className: FILTER,
      get placeholder() {
        return t("On or paused")
      },
      controller: SelectInputController,
      getValueOptions: async () => [
        { value: "", label: t("On or paused") },
        ...STATES.map((state) => ({ value: state, label: state === "on" ? t("on") : t("paused") })),
      ],
    },
  },
}

/* Under a project's tab the project is given: the bar keeps the words and the state. */
const projectFormFilter: FormInterface = {
  ...formFilter,
  inputs: { q: formFilter.inputs?.q ?? {}, state: formFilter.inputs?.state ?? {} },
}

/* -- the declaration ------------------------------------------------------ */

/* The workflow a form writes: the one chosen, "" for a ticket, and nothing at
 * all for a write that did not show the choice — the list's own cells. */
function workflowSent(patch: ScheduleWrite): string | undefined {
  if (patch.launches === undefined) return undefined
  if (patch.launches !== "workflow") return ""
  if (!patch.workflow) throw new Error(t("Choose the workflow to launch."))
  return patch.workflow
}

const options: ResourceDefinition<ScheduleItem, ScheduleWrite> = {
  name: "Schedules",
  path: "/api/schedules",
  icon: CalendarClock,
  // A row is opened in its form, and deleted to the board's trash; unticking
  // it only stops it. A new one is offered where the board has a database to write it to.
  permissions: {
    // Its own page: the panel's content, with the mission written on the spot.
    read: true,
    create: () => Boolean(read.drawn?.database),
    // Not a button of the package's on each row (`rowActions` is empty): the
    // trash can is `DeleteButton`, drawn in every layout. What the package
    // adds is the selection, and its bar to delete several at once.
    delete: true,
    export: false,
    ...readOnly(),
  },
  repository: {
    getCollection: async (filter) => {
      const fresh = await load()
      return {
        data: createResourceCollection({
          id: "/api/schedules",
          items: fresh.schedules
            .filter((schedule) =>
              keeps({ ...schedule, project: projectNameOf(schedule), rule: ruleSaid(schedule) }, filter)
            )
            .map(item),
        }),
      } as never
    },
    // Asked of the server every time, even for a row the list holds: the list
    // carries no body — twenty rows would be twenty pages read — and the form
    // this feeds is the one that writes it.
    getItem: async ({ id }) => {
      try {
        return { data: item(await api.schedule(String(id))) }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404)
          throw new Error(t("This schedule is no longer on the board."))
        throw error
      }
    },
    updateItem: async (patch) => {
      const id = String(patch.id ?? "")
      const launched = workflowSent(patch)
      // Written field by field rather than as the row arrived: a row carries the
      // three columns a pass writes back, and the project it points at as a name
      // beside the page the column holds — the page is what is written, and only
      // when the row came with it. The body too, only when the row came with
      // one — the switch in the list saves a row read without it, and an absent
      // body is not an empty page.
      await api.saveSchedule(id, {
        name: patch.name ?? "",
        cadence: patch.cadence ?? "",
        at: patch.at ?? "",
        day: patch.day ?? "",
        active: patch.active === true,
        model: patch.model ?? "",
        effort: patch.effort ?? "",
        priority: readScore(patch.priority) ?? "",
        type: patch.type ?? "",
        subtype: patch.subtype ?? "",
        ...(patch.on === undefined ? {} : { on: patch.on }),
        ...(patch.validation === undefined ? {} : { validation: patch.validation }),
        // A workflow's schedule is of the workflow's project: nothing of its own to write.
        ...(patch.project_id === undefined || launched ? {} : { project: patch.project_id }),
        ...(patch.goal_id === undefined ? {} : { goal: patch.goal_id }),
        ...(patch.body === undefined ? {} : { body: patch.body }),
        ...(launched === undefined ? {} : { workflow: launched }),
      })
      const fresh = await load()
      const found = fresh.schedules.find((schedule) => schedule.id === id)
      return {
        data: found ? item({ ...found, body: patch.body }) : (patch as unknown as ScheduleItem),
      }
    },
    createItem: async (fresh) => {
      const launched = workflowSent(fresh)
      const made = await api.createSchedule({
        name: fresh.name ?? "",
        cadence: fresh.cadence ?? "",
        at: fresh.at ?? "",
        day: fresh.day ?? "",
        model: fresh.model ?? "",
        effort: fresh.effort ?? "",
        priority: readScore(fresh.priority) ?? "",
        type: fresh.type ?? "",
        subtype: fresh.subtype ?? "",
        ...(fresh.on ? { on: fresh.on } : {}),
        ...(fresh.validation ? { validation: fresh.validation } : {}),
        project: launched ? "" : (fresh.project_id ?? ""),
        ...(fresh.goal_id ? { goal: fresh.goal_id } : {}),
        ...(fresh.body ? { body: fresh.body } : {}),
        ...(launched ? { workflow: launched } : {}),
      })
      // The server writes a new row unticked, whatever it is sent; "Turn on
      // right away" is the switch of the list, pressed for you once it exists.
      if (fresh.active === true) await api.saveSchedule(made.id, { active: true })
      const after = await load()
      const found = after.schedules.find((schedule) => schedule.id === made.id)
      return { data: found ? item(found) : ({ ...fresh, ...made } as unknown as ScheduleItem) }
    },
    removeItem: async ({ id }) => {
      await api.deleteSchedule(String(id))
      await load().catch(() => null)
    },
  },
  views: {
    list: {
      // The table's columns, on the list alone: a form declared at the root is
      // merged into every action's, and the create form would have grown them.
      form: rowForm,
      components: {
        // Declared on the list rather than on the view every action inherits: a
        // `top` posted there is drawn over the create form too, and the count
        // of what is on belongs to the page, not to the form over it.
        top: SchedulesTop,
        empty: NoSchedule,
      },
      // What a schedule is, without naming where it is kept.
      description: "A row says what to make and how often; when the moment comes the runner writes the ticket into the ready column and steps back.",
      // The switch in the row is one gesture, the name opening the form in a
      // window is the other: no button of the package's beside them.
      rowActions: [],
      bulkActions: ["delete"],
      // The search is the package's own: it lives in the address (`q`,
      // `project`, `state`), and the rows are kept by `keeps`, as the list is read.
      filters: formFilter,
      /* The two layouts. Their labels go through the dictionary as the tabs
       * are drawn, and their address is their type: `table`, `calendar`, in
       * every language. At the width of the page, as the board and the
       * projects are. */
      layouts: [
        layout.table({ label: "List", fullWidth: true, components: { list: ScheduleGroups } }),
        // Typed against the launches `ScheduleCalendar` hands the package, not
        // against the rows — hence the cast into the rows' list of layouts.
        layout.calendar<Launch>({
          label: "Calendar",
          fullWidth: true,
          dateField: "when",
          titleField: "title",
          colorField: "color",
          // The three fields above, named for react-resource-view 2.0, which
          // looks for them among a form's inputs: `ScheduleCalendar` and
          // `LaunchPreview` read nothing of this form.
          form: { inputs: { when: {}, title: {}, color: {} } },
          // The month, because that is the span a cadence is read in — the day
          // and the week are a tab away, on the package's own switch. The whole
          // day in those two: a launch at 03:00 is not one to leave off the grid.
          mode: "month",
          hourStart: 0,
          hourEnd: 23,
          getIcon: (row: RowInterface<Record<string, unknown>>) =>
            row.data?.kind === "past" ? CalendarCheck : CalendarClock,
          components: { list: ScheduleCalendar as never, row: LaunchPreview as never },
        }) as never,
      ],
    },
    create: {
      title: "New recurring ticket",
      form: createForm,
      // Over the list rather than instead of it — the list behind is what says
      // whether the row is a duplicate of one that already fires — and in the
      // middle of it, in the window an opened schedule is edited in.
      open: newScheduleWindow,
      buttonLabel: "New schedule",
    },
    read: {
      title: "Schedule",
      components: { view: SchedulePage, navigation: ScheduleTitle },
    },
    update: {
      title: "Edit the schedule",
      form: editForm,
      // Over the list, in the window a ticket opens in over the board; its
      // address alone is the schedule's page.
      open: scheduleWindow,
      components: { top: LaunchOnThePage },
    },
  },
}

export const schedules = createViewResource<ScheduleItem, ScheduleWrite>(SCHEDULES, options)

/* The rows the server answered from were read again behind the page — a row
 * written elsewhere, the ticket an occurrence just made — and something
 * changed: the stream says `schedules`, and every list of them reads again,
 * said the way the package says it after a form. */
window.addEventListener("ponos:schedules", () => {
  schedules.onChange.publish({ data: {} as ScheduleItem, action: ActionList.update })
})

/* The same schedules under a project's tab, as the tickets and the ideas have
 * theirs: this declaration, kept to the project's (see `ProjectSchedules`),
 * with a bar that has no project to choose and an empty line that speaks of
 * the project. Without the `top` of the list, which writes the layout in the
 * address — and the address there is the project's. */
export const PROJECT_SCHEDULES = "project-schedules"

// Its count and its empty line, with the table: only that tab draws them.
const ProjectSchedulesTop = later(() => lists().then((module) => module.ProjectSchedulesTop))
const NoProjectSchedule = later(() => lists().then((module) => module.NoProjectSchedule))

export const projectSchedules = createViewResource<ScheduleItem, ScheduleWrite>(PROJECT_SCHEDULES, {
  ...options,
  views: {
    ...options.views,
    list: {
      ...options.views?.list,
      filters: projectFormFilter,
      components: { top: ProjectSchedulesTop, empty: NoProjectSchedule },
      layouts: options.views?.list?.layouts,
    },
  },
})

/* A schedule changed outside the forms of the list on screen — its switch, its
 * play button, its trash, the window it is edited in, which is the schedules'
 * own: said on the project's list too, so that it reads itself again. */
schedules.onChange.subscribe((change) => projectSchedules.onChange.publish(change))

/** Where the schedules are, in the layout they were last worked in. */
export const schedulesHref = () =>
  generateLinkByResource({
    resource: schedules,
    resourceAction: ActionList.list,
    viewVariantId: layoutOf(SCHEDULES),
  })

/** "New schedule", in its window over the list of schedules. */
export const newScheduleHref = () =>
  generateLink({
    resource: schedules,
    resourceAction: ActionList.list,
    scope: schedules.scope,
    viewVariantId: layoutOf(SCHEDULES),
    childViewResource: { resource: schedules, resourceAction: ActionList.create },
  })

/** A schedule's own page: what the panel says, and its mission written on the spot. */
export const scheduleHref = (id: string) =>
  generateLinkByResource({ resource: schedules, resourceAction: ActionList.read, id })
