import * as React from "react"
import { ArrowLeft, CalendarClock, CircleDollarSign, Clock, Hand, History, Play, RotateCcw, Square, SquareCheck, TriangleAlert, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { Link, useCurrentViewResourceContext, workflowView } from "react-resource-view"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useStatus } from "@/hooks/use-console"
import { api } from "@/lib/api"
import { useFrench, useT } from "@/lib/i18n"
import { cents } from "@/lib/numbers"
import { canAct } from "@/lib/role"
import type { WorkflowRun, WorkflowTied } from "@/lib/types"
import { cn } from "@/lib/utils"
import { measureUnder, OVER_CORNER, STEP_ALONE, UNDER_WAY } from "@/lib/workflow-package"
import { haltOf, progressOf, standsOf, underWay } from "@/lib/workflow-run"
import { RUN_WORDS, toldWorkflow, workflowFrench } from "@/lib/workflow-words"
import { scheduleHref } from "@/resources/schedules"
import { ticketHref } from "@/resources/tickets"
import { workflowHref, workflowRunHref, type WorkflowRunItem } from "@/resources/workflows"

import { ConfirmDialog } from "./confirm-dialog"
import { CANVAS, FRAME, useWorkflowFrame } from "./workflow-frame"
import { NodeIcon, nodeAccent } from "./workflow-look"
import { Elapsed, ExecutionContext, moment, NOTES, ResumeDialog, StepFoot, StepListed, StepWindow } from "./workflow-step"
import { OpenedContext } from "./workflow-window"

/* The page of an execution: one bar, and the graph it was launched with over all the screen has left, each node
 * saying where it stands. A click opens the step in the window of the editor's nodes (`workflow-step.tsx`); on a
 * phone the graph is the list of the steps, and there is no other.
 *
 * Nothing is asked every few seconds: the console's stream says which executions moved, and this one is read
 * again when it is named — or when the stream comes back, for what was said meanwhile. */

/** The graph an execution was launched with: a node says at its foot what it took, once it has begun. */
const Graph = workflowView<WorkflowRunItem>({
  nodeIcon: (node) => <NodeIcon node={node} />,
  nodeAccent,
  nodeFooter: ({ id, status }) => (status && status !== "pending" && status !== "skipped" ? <StepFoot node={id} /> : null),
  extraNodeFields: StepListed,
  nodeFrame: StepWindow,
  canvasClassName: CANVAS,
})

export const RunBadge = ({ status, waits }: { status: WorkflowRun["status"]; waits?: boolean }) => {
  const t = useT()
  const variants = { running: "secondary", done: "success", failed: "destructive", stopped: "outline" } as const
  return <Badge variant={waits ? "warning" : variants[status]}>{waits ? t("Waiting for you") : t(RUN_WORDS[status])}</Badge>
}

/** Calls `reread` each time the stream says that this execution moved — any of them, for "" —, and when it is back after a silence. */
export function useMoves(id: string, reread: () => void) {
  const latest = React.useRef(reread)
  React.useLayoutEffect(() => {
    latest.current = reread
  })
  React.useEffect(() => {
    const hear = (event: Event) => {
      if (!id || (event as CustomEvent<string[]>).detail.includes(id)) latest.current()
    }
    window.addEventListener("ponos:workflows", hear)
    return () => window.removeEventListener("ponos:workflows", hear)
  }, [id])
  const { connection } = useStatus()
  const before = React.useRef(connection)
  React.useEffect(() => {
    if (connection === "live" && before.current !== "live") latest.current()
    before.current = connection
  }, [connection])
}

export function WorkflowRunPage() {
  const ready = useFrench(workflowFrench)
  const view = useCurrentViewResourceContext()
  const run = view.data as WorkflowRunItem | undefined
  if (!ready) return null
  // Not there yet, or never: the package says it.
  if (!run) return <Graph />
  return <Execution key={run.id} run={run} reread={async () => void (await view.fetchData?.())} />
}

function Execution({ run, reread }: { run: WorkflowRunItem; reread: () => Promise<void> }) {
  const { frame, drawn, show, inWindow, isInWindow, open } = useWorkflowFrame()
  const [resuming, setResuming] = React.useState("")
  useMoves(run.id, () => void reread())
  const execution = React.useMemo(() => ({ run, read: Date.now(), resume: setResuming }), [run])
  const opened = React.useMemo(() => ({ show, inWindow }), [show, inWindow])
  const at = underWay(run.steps)
  return (
    <ExecutionContext value={execution}>
      <OpenedContext value={opened}>
        <div className="flex flex-col gap-3" data-slot="workflow-run" data-status={run.status}>
          <RunBar run={run} read={execution.read} reread={reread} open={open} resume={setResuming} />
          <div
            ref={frame}
            data-in-window={isInWindow || undefined}
            className={cn(
              FRAME,
              UNDER_WAY[(at && standsOf(at)) || "working"],
              drawn.mode === "graph" && OVER_CORNER,
              STEP_ALONE
            )}
          >
            <Graph />
          </div>
        </div>
        {resuming ? <ResumeDialog key={resuming} run={run} node={resuming} onClose={() => setResuming("")} /> : null}
      </OpenedContext>
    </ExecutionContext>
  )
}

/* -- the bar ------------------------------------------------------------------------ */

/** `label` names a value that does not say what it is: the text of the others does. */
function Fact({ icon: Icon, label, slot, children }: { icon: LucideIcon; label?: string; slot: string; children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={label} data-slot={slot}>
      <Icon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
      {label ? <span className="sr-only">{label}</span> : null}
      {children}
    </span>
  )
}

const LINK = "underline underline-offset-2"

/** What the execution was launched from, and when. */
function Origin({ run }: { run: WorkflowRun }) {
  const t = useT()
  const on = <span className="text-muted-foreground whitespace-nowrap">{moment(run.created)}</span>
  if (run.ticket) {
    return (
      <Fact icon={SquareCheck} slot="workflow-run-ticket">
        <span className="min-w-0 truncate max-sm:whitespace-normal">
          {t("Launched from the ticket")}{" "}
          <Link to={ticketHref(run.ticket.id)} className={LINK}>
            {[run.ticket.public_id, run.ticket.title].filter(Boolean).join(" · ")}
          </Link>
        </span>
        {on}
      </Fact>
    )
  }
  if (run.schedule) {
    return (
      <Fact icon={CalendarClock} slot="workflow-run-schedule">
        <span className="min-w-0 truncate max-sm:whitespace-normal">
          {t("Launched by the recurrence")}{" "}
          {run.schedule.exists ? (
            <Link to={scheduleHref(run.schedule.id)} className={LINK}>
              {run.schedule.name}
            </Link>
          ) : (
            <span>{run.schedule.name || "—"}</span>
          )}
        </span>
        {on}
      </Fact>
    )
  }
  return (
    <Fact icon={Play} slot="workflow-run-hand">
      <span>{t("Launched by hand")}</span>
      {on}
    </Fact>
  )
}

const TONES = { warning: "border-warning/50 bg-warning/10", destructive: "border-destructive/40 bg-destructive/10 text-destructive" } as const

/** A line under the facts: what the execution stopped on, or who it waits for, and the step it is about. */
function Notice({ tone, icon: Icon, slot, children, action }: { tone: keyof typeof TONES; icon: LucideIcon; slot: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div data-slot={slot} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-sm", TONES[tone])}>
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", tone === "warning" && "text-warning")} />
      <span className="min-w-0 flex-1 basis-32 break-words">{children}</span>
      {action}
    </div>
  )
}

const WAITS = {
  answer: "“{{title}}” waits for your answer.",
  unblock: "“{{title}}” is blocked, and waits for you.",
  review: "“{{title}}” waits for your review.",
  paused: "“{{title}}” waits: its ticket is set aside.",
} as const

const tied = ({ id, created }: WorkflowTied) => (
  <Link key={id} to={workflowRunHref(id)} className={cn(LINK, "whitespace-nowrap")}>
    {moment(created)}
  </Link>
)

/** Where the execution is, how far it has come, what it took so far, and what can be done with it. */
function RunBar({
  run,
  read,
  reread,
  open,
  resume,
}: {
  run: WorkflowRun
  read: number
  reread: () => Promise<void>
  open: (node: string) => void
  resume: (node: string) => void
}) {
  const t = useT()
  const [asked, setAsked] = React.useState(false)
  const bar = React.useRef<HTMLElement>(null)
  React.useLayoutEffect(() => (bar.current ? measureUnder(bar.current) : undefined), [])
  const going = run.status === "running"
  const { done, count } = progressOf(run.steps)
  const at = underWay(run.steps)
  const waits = going && at && at.waits !== "turn" ? at.waits : ""
  const halt = canAct() ? haltOf(run.steps) : undefined
  const stop = async () => {
    try {
      await api.stopWorkflowRun(run.id)
    } catch (error) {
      toast.error(toldWorkflow(error))
    }
    await reread()
  }
  return (
    <header ref={bar} data-slot="workflow-run-bar" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <Link
          to={workflowHref(run.workflow)}
          aria-label={t("Back to the workflow")}
          title={t("Back to the workflow")}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <ArrowLeft />
        </Link>
        <h2 className="min-w-0 truncate px-1 text-lg font-semibold tracking-tight max-sm:flex-1">{run.name}</h2>
        <span role="status" className="flex shrink-0">
          <RunBadge status={run.status} waits={waits !== ""} />
        </span>
        <span className="text-muted-foreground truncate text-sm max-sm:hidden">{run.project_name}</span>
        <div className={cn("ml-auto flex items-center gap-2", halt && "max-sm:w-full")}>
          {going && canAct() ? (
            <Button variant="outline" title={t("Stop the execution")} onClick={() => setAsked(true)} data-slot="workflow-stop">
              <Square />
              <span className="max-sm:sr-only">{t("Stop the execution")}</span>
            </Button>
          ) : null}
          {halt ? (
            <Button
              variant={run.resumed_by ? "outline" : "default"}
              className="max-sm:flex-1"
              onClick={() => resume(halt.node)}
              data-slot="workflow-run-resume"
            >
              <RotateCcw />
              {t("Resume")}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-sm sm:gap-x-5">
        <span className="flex items-center gap-2" data-slot="workflow-run-progress">
          <Progress value={count ? (100 * done) / count : 0} aria-label={t("Progress")} className="w-12 sm:w-24" />
          <span className="tabular-nums">{t("{{done}} of {{count}} steps", { done: String(done), count: String(count) })}</span>
        </span>
        <Fact icon={Clock} label={t("Total time")} slot="workflow-run-time">
          <Elapsed seconds={run.seconds} read={read} going={going} />
        </Fact>
        <Fact icon={CircleDollarSign} label={t("Total cost")} slot="workflow-run-cost">
          <span className="tabular-nums">{cents(run.cost)}</span>
        </Fact>
        <Origin run={run} />
        {run.resumed_from ? (
          <Fact icon={History} slot="workflow-run-from">
            <span className="min-w-0">
              {t("Resumes the execution of")} {tied(run.resumed_from)} {t("at “{{title}}”", { title: run.resumed_from.title })}
            </span>
          </Fact>
        ) : null}
        {run.resumed_by ? (
          <Fact icon={RotateCcw} slot="workflow-run-by">
            <span className="flex min-w-0 flex-wrap gap-x-3">
              {run.resumed_by.map((one) => (
                <span key={one.id}>
                  {t("Resumed on")} {tied(one)} {t("at “{{title}}”", { title: one.title })} · {t(RUN_WORDS[one.status])}
                </span>
              ))}
            </span>
          </Fact>
        ) : null}
      </div>
      {waits && at ? (
        <Notice
          tone="warning"
          icon={Hand}
          slot="workflow-run-waits"
          action={
            <Button variant="outline" size="sm" onClick={() => open(at.node)}>
              {t("Open the step")}
            </Button>
          }
        >
          {t(WAITS[waits], { title: at.title })}
        </Notice>
      ) : null}
      {run.note ? (
        <Notice tone="destructive" icon={TriangleAlert} slot="workflow-run-failure">
          {t(NOTES[run.note], { detail: run.detail })}
        </Notice>
      ) : null}
      <ConfirmDialog
        open={asked}
        onOpenChange={setAsked}
        title={t("Stop this execution?")}
        description={t("No further ticket is created. A ticket already made goes on: cancel it from its page if it should not.")}
        confirm={t("Stop the execution")}
        destructive
        onConfirm={stop}
      />
    </header>
  )
}
