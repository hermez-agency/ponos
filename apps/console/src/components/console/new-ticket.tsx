import * as React from "react"
import { GitBranch, Plus } from "lucide-react"
import {
  InputControllerProvider,
  getFormInputsFromForm,
  useFormContext,
  type InputControllerComponentInterface,
  type ValueOptionInterface,
} from "react-data-form"

import { EDITOR_SETTLES } from "@/components/console/new-ticket-lazy"
import { SchedulePicker } from "@/components/console/schedule-picker"
import { when } from "@/components/console/ticket-bits"
import { TicketEstimate } from "@/components/console/ticket-estimate"
import { ComboboxInputController } from "@/components/console/combobox"
import { Kbd } from "@/components/console/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { useConsole } from "@/hooks/use-console"
import { PRIMARY_EDGE, PRIMARY_FILL, PRIMARY_HOVER } from "@/lib/primary-tint"
import { api } from "@/lib/api"
import { useBoard } from "@/lib/board-store"
import { goalsOnce, useGoals } from "@/resources/goals"
import { enterLabel } from "@/lib/confirm"
import { projectFirst } from "@/lib/goal-search"
import { isMac } from "@/lib/hotkeys"
import { t, useT } from "@/lib/i18n"
import type { Estimate, Project } from "@/lib/types"
import { cn } from "@/lib/utils"

/* The "New ticket" dialog, in two columns: what the ticket says on the left,
 * how it is run on the right.
 *
 * It used to be eight fields of the same weight down one column, each with its
 * sentence under it, and the brief — the ticket itself — squeezed between the
 * title and the selects. The fields are still react-data-form's, declared in
 * `resources/tickets` and submitted the way they always were: only where each
 * one is drawn changed (`NewTicketFields`, the form's `formInputs`), and the
 * single "Create" with a "Ready to run" box above it became two buttons
 * (`NewTicketFoot`, its `formSubmitAction`).
 */

/** The board's projects, read once per dialog: for the badge beside the field and for the card. */
const Projects = React.createContext<Project[]>([])

function useProjects(): Project[] {
  const [projects, setProjects] = React.useState<Project[]>([])
  React.useEffect(() => {
    let alive = true
    api
      .projects()
      .then((read) => alive && setProjects(read.projects))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  return projects
}

/** The board's projects, for a `ProjectInputController` drawn in another form: a schedule's. */
export function WithProjects({ children }: { children: React.ReactNode }) {
  return <Projects value={useProjects()}>{children}</Projects>
}

const hasRepository = (project?: Project) => project?.kind === "code"

/** What the ticket being written is likely to cost and take, asked again as its terms change. */
function useEstimate(project: string, type: string, subtype: string, model: string): Estimate | null {
  const [estimate, setEstimate] = React.useState<Estimate | null>(null)
  React.useEffect(() => {
    let alive = true
    api
      .estimate({ project, type, subtype, model })
      .then((read) => alive && setEstimate(read.estimate ?? null))
      .catch(() => alive && setEstimate(null))
    return () => {
      alive = false
    }
  }, [project, type, subtype, model])
  return estimate
}

/* -- the fields ------------------------------------------------------------- */

/* A choice among a handful, all in view: the type. Four options hidden
 * behind a select were four options nobody saw. The empty one comes first and
 * says what empty means in its tooltip. */
export const SegmentedInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const value = String(formInput.value ?? "")
  return (
    <div
      role="group"
      aria-label={t(String(formInput.label ?? ""))}
      data-slot="segmented"
      className="bg-muted flex flex-wrap gap-0.5 rounded-lg border p-0.5"
    >
      {(formInput.valueOptions ?? []).map((option: ValueOptionInterface) => {
        const key = String(option.value ?? "")
        const chosen = key === value
        return (
          <button
            key={key || "empty"}
            type="button"
            aria-pressed={chosen}
            title={option.description}
            onClick={() => onChange({ ...formInput, value: key, violations: [] })}
            className={cn(
              "text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/50 flex-auto rounded-md px-1.5 py-1 text-xs whitespace-nowrap font-medium transition-colors outline-none focus-visible:ring-[3px]",
              chosen && cn(PRIMARY_FILL, PRIMARY_EDGE, PRIMARY_HOVER)
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/* A code ticket's sub-type, as pills. Pressed again, a pill lets go: empty is
 * a choice too — the runner deduces it. */
export const PillsInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const value = String(formInput.value ?? "")
  return (
    <div role="group" aria-label={t(String(formInput.label ?? ""))} className="flex flex-wrap gap-1.5">
      {(formInput.valueOptions ?? [])
        .filter((option: ValueOptionInterface) => option.value)
        .map((option: ValueOptionInterface) => {
          const key = String(option.value)
          const chosen = key === value
          return (
            <button
              key={key}
              type="button"
              aria-pressed={chosen}
              onClick={() => onChange({ ...formInput, value: chosen ? "" : key, violations: [] })}
              className={cn(
                "bg-transparent dark:bg-input/30 text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-lg border px-2.5 py-0.5 text-xs transition-colors outline-none focus-visible:ring-[3px]",
                chosen && "border-primary bg-primary/15 text-foreground"
              )}
            >
              {option.label}
            </button>
          )
        })}
    </div>
  )
}

/* The project, typed into as before, with what decides the most beside it:
 * whether it has a repository to open a pull request on. */
export const ProjectInputController: InputControllerComponentInterface = (props) => {
  const projects = React.use(Projects)
  const current = String(props.formInput.value ?? "")
  const project = projects.find((candidate) => candidate.id === current)
  // An archived project is offered no more — but the one a schedule already
  // points at stays, said by its name, so the field never reads empty.
  const shelved = new Set(projects.filter((one) => one.shelved).map((one) => one.id))
  const valueOptions = (props.formInput.valueOptions ?? []).filter(
    (option: { value?: unknown }) => !shelved.has(String(option.value)) || String(option.value) === current
  )
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <ComboboxInputController {...props} formInput={{ ...props.formInput, valueOptions }} />
      </div>
      {project ? (
        hasRepository(project) ? (
          <Badge variant="outline" data-slot="project-repository" title={t("A git repository: the ticket comes back as a pull request.")}>
            <GitBranch />
            git
          </Badge>
        ) : (
          <Badge variant="secondary" data-slot="project-repository" title={t("No repository: the ticket comes back as a document.")}>
            {t("no git")}
          </Badge>
        )
      ) : null}
    </div>
  )
}

/* The goal, typed into like the project, those of the project chosen above
 * it first: the server offers only the goals still worked toward, each with
 * its projects (`Tickets._choices`). The rest stay offered under them — a
 * goal no project claims is anybody's. "No goal" stays on top. Read from the
 * board as the stream keeps it, not as it was when the dialog opened: a goal
 * named a moment ago reaches the board a second after its own page. */
export const GoalInputController: InputControllerComponentInterface = (props) => {
  const { form } = useFormContext()
  const project = String((form.data as Record<string, unknown> | undefined)?.project ?? "")
  const goals = useBoard().choices?.goal ?? []
  const [none] = props.formInput.valueOptions ?? []
  const valueOptions = none ? [none, ...projectFirst(goals, project, (goal) => goal.projects ?? [])] : []
  return <ComboboxInputController {...props} formInput={{ ...props.formInput, valueOptions }} />
}

/* The goals still worked toward, and the one the schedule already points at
 * even once it is over — said by its name, so the field never reads empty over
 * a goal that is there. "No goal" stays on top. */
export const GoalOfInputController: InputControllerComponentInterface = (props) => {
  const { goals: known } = useGoals()
  React.useEffect(() => {
    void goalsOnce().catch(() => null)
  }, [])
  const current = String(props.formInput.value ?? "")
  const offered = (known ?? []).filter((goal) => goal.active !== false || goal.id === current)
  const valueOptions = [
    { value: "", label: t("no goal") },
    ...offered.map((goal) => ({ value: goal.id, label: goal.name })),
  ]
  return <ComboboxInputController {...props} formInput={{ ...props.formInput, valueOptions }} />
}

/* « Plan d'abord »: a box and what ticking it does, said beside it — the
 * first session only plans, and the code waits for a yes. */
export const PlanInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const id = formInput.id ?? "field-plan"
  return (
    <div className="flex items-start gap-2.5" data-slot="plan-input">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={formInput.value === true}
        onCheckedChange={(checked) => onChange({ ...formInput, value: checked === true })}
      />
      <label htmlFor={id} className="flex flex-col gap-0.5 text-sm leading-snug">
        <span className="font-medium">{t("Plan first")}</span>
        <span className="text-muted-foreground text-xs">
          {t("The first session proposes a plan and waits for your yes before writing any code.")}
        </span>
      </label>
    </div>
  )
}

/* Review (Force validated), ticket by ticket: as the project or the global
 * setting says unless the ticket says otherwise, in either direction. The line
 * under it is what the choice does, said for the one picked. */
const REVIEW_CONSEQUENCES: Record<string, string> = {
  "": "As the project: its setting, or the global one.",
  forced: "Never: validated as soon as the session succeeds.",
  free: "Always: waits for my review.",
}

export const ValidationInputController: InputControllerComponentInterface = (props) => (
  <div className="flex flex-col gap-1" data-slot="validation-input">
    <SegmentedInputController
      {...props}
      formInput={{
        ...props.formInput,
        valueOptions: [
          { value: "", label: t("As the project") },
          { value: "forced", label: t("Never") },
          { value: "free", label: t("Always") },
        ],
      }}
    />
    <span className="text-muted-foreground text-xs">
      {t(REVIEW_CONSEQUENCES[String(props.formInput.value ?? "")] ?? REVIEW_CONSEQUENCES[""])}
    </span>
  </div>
)

/* The « On » prompt: a few lines, under the other advanced options, with what
 * it is for and an example. Optional — empty, nothing runs. */
export const OnInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const id = formInput.id ?? "field-on"
  return (
    <div className="flex flex-col gap-1" data-slot="on-input">
      <Textarea
        id={id}
        rows={3}
        className="font-mono text-xs"
        value={String(formInput.value ?? "")}
        placeholder={t("When this ticket goes to done, create a ticket that applies the recommendations of the Result.")}
        onChange={(event) => onChange({ ...formInput, value: event.target.value, violations: [] })}
      />
      <span className="text-muted-foreground text-xs">
        {t("Optional. A prompt Ponos runs at every change of this ticket's status — for example, to chain a follow-up ticket.")}
      </span>
    </div>
  )
}

/* « Scheduled for »: empty, the ticket goes as soon as a place is free; a
 * moment, and it waits for it — a draft dated keeps its date for when it is
 * launched. */
export const ScheduledInputController: InputControllerComponentInterface = ({ formInput, onChange }) => {
  const problem = formInput.violations?.[0]?.message
  return (
    <div className="flex flex-col gap-1">
      <SchedulePicker
        id={formInput.id ?? "field-scheduled"}
        value={String(formInput.value ?? "")}
        onChange={(next) => onChange({ ...formInput, value: next, violations: [] })}
      />
      {/* Drawn here: the package draws a refusal under its own fields, not under this one. */}
      {problem ? (
        <span role="alert" className="text-destructive text-xs">
          {problem}
        </span>
      ) : null}
    </div>
  )
}

/* -- the dialog's two columns ------------------------------------------------ */

/* What the buttons under the brief add to it: the two things a brief most
 * often forgets. Added at its end, a heading and a line to fill in. */
const TEMPLATES = [
  {
    button: "Done criterion",
    block: () => `## ${t("It is done when")}\n\n- [ ] ${t("what you will see once it is done")}`,
  },
  {
    button: "File concerned",
    block: () => `## ${t("Files concerned")}\n\n- \`${t("path/to/the/file")}\``,
  },
]

export function NewTicketFields() {
  // Its labels are the form's, one of them fetched with the date's picker: drawn again once it is in.
  useT()
  const context = useFormContext()
  const { form } = context
  const projects = useProjects()
  const latest = React.useRef(context)
  latest.current = context

  const inputs = getFormInputsFromForm(form)
  const data = (form.data ?? {}) as Record<string, unknown>
  const type = String(data.type ?? "")
  const subtype = String(data.subtype ?? "")
  const code = type === "code"
  const estimate = useEstimate(
    String(data.project ?? ""),
    type,
    code ? subtype : "",
    String(data.model ?? "")
  )

  const inputOf = (name: string) => inputs.find((input) => input.name === name)
  const field = (name: string) => {
    const input = inputOf(name)
    return input ? (
      <InputControllerProvider key={`${input.id}${input.name}${form.version}`} formInput={input} />
    ) : null
  }

  // A sub-type is a code ticket's: another type, or none, takes it away — it
  // would otherwise leave with a ticket that no longer shows it.
  React.useEffect(() => {
    if (code || !subtype) return
    const input = getFormInputsFromForm(latest.current.form).find((candidate) => candidate.name === "subtype")
    if (input) latest.current.onChange({ ...input, value: "" })
  }, [code, subtype])

  // « Unknown » when nothing is chosen: the project a ticket that names none
  // is written into anyway, said in the field rather than left blank.
  const unknown = projects.find((project) => project.builtin)?.id ?? ""
  const project = String(data.project ?? "")
  React.useEffect(() => {
    if (project || !unknown) return
    const input = getFormInputsFromForm(latest.current.form).find((candidate) => candidate.name === "project")
    if (input) latest.current.onChange({ ...input, value: unknown })
  }, [project, unknown])

  // Read from the form as it is once the editor has told it its last words,
  // not as it was when the button was pressed.
  const add = (block: string) =>
    window.setTimeout(() => {
      const now = latest.current
      const input = getFormInputsFromForm(now.form).find((candidate) => candidate.name === "body")
      if (!input) return
      const body = String(now.form.data?.body ?? "").trimEnd()
      now.onChange({ ...input, value: body ? `${body}\n\n${block}\n` : `${block}\n` })
    }, EDITOR_SETTLES)

  return (
    <Projects value={projects}>
      <div
        data-new-ticket
        className="grid gap-5 min-[760px]:min-h-[26rem] min-[760px]:grid-cols-[minmax(0,1fr)_21.25rem] [&_[data-slot=field]]:my-0"
      >
        <div className="flex min-w-0 flex-col gap-3">
          {field("title")}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {/* Beside the label where there is room for both: on a phone it ran over "The brief". */}
            <span className="text-muted-foreground absolute top-0.5 right-0 hidden text-xs sm:inline">
              {t("Markdown · read by the runner on the ticket's page")}
            </span>
            {field("body")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((template) => (
              <Button
                key={template.button}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => add(template.block())}
              >
                <Plus />
                {t(template.button)}
              </Button>
            ))}
          </div>
        </div>

        <aside className="flex min-w-0 flex-col gap-3.5 min-[760px]:bg-muted/50 min-[760px]:rounded-2xl min-[760px]:p-4 [&_[data-slot=field-label]]:text-muted-foreground [&_[data-slot=field-label]]:text-xs">
          {field("project")}
          {field("goal")}
          {field("type")}
          {code ? field("subtype") : null}
          {field("priority")}
          {field("scheduled")}
          {/* A code ticket's, like the sub-type: an empty type may turn out to be code. */}
          {code || !type ? field("plan") : null}
          {field("model")}
          {field("effort")}
          {field("validation")}
          {field("on")}
          {estimate ? (
            <p className="text-xs">
              <TicketEstimate estimate={estimate} />
            </p>
          ) : null}
        </aside>
      </div>
    </Projects>
  )
}

/* -- the foot ---------------------------------------------------------------- */

/* Two ways out instead of a box to tick and one button: a draft the runner
 * leaves alone, or a ticket launched as soon as a place is free. Both are the same
 * submission, with `ready` said first — and said in the form, so it is sent
 * the way it always was. The submission waits for the form to hold it: a
 * change and a submission in the same click would send what the form held
 * before. Ctrl+Enter (⌘+Enter) is this launch button pressed. */
export function NewTicketFoot() {
  const context = useFormContext()
  const { runner } = useConsole()
  const on = runner?.daemon === "running"
  const mac = typeof navigator !== "undefined" && isMac(navigator.platform || navigator.userAgent)
  const [asked, setAsked] = React.useState<boolean | null>(null)
  const ready = context.form.data?.ready !== false
  const scheduled = String(context.form.data?.scheduled ?? "")

  React.useEffect(() => {
    if (asked === null || asked !== ready) return
    setAsked(null)
    void context.onSubmit()
  }, [asked, ready, context])

  const ask = (launch: boolean) => {
    // A moment already past, said under its field before anything is sent: the
    // server would refuse it, after the dialog is gone.
    const date = getFormInputsFromForm(context.form).find((candidate) => candidate.name === "scheduled")
    if (date && scheduled && !(Date.parse(scheduled) > Date.now())) {
      const message = t("This moment has already passed: choose a later one, or none.")
      context.onChange({ ...date, violations: [{ propertyPath: "scheduled", message }] })
      return
    }
    const input = getFormInputsFromForm(context.form).find((candidate) => candidate.name === "ready")
    if (input) context.onChange({ ...input, value: launch })
    setAsked(launch)
  }
  const busy = Boolean(context.form.loading) || asked !== null

  return (
    <div className="bg-window sticky bottom-0 z-10 mt-5 flex flex-col-reverse gap-3 border-t py-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-muted-foreground text-xs">
        {scheduled
          ? t("Launched, the ticket waits until {{at}}.", { at: when(scheduled) })
          : on
            ? t("Launched, the ticket starts as soon as a place is free.")
            : t("Launched, the ticket starts once the daemon runs.")}
      </p>
      <div className="flex shrink-0 justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => ask(false)}>
          {t("Save as draft")}
        </Button>
        <Button
          type="button"
          data-launch
          disabled={busy}
          aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          onClick={() => ask(true)}
        >
          {t("Launch the ticket")}
          <Kbd>{enterLabel(true, mac)}</Kbd>
        </Button>
      </div>
    </div>
  )
}
