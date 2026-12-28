import * as React from "react"
import { ArrowLeft, Check, CircleDot, LoaderCircle, Pencil, Play, Trash2, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import {
  ActionList,
  getFormInputsFromForm,
  InputControllerProvider,
  useFormContext,
} from "react-data-form"
import {
  Link,
  ResourceViewButton,
  useCurrentViewResourceContext,
  useNavigate,
  workflowView,
  type WorkflowNodeData,
} from "react-resource-view"

import { Button, buttonVariants } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { api } from "@/lib/api"
import { counted, useT } from "@/lib/i18n"
import { canAct } from "@/lib/role"
import { cn } from "@/lib/utils"
import { measureUnder, nodeButton, NOTHING, openPoint, type Drawn } from "@/lib/workflow-package"
import { linkProblems, MOST_NODES, nodeProblems, REFUSED_LINKS } from "@/lib/workflow-problems"
import { toldWorkflow } from "@/lib/workflow-words"
import { workflowHref, workflowRunHref, workflowsHref, workflowUpdateHref, type WorkflowItem } from "@/resources/workflows"

import { CANVAS, FRAME, useWorkflowFrame } from "./workflow-frame"
import { WorkflowLookButton } from "./workflow-icon-field"
import { NodeIcon, nodeAccent, nodeFooter, WorkflowBadge } from "./workflow-look"
import { NodeExtras, NodeWindow, OpenedContext } from "./workflow-window"

/* The page of a workflow, read or changed: one bar, the graph under it over all the screen has left, and the
 * window of the node that is opened (`workflow-window.tsx`).
 *
 * The graph is react-resource-view's, and so is its draft: nothing typed in a node's window leaves it, whichever
 * node is opened next, and undo goes back over all of it. What this module adds is around it:
 *
 * - the bar takes the place of the page's header, of the form's fields and of the package's own « Save »; it is
 *   the form's (`EditorBar`, its `formInputs`), read as well as changed;
 * - the node that is opened is in the address, and in its window on a phone too (`workflow-frame.tsx`);
 * - what keeps the workflow from being launched is said in the bar, from the draft, and leads to the node.
 *
 * What the package has no option for is asked of the page it draws, in one place: `lib/workflow-package.ts`. */

/* -- the draft ---------------------------------------------------------------- */

/** The nodes as they stand, unsaved changes included: each is said by its own icon, which the package draws again with it. */
class Draft {
  #held = new Map<string, { node: WorkflowNodeData; times: number }>()
  #listeners = new Set<() => void>()
  #nodes: ReadonlyMap<string, WorkflowNodeData> = new Map()
  /** Told once of the next node that was not there. */
  onNew: ((id: string) => void) | undefined

  read = () => this.#nodes
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  /** The icon of an opened node is drawn twice: it goes with the last. */
  enter(node: WorkflowNodeData) {
    const { onNew } = this
    if (onNew && !this.#held.has(node.id)) {
      this.onNew = undefined
      queueMicrotask(() => onNew(node.id))
    }
    this.#held.set(node.id, { node, times: (this.#held.get(node.id)?.times ?? 0) + 1 })
    this.#say()
    return () => {
      const held = this.#held.get(node.id)
      if (held && held.times > 1) held.times -= 1
      else this.#held.delete(node.id)
      this.#say()
    }
  }
  change(node: WorkflowNodeData) {
    const held = this.#held.get(node.id)
    if (!held || held.node === node) return
    held.node = node
    this.#say()
  }
  #say() {
    this.#nodes = new Map([...this.#held].map(([id, { node }]) => [id, node]))
    for (const listener of this.#listeners) listener()
  }
}

const DraftContext = React.createContext<Draft | null>(null)

function DraftIcon({ node }: { node: WorkflowNodeData }) {
  const draft = React.use(DraftContext)
  const first = React.useRef(node)
  React.useLayoutEffect(() => draft?.enter(first.current), [draft])
  React.useLayoutEffect(() => draft?.change(node), [draft, node])
  return <NodeIcon node={node} />
}

const Graph = workflowView<WorkflowItem>({
  nodeIcon: (node) => <DraftIcon key={node.id} node={node} />,
  nodeAccent,
  nodeFooter,
  extraNodeFields: NodeExtras,
  nodeFrame: NodeWindow,
  canvasClassName: CANVAS,
})

/* -- the page around the graph --------------------------------------------------- */

interface Editing {
  drawn: Drawn
  open: (id: string) => void
  openAt: (point: number) => void
  /** Handed by the bar, which has the form. */
  setSave: (save: (() => void) | undefined) => void
}
const EditingContext = React.createContext<Editing>({ drawn: NOTHING, open: () => {}, openAt: () => {}, setSave: () => {} })

export function WorkflowEditor({ below }: { below?: React.ReactNode }) {
  const [draft] = React.useState(() => new Draft())
  const { frame, drawn, show, inWindow, isInWindow, open } = useWorkflowFrame()

  const [save, setSave] = React.useState<() => void>()
  const opened = React.useMemo(
    () => ({
      show,
      inWindow,
      openCopy: () => {
        draft.onNew = (id) => nodeButton(frame.current, id)?.click()
      },
      save: drawn.unsaved ? save : undefined,
    }),
    [draft, save, drawn.unsaved, frame, show, inWindow]
  )
  const editing = React.useMemo(
    () => ({
      drawn,
      open,
      openAt: (point: number) => openPoint(frame.current, point),
      setSave: (next: (() => void) | undefined) => setSave(() => next),
    }),
    [drawn, frame, open]
  )

  return (
    <DraftContext value={draft}>
      <OpenedContext value={opened}>
        <EditingContext value={editing}>
          <div
            ref={frame}
            data-slot="workflow-editor"
            data-in-window={isInWindow || undefined}
            className={cn(
              FRAME,
              // Said in the bar: the package's « Save », its « Unsaved changes » and its points to check.
              "[&>[role=group]>details]:hidden [&>[role=group]>div>div>button]:hidden [&>[role=group]>div>div>span[role=status]]:hidden",
              // First on their line: the window of a node is over the end of it.
              "[&>[role=group]>div>button:has(>.lucide-undo-2,>.lucide-redo-2)]:order-first",
              below ? "mb-6 [--workflow-below:8rem]" : ""
            )}
          >
            <Graph />
          </div>
          {below}
        </EditingContext>
      </OpenedContext>
    </DraftContext>
  )
}

/* -- the bar ---------------------------------------------------------------------- */

/* A button reached while it is disabled is `aria-disabled` and not `disabled`, which is all the button's own
 * classes know: without these it looks ready, and does nothing. */
const BLOCKED = "cursor-not-allowed opacity-50 active:not-aria-[haspopup]:translate-y-0"
const BLOCKED_HOVER = {
  default: "hover:bg-primary dark:hover:bg-primary/45",
  outline: "hover:bg-background dark:hover:bg-transparent",
}

/** « Launch »: an execution asked for, and its page opened. `before` has the workflow saved first, and says its id. */
export function LaunchButton({
  id,
  size,
  variant = "default",
  className,
  blocked,
  before,
}: {
  id: string
  size?: "sm"
  className?: string
  variant?: "default" | "outline"
  /** Why it cannot be launched. */
  blocked?: string
  before?: () => Promise<string>
}) {
  const t = useT()
  const navigate = useNavigate()
  const [busy, setBusy] = React.useState(false)
  if (!canAct()) return null
  const launch = async () => {
    setBusy(true)
    try {
      const saved = before ? await before() : id
      // Not saved: the form says why.
      if (!saved) return
      const run = await api.launchWorkflow(saved)
      toast.success(t("Workflow launched"))
      void navigate({ to: workflowRunHref(run.id) })
    } catch (error) {
      toast.error(toldWorkflow(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      size={size}
      variant={variant}
      className={cn(className, blocked && [BLOCKED, BLOCKED_HOVER[variant]])}
      disabled={busy || Boolean(blocked)}
      // Still reached by the keyboard and the pointer, to be told why.
      focusableWhenDisabled={Boolean(blocked)}
      title={blocked}
      onClick={() => void launch()}
      data-slot="workflow-launch"
    >
      <Play />
      {t("Launch")}
    </Button>
  )
}

interface Entry {
  key: string
  name: string
  problem: string
  refused: boolean
  go: () => void
}

/** What is wrong with the workflow on the page, as it stands: what refuses the launch first, in the order of the steps. */
function useProblems(workflow: WorkflowItem | undefined, readOnly: boolean): Entry[] {
  const t = useT()
  const { drawn, open, openAt } = React.use(EditingContext)
  const draft = React.use(DraftContext)
  const nodes = React.useSyncExternalStore(draft?.subscribe ?? (() => () => {}), draft?.read ?? (() => null))
  const { order, points } = drawn
  const held = order.flatMap((id) => nodes?.get(id) ?? [])
  const entries: Entry[] = []
  const links = readOnly && workflow ? linkProblems(workflow.nodes, workflow.edges) : []
  for (const { node: id = "", said } of [...nodeProblems(held), ...links]) {
    const node = held.find((one) => one.id === id)
    const name = String((node?.type === "prompt" && node.title) || node?.text || "").trim() || t("Untitled")
    entries.push({ key: `${id} ${said}`, name: `${order.indexOf(id) + 1}. ${name}`, problem: t(said), refused: true, go: () => open(id) })
  }
  const refused = REFUSED_LINKS.map((said) => t(said))
  points.forEach(({ name, problem }, index) =>
    entries.push({ key: `${name} ${problem}`, name, problem, refused: refused.includes(problem), go: () => openAt(index) })
  )
  return entries.sort((a, b) => Number(b.refused) - Number(a.refused) || parseInt(a.name) - parseInt(b.name))
}

function Problems({ entries }: { entries: Entry[] }) {
  const t = useT()
  const [open, setOpen] = React.useState(false)
  const refused = entries.filter((entry) => entry.refused)
  if (!entries.length) return null
  const list = (title: string, some: Entry[]) =>
    some.length ? (
      <section className="flex flex-col gap-1">
        <h3 className="text-muted-foreground px-2 text-xs font-medium">{title}</h3>
        <ul>
          {some.map(({ key, name, problem, go }) => (
            <li key={key}>
              <button
                type="button"
                className="hover:bg-muted focus-visible:ring-ring/50 flex w-full flex-col rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-[3px]"
                onClick={() => {
                  setOpen(false)
                  // Once the list has given the focus back: the window takes it then.
                  requestAnimationFrame(go)
                }}
              >
                <span className="line-clamp-1 font-medium">{name}</span>
                <span className="text-muted-foreground">{problem}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            data-slot="workflow-problems"
            data-refused={refused.length || undefined}
            className={refused.length ? "text-destructive hover:text-destructive" : "text-warning hover:text-warning"}
          >
            <TriangleAlert />
            {refused.length
              ? counted(refused.length, "{{count}} problem", "{{count}} problems")
              : counted(entries.length, "{{count}} point to check", "{{count}} points to check")}
          </Button>
        }
      />
      <PopoverContent align="end" className="flex max-h-96 w-80 max-w-[calc(100vw-1rem)] flex-col gap-3 overflow-y-auto rounded-xl p-2">
        {list(t("To fix before it can be launched"), refused)}
        {list(t("Worth a look"), entries.filter((entry) => !entry.refused))}
      </PopoverContent>
    </Popover>
  )
}

/** As the server cuts it. */
const LONGEST_DESCRIPTION = 200

/** A field of the bar: written where it is read, and drawn as a field once it is pointed at. */
const FIELD =
  "placeholder:text-muted-foreground/60 hover:border-border focus-visible:border-ring focus-visible:ring-ring/30 rounded-lg border border-transparent bg-transparent px-2 outline-none focus-visible:ring-[3px]"

/** The workflow's own bar: its icon, its name, its line, its project, whether it is saved, and what is done with it. */
export function EditorBar() {
  const t = useT()
  const context = useFormContext()
  const view = useCurrentViewResourceContext()
  const { drawn, setSave } = React.use(EditingContext)
  const workflow = (view.data ?? undefined) as WorkflowItem | undefined
  const readOnly = view.resourceAction === ActionList.read
  const id = view.resourceAction === ActionList.create ? "" : (workflow?.id ?? "")
  const problems = useProblems(workflow, readOnly)
  const { form } = context
  const inputs = getFormInputsFromForm(form)
  const input = (field: string) => inputs.find((one) => one.name === field)
  const [name, project, description] = [input("name"), input("project"), input("description")]
  const valueOf = (field: string) => String(input(field)?.value ?? "")
  const wrong = name?.violations?.map(({ message }) => message).join(" ")
  const saving = Boolean(form.loading)

  const latest = React.useRef(context)
  React.useLayoutEffect(() => {
    latest.current = context
  })
  const bar = React.useRef<HTMLFormElement>(null)
  React.useLayoutEffect(() => (bar.current ? measureUnder(bar.current) : undefined), [])
  const save = React.useCallback(() => void latest.current.onSubmit?.(), [])
  React.useEffect(() => {
    if (readOnly) return
    setSave(save)
    return () => setSave(undefined)
  }, [readOnly, save, setSave])

  /** Saved, and its id; empty when it was refused. The form's own answer is the same either way: the resource's is not. */
  const saved = async () => {
    let made = ""
    const watch = view.resource?.onChange.subscribe(({ data }) => {
      made = String((data as WorkflowItem).id)
    })
    try {
      await latest.current.onSubmit?.()
    } finally {
      watch?.unsubscribe()
    }
    return made
  }

  const unsaved = !readOnly && (drawn.unsaved || !id)
  const refused = problems.some((entry) => entry.refused)
  const blocked = !drawn.mode
    ? undefined
    : !drawn.order.length
      ? t("Add a first node to start the workflow.")
      : drawn.order.length > MOST_NODES
        ? t("a workflow holds at most {{count}} nodes", { count: MOST_NODES })
        : refused
          ? t("Fix what keeps it from being launched first.")
          : undefined
  const back = readOnly || !id ? { to: workflowsHref(), label: t("Workflows") } : { to: workflowHref(id), label: t("Back to the workflow") }

  return (
    <form
      ref={bar}
      noValidate
      data-slot="workflow-bar"
      className="flex flex-wrap items-center gap-x-2 gap-y-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        if (!readOnly) save()
      }}
    >
      <Link to={back.to} aria-label={back.label} title={back.label} className={buttonVariants({ variant: "ghost", size: "icon-sm" })}>
        <ArrowLeft />
      </Link>
      {readOnly ? (
        workflow && <WorkflowBadge of={workflow} className="size-9" />
      ) : (
        <WorkflowLookButton
          icon={valueOf("icon")}
          color={valueOf("color")}
          onChange={(patch) => {
            for (const [field, value] of Object.entries(patch)) context.onChange?.({ ...input(field), value })
          }}
        />
      )}
      {readOnly ? (
        <h2 className="min-w-0 truncate px-2 text-lg font-semibold tracking-tight max-sm:flex-1 max-sm:basis-1/2">{workflow?.name}</h2>
      ) : (
        <input
          aria-label={t("Name")}
          name="name"
          value={String(name?.value ?? "")}
          placeholder={name?.placeholder}
          autoComplete="off"
          aria-invalid={wrong ? true : undefined}
          aria-errormessage={wrong ? "workflow-name-problem" : undefined}
          onChange={(event) => name && context.onChange?.({ ...name, value: event.target.value, violations: [] })}
          className={cn(
            FIELD,
            "aria-invalid:border-destructive field-sizing-content h-9 max-w-full min-w-40 text-lg font-semibold tracking-tight max-sm:flex-1 max-sm:basis-1/2 sm:max-w-96"
          )}
        />
      )}
      {readOnly ? (
        <span className="text-muted-foreground truncate text-sm max-sm:order-2">{workflow?.project_name}</span>
      ) : project ? (
        <div className="w-44 max-sm:order-2 [&_[data-slot=field-label]]:sr-only [&_[data-slot=field]]:my-0 [&_[data-slot=field]]:gap-0">
          <InputControllerProvider key={`${project.id}${form.version}`} formInput={project} />
        </div>
      ) : null}
      {/* On a phone, in the bar's own lines: « Delete » beside the name, and the two buttons share the last. */}
      <div className="ml-auto flex items-center gap-2 max-sm:contents max-sm:*:order-3">
        {readOnly || (!id && !drawn.unsaved) ? null : (
          <span role="status" data-slot="workflow-saved" className="text-muted-foreground flex items-center gap-1.5 text-sm max-sm:order-2!">
            {saving ? (
              <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
            ) : unsaved ? (
              <CircleDot aria-hidden="true" className="text-warning size-3.5" />
            ) : (
              <Check aria-hidden="true" className="text-success size-3.5" />
            )}
            {saving ? t("Saving…") : unsaved ? t("Not saved") : t("Everything is saved")}
          </span>
        )}
        <Problems entries={problems} />
        {readOnly ? canAct() && (
          <Link to={workflowUpdateHref(id)} className={cn(buttonVariants({ variant: "outline" }), "max-sm:flex-1")}>
            <Pencil />
            {t("Edit")}
          </Link>
        ) : (
          <Button type="submit" className="max-sm:flex-1" variant={unsaved ? "default" : "outline"} disabled={saving || !context.ready}>
            {t("Save")}
          </Button>
        )}
        <LaunchButton id={id} className="max-sm:flex-1" variant={unsaved ? "outline" : "default"} blocked={blocked} before={unsaved ? saved : undefined} />
        {id ? (
          <div className="max-sm:order-1!">
            <ResourceViewButton action={ActionList.delete} id={id}>
              <span className={buttonVariants({ variant: "ghost", size: "icon" })} title={t("Delete the workflow")}>
                <Trash2 />
                <span className="sr-only">{t("Delete the workflow")}</span>
              </span>
            </ResourceViewButton>
          </div>
        ) : null}
      </div>
      {/* On a line of its own, and none for a workflow that is read and has nothing to say there. */}
      {readOnly ? (
        workflow?.description ? <p className="text-muted-foreground order-4 w-full px-2 text-sm max-sm:order-1 sm:pl-10">{workflow.description}</p> : null
      ) : (
        <input
          aria-label={t("Description")}
          name="description"
          value={valueOf("description")}
          placeholder={t("What it is for, in a line")}
          maxLength={LONGEST_DESCRIPTION}
          autoComplete="off"
          onChange={(event) => description && context.onChange?.({ ...description, value: event.target.value })}
          className={cn(FIELD, "order-4 h-7 w-full text-sm max-sm:order-1 sm:ml-8")}
        />
      )}
      {wrong ? (
        <p id="workflow-name-problem" role="alert" className="text-destructive w-full pl-10 text-sm">
          {wrong}
        </p>
      ) : null}
    </form>
  )
}
