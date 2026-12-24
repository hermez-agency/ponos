import * as React from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { api, why } from "@/lib/api"
import { patchTicket, useBoardWith } from "@/lib/board-store"
import { useT } from "@/lib/i18n"
import { upcoming } from "@/lib/later"
import { DEFAULT_SCORE, readScore } from "@/lib/priority"
import { canAct } from "@/lib/role"
import type { Board, Project, Ticket } from "@/lib/types"

import { EffortNote, EffortSelect } from "./effort-input"
import { SchedulePicker } from "./schedule-picker"
import { when } from "./ticket-bits"
import { AwaitedLink } from "./ticket-waits"
import { PROJECT_STOPS } from "./ticket-project"

/* What a ticket's view lets you change about it, where its facts are listed.
 *
 * The rail of the view lists what a ticket is, each fact under its name, the
 * way an issue does on GitHub or Linear — and where one of them is a setting,
 * it is changed right there rather than in a form somewhere else: the
 * priority, the model and the effort of its next session, the project while it has not
 * run there yet. The goal is changed under the title, where it is said; Force
 * validated in its own row (`TicketValidation`, compact). Each one is written
 * at once, the card redrawn before the board is read again, and put back as it
 * was when the server refuses.
 *
 * Offered only to a role that can act, and only while it can still matter:
 * not on a ticket that is over, and a project not under a running session.
 * Elsewhere the fact is drawn as it is, read-only: what each is handed to draw.
 *
 * None of them is a form of react-data-form. Each is one fact, written by the
 * gesture that changes it — a pick, a field left, a ticket added to the list —
 * and drawn on the board before the server answers: no second field to check
 * with it, and no refusal to put under one. The date alone is held a moment, in
 * its popover, and it is one value, picked rather than typed. A form each would
 * be six of them down the rail, to send one word at a time.
 */

const priorityOn = (board: Board) => Boolean(board.priority)
const models = (board: Board) => board.choices?.model
const efforts = (board: Board) => board.choices?.effort

/** Over: nothing a setting would change any more. */
const settled = (column: string) => column === "done" || column === "cancelled"

/** The score, typed; written when the field is left, or on Enter. */
export function PriorityField({ ticket, children }: { ticket: Ticket; children: React.ReactNode }) {
  const t = useT()
  const writable = useBoardWith(priorityOn) && canAct() && !settled(ticket.column)
  const saved = typeof ticket.priority === "number" ? String(ticket.priority) : ""
  const [text, setText] = React.useState(saved)
  React.useEffect(() => setText(saved), [saved])
  if (!writable) return children
  const score = readScore(text)
  const write = async () => {
    if (score === undefined || text === saved) {
      setText(saved)
      return
    }
    const before = ticket.priority
    // Empty is an answer: the middle score, as the server writes it.
    patchTicket(ticket.id, { priority: score ?? DEFAULT_SCORE })
    try {
      await api.setPriority(ticket.id, score ?? "")
    } catch (error) {
      patchTicket(ticket.id, { priority: before })
      setText(saved)
      toast.error(t("The priority could not be changed"), { description: why(error) })
    }
  }
  return (
    <span className="inline-flex items-center" data-slot="ticket-priority-field">
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={100}
        step={1}
        aria-label={t("Priority, from 0 to 100")}
        aria-invalid={score === undefined || undefined}
        placeholder={String(DEFAULT_SCORE)}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => void write()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
          if (event.key === "Escape") setText(saved)
        }}
        className="h-7 w-14 px-1.5 text-center text-xs tabular-nums"
      />
    </span>
  )
}

const RUNNER = "runner"

/** The model of its next session: one of the board's, or the runner's own. Fable only this way, by hand.
 * Under it, what the last session ran on, when the choice does not say it: `opus` names no version. */
export function ModelField({
  ticket,
  used,
  children,
}: {
  ticket: Ticket
  used?: { label: string; full: string; ran?: boolean }
  children: React.ReactNode
}) {
  const t = useT()
  const offered = useBoardWith(models)
  const [value, setValue] = React.useState(ticket.model ?? "")
  React.useEffect(() => setValue(ticket.model ?? ""), [ticket.model])
  if (!offered?.length || !canAct() || settled(ticket.column) || ticket.column === "validated") return children
  const choose = async (next: string) => {
    if (next === value) return
    const before = { model: ticket.model, model_label: ticket.model_label }
    setValue(next)
    try {
      const done = await api.setModel(ticket.id, next)
      patchTicket(ticket.id, { model: done.model, model_label: done.model_label })
    } catch (error) {
      setValue(before.model ?? "")
      patchTicket(ticket.id, before)
      toast.error(t("The model could not be changed"), { description: why(error) })
    }
  }
  // What the session runs on when the ticket names none: the runner's, said by its name when known.
  const runner = used && !value ? used.label.replace(/^claude\//, "") : ""
  const ran = value && used?.ran && used.label !== (ticket.model_label || value) ? used : undefined
  const choices: { value: string; label: React.ReactNode }[] = [
    {
      value: RUNNER,
      // Said as the facts say it read-only: the model, and that it is the default.
      label: runner ? (
        <>
          {runner}
          <span className="text-muted-foreground font-normal"> · {t("default")}</span>
        </>
      ) : (
        t("The runner's model")
      ),
    },
    // The one it names, though the board no longer offers it: else the field would say nothing.
    ...(value && !offered.some((choice) => choice.value === value)
      ? [{ value, label: ticket.model_label || value }]
      : []),
    ...offered
      .filter((choice) => choice.value)
      .map((choice) => ({ value: choice.value, label: choice.label.replace(/^claude\//, "") })),
  ]
  const field = (
    <Select
      value={value || RUNNER}
      items={choices}
      onValueChange={(next) => void choose(next === RUNNER ? "" : next)}
    >
      <SelectTrigger
        size="sm"
        className="h-7 max-w-44 gap-1 px-2 text-xs"
        aria-label={t("Change the model")}
        data-slot="ticket-model-select"
        title={used?.full}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
  if (!ran) return field
  return (
    <>
      {field}
      <span data-slot="ticket-model-ran" className="text-muted-foreground w-full text-right text-xs" title={ran.full}>
        {t("Last session")} · <span className="text-foreground">{ran.label.replace(/^claude\//, "")}</span>
      </span>
    </>
  )
}

/** How hard its next session thinks: `claude --effort`, or the CLI's own default. `max` only this way, by hand.
 * Under it, that a session already running keeps its own, and what the model makes of the level. */
export function EffortField({
  ticket,
  used,
  children,
}: {
  ticket: Ticket
  /** The model it runs on, in full: what a level becomes depends on it. */
  used?: string
  children: React.ReactNode
}) {
  const t = useT()
  const offered = useBoardWith(efforts)
  const [value, setValue] = React.useState(ticket.effort ?? "")
  React.useEffect(() => setValue(ticket.effort ?? ""), [ticket.effort])
  if (!offered?.length || !canAct() || settled(ticket.column) || ticket.column === "validated") return children
  const choose = async (next: string) => {
    if (next === value) return
    const before = ticket.effort
    setValue(next)
    try {
      const done = await api.setEffort(ticket.id, next)
      patchTicket(ticket.id, { effort: done.effort })
    } catch (error) {
      setValue(before ?? "")
      patchTicket(ticket.id, { effort: before })
      toast.error(t("The effort could not be changed"), { description: why(error) })
    }
  }
  return (
    <>
      <EffortSelect
        value={value}
        levels={offered.map((choice) => choice.value)}
        onChange={(next) => void choose(next)}
        className="h-7 max-w-44 gap-1 px-2 text-xs"
        label={t("Change the effort")}
        slot="ticket-effort-select"
      />
      <EffortNote model={ticket.model || used || ""} effort={value} className="w-full text-right" />
      {ticket.column === "running" ? (
        <span data-slot="ticket-effort-next" className="text-muted-foreground w-full text-right text-xs">
          {t("Counts from the next session: the one running keeps its own.")}
        </span>
      ) : null}
    </>
  )
}

/** Another project, while no session has worked in this one: drafts, tickets waiting, and blocked ones. */
export function ProjectField({ ticket, children }: { ticket: Ticket; children: React.ReactNode }) {
  const t = useT()
  const [projects, setProjects] = React.useState<Project[]>()
  const writable =
    canAct() &&
    ["draft", "ready", "blocked"].includes(ticket.column) &&
    // Stopped on its project: the choice that runs it again is with its status, not here too.
    !(ticket.column === "blocked" && PROJECT_STOPS.has(ticket.block?.code ?? ""))
  if (!writable) return children
  // Asked for once the list is opened: a view opened to be read needs none of them.
  const load = (open: boolean) => {
    if (!open || projects) return
    api.projects().then(
      // An archived project is offered no more; the ticket's own stays, to be read.
      (read) =>
        setProjects(read.projects.filter((project) => project.id && (!project.shelved || project.id === ticket.project_id))),
      () => setProjects([])
    )
  }
  const choose = async (id: string) => {
    const project = projects?.find((one) => one.id === id)
    if (!project || project.id === ticket.project_id) return
    const before = { project: ticket.project, project_id: ticket.project_id }
    patchTicket(ticket.id, { project: project.name, project_id: project.id })
    try {
      await api.setTicketProject(ticket.id, project.id)
    } catch (error) {
      patchTicket(ticket.id, before)
      toast.error(t("The project could not be changed"), { description: why(error) })
    }
  }
  return (
    <Select value={ticket.project_id ?? ""} onValueChange={(id) => void choose(id)} onOpenChange={load}>
      <SelectTrigger
        size="sm"
        className="h-7 max-w-44 gap-1 px-2 text-xs font-semibold"
        aria-label={t("Change the project")}
        data-slot="ticket-project-field"
      >
        {/* The name the ticket has, before the list is read: the value alone would draw nothing. */}
        <span className="truncate">{ticket.project || t("no project — a document")}</span>
      </SelectTrigger>
      <SelectContent>
        {projects === undefined ? (
          <SelectItem value={ticket.project_id || "-"} disabled>
            {t("Loading…")}
          </SelectItem>
        ) : (
          projects.map((project) => (
            <SelectItem key={project.id} value={project.id}>
              {project.name}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  )
}

/** « Scheduled for »: when it may start, set, moved or removed until the ticket is over.
 *
 * In a popover rather than in the rail itself: five shortcuts and a date
 * field are a question asked now and then, not a fact to read every time. Written
 * on « Save », not at each key — a date half typed is a moment nobody chose —
 * and the server refuses one already past, said in a toast with the date kept.
 */
export function ScheduledField({ ticket, children }: { ticket: Ticket; children: React.ReactNode }) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState(ticket.scheduled ?? "")
  const [busy, setBusy] = React.useState(false)
  if (!canAct() || settled(ticket.column)) return children
  const save = async (next: string) => {
    // Said here, in the page's language, rather than in the server's English.
    if (next && !upcoming(next, Date.now())) {
      toast.error(t("This moment has already passed: choose a later one, or none."))
      return
    }
    const before = { scheduled: ticket.scheduled, held: ticket.held }
    setBusy(true)
    try {
      const done = await api.setScheduled(ticket.id, next)
      // The wait it is held for is the board's to say again, at its next read.
      patchTicket(ticket.id, { scheduled: done.scheduled, ...(done.scheduled ? {} : { held: undefined }) })
      setOpen(false)
    } catch (error) {
      patchTicket(ticket.id, before)
      toast.error(t("The date could not be changed"), { description: why(error) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setDraft(ticket.scheduled ?? "")
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            data-slot="ticket-scheduled-field"
            aria-label={t("Change the date")}
            className="hover:bg-accent -mx-1 rounded-md px-1 text-left underline-offset-2 hover:underline"
          >
            {ticket.scheduled ? children : <span className="text-muted-foreground">{t("As soon as possible")}</span>}
          </button>
        }
      />
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <p className="text-sm font-medium">{t("Scheduled for")}</p>
        <SchedulePicker value={draft} onChange={setDraft} disabled={busy} />
        <p className="text-muted-foreground text-xs">
          {draft
            ? t("It waits until {{at}}, in your timezone.", { at: when(draft) })
            : t("No date: it starts as soon as a place is free.")}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
            {t("Cancel")}
          </Button>
          <Button
            type="button"
            size="sm"
            data-slot="ticket-scheduled-save"
            disabled={busy || draft === (ticket.scheduled ?? "")}
            onClick={() => void save(draft)}
          >
            {t("Save")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** « Launch now », on a ticket held back by its date: the date taken away, and the ticket the runner's at its turn.
 *
 * Not « Run now »: that one jumps the queue, this one only stops waiting —
 * on a ready ticket it is in the queue at once, on a validated one it is
 * published or merged at the next look. In the view, under the line that says
 * when it is due: the card keeps « Run now », and the first load its budget. */
export function LaunchNow({ ticket }: { ticket: Ticket }) {
  const t = useT()
  const [busy, setBusy] = React.useState(false)
  const launch = async () => {
    const before = { scheduled: ticket.scheduled, held: ticket.held }
    setBusy(true)
    patchTicket(ticket.id, { scheduled: "", held: undefined })
    try {
      await api.setScheduled(ticket.id, "")
    } catch (error) {
      patchTicket(ticket.id, before)
      toast.error(t("The date could not be removed"), { description: why(error) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      variant="outline"
      size="xs"
      disabled={busy}
      data-slot="launch-now"
      title={t("Remove the date: it no longer waits.")}
      onClick={() => void launch()}
    >
      {t("Launch now")}
    </Button>
  )
}

/** The tickets this one waits for (« Après »), each a link, taken away by its ×, and one more added by its id.
 *
 * Written at each gesture, as the priority is: one ticket added or removed is
 * a whole decision. The server says a loop — this one waited for, even
 * through others, by one it would wait for — and a reference that names
 * nothing; the toast repeats it. A ready ticket given one that is not finished
 * goes to the waiting column, and comes back by itself once it is. */
export function AfterField({ ticket }: { ticket: Ticket }) {
  const t = useT()
  const [adding, setAdding] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const known = useBoardWith(boardTickets)
  const after = ticket.after ?? []
  const editable = canAct() && !settled(ticket.column)
  const save = async (next: string[]) => {
    setBusy(true)
    try {
      const done = await api.setAfter(ticket.id, next)
      // Drawn now from what the board already knows; its next read says the rest.
      patchTicket(ticket.id, {
        after: done.after.map((id, index) => {
          const found = known.find((one) => one.id === id)
          return {
            id,
            public_id: found?.public_id ?? done.named[index] ?? "",
            title: found?.title ?? "",
            column: found?.column ?? "draft",
          }
        }),
      })
      setAdding("")
    } catch (error) {
      toast.error(t("The tickets it waits for could not be changed"), { description: why(error) })
    } finally {
      setBusy(false)
    }
  }
  const add = () => {
    const wanted = adding.trim()
    if (wanted) void save([...after.map((one) => one.id), wanted])
  }
  return (
    <div data-slot="ticket-after-field" className="flex min-w-0 flex-col gap-1.5">
      {after.length ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {after.map((one) => (
            <li key={one.id} className="flex items-center gap-1 text-sm">
              <AwaitedLink awaited={one} />
              {editable ? (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t("Stop waiting for {{ticket}}", { ticket: one.public_id || one.title })}
                  title={t("Stop waiting for {{ticket}}", { ticket: one.public_id || one.title })}
                  className="text-muted-foreground hover:text-foreground cursor-pointer px-0.5"
                  onClick={() => void save(after.filter((other) => other.id !== one.id).map((other) => other.id))}
                >
                  ×
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-muted-foreground text-sm">{t("No other ticket")}</span>
      )}
      {editable ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <Input
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
            placeholder="PON-36"
            aria-label={t("A ticket to wait for")}
            list={`after-${ticket.id}`}
            disabled={busy}
            className="h-7 w-32 text-xs"
          />
          <datalist id={`after-${ticket.id}`}>
            {known
              .filter((one) => one.public_id && one.id !== ticket.id && !after.some((other) => other.id === one.id))
              .filter((one) => one.column !== "cancelled" && one.column !== "done")
              .slice(0, 200)
              .map((one) => (
                <option key={one.id} value={one.public_id}>
                  {one.title}
                </option>
              ))}
          </datalist>
          <Button type="submit" variant="outline" size="xs" disabled={busy || !adding.trim()}>
            {t("Wait for it")}
          </Button>
        </form>
      ) : null}
    </div>
  )
}

const boardTickets = (board: Board) => board.tickets
