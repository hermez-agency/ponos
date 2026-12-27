import * as React from "react"
import { Play, Square, Workflow as WorkflowIcon } from "lucide-react"
import { toast } from "sonner"
import { ActionList } from "react-data-form"
import {
  Link,
  ResourceViewButton,
  useCurrentViewResourceContext,
  useNavigate,
  workflowView,
  type ListComponentPropsInterface,
} from "react-resource-view"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useFrench, useT } from "@/lib/i18n"
import { count } from "@/lib/numbers"
import { locale } from "@/lib/recurrence"
import { canAct } from "@/lib/role"
import type { WorkflowDetail, WorkflowRun, WorkflowRunSummary, WorkflowStep } from "@/lib/types"
import { cn } from "@/lib/utils"
import { RUN_WORDS, toldWorkflow, workflowFrench } from "@/lib/workflow-words"
import { scheduleHref } from "@/resources/schedules"
import { ticketHref } from "@/resources/tickets"
import { workflowHref, workflowRunHref, type WorkflowItem, type WorkflowRunItem } from "@/resources/workflows"

import { ConfirmDialog } from "./confirm-dialog"
import { EmptyState } from "./empty-state"
import { WorkflowNodeSettings } from "./workflow-node-settings"

/* The pages of the workflows and of their executions — see `resources/workflows.tsx`. */

const Graph = workflowView<WorkflowItem>({ extraNodeFields: WorkflowNodeSettings })

/** The package's graph, once its French is in: not drawn in English first. */
export function WorkflowForm() {
  return useFrench(workflowFrench) ? <Graph /> : null
}

const RunBadge = ({ status }: { status: WorkflowRun["status"] }) => {
  const t = useT()
  return <Badge variant={status === "failed" ? "destructive" : "secondary"}>{t(RUN_WORDS[status])}</Badge>
}

const moment = (value: string) =>
  value ? new Date(value).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : ""

/** « Launch »: an execution asked for, and its page opened. */
function LaunchButton({ id, size }: { id: string; size?: "sm" }) {
  const t = useT()
  const navigate = useNavigate()
  const [busy, setBusy] = React.useState(false)
  if (!canAct()) return null
  const launch = async () => {
    setBusy(true)
    try {
      const run = await api.launchWorkflow(id)
      toast.success(t("Workflow launched"))
      void navigate({ to: workflowRunHref(run.id) })
    } catch (error) {
      toast.error(toldWorkflow(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size={size} disabled={busy} onClick={() => void launch()} data-slot="workflow-launch">
      <Play />
      {t("Launch")}
    </Button>
  )
}

/* -- the list ---------------------------------------------------------------- */

export function WorkflowCards({ rows = [] }: ListComponentPropsInterface) {
  const t = useT()
  const ready = useFrench(workflowFrench)
  if (!ready) return null
  return (
    <div className="@container w-full">
      <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3" data-slot="workflows-items">
        {rows.map((row) => {
          const workflow = row.data as WorkflowItem
          const nodes = count(workflow.nodes.length, "{{count}} node", "{{count}} nodes")
          return (
            <li key={workflow.id} data-slot="workflows-item" className="bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm">
              <div className="flex min-w-0 flex-col gap-1">
                <Link to={workflowHref(workflow.id)} className="hover:text-primary truncate font-medium underline-offset-2 hover:underline">
                  {workflow.name}
                </Link>
                <span className="text-muted-foreground truncate text-xs">
                  {[workflow.project_name, t(nodes.key, nodes.params)].filter(Boolean).join(" · ")}
                </span>
                <span className="text-muted-foreground text-xs">
                  {workflow.last_run
                    ? t("Last execution: {{status}}", { status: t(RUN_WORDS[workflow.last_run.status]) })
                    : t("Never launched")}
                </span>
              </div>
              <div className="mt-auto flex flex-wrap items-center gap-2">
                <LaunchButton id={workflow.id} size="sm" />
                <ResourceViewButton action={ActionList.update} id={workflow.id} />
                <ResourceViewButton action={ActionList.delete} id={workflow.id} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function NoWorkflow() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  if (!ready) return null
  return (
    <EmptyState icon={WorkflowIcon} title={t("No workflow yet")}>
      {t("Prompts chained into tickets, each handed the result of the one before.")}
    </EmptyState>
  )
}

/* -- one workflow ------------------------------------------------------------ */

export function WorkflowPage() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  const view = useCurrentViewResourceContext()
  const workflow = view.data as (WorkflowItem & { runs: WorkflowDetail["runs"] }) | undefined
  if (!ready) return null
  if (!workflow) return <Graph />
  const runs: WorkflowRunSummary[] = workflow.runs ?? []
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground mr-auto text-sm">{workflow.project_name}</span>
        <LaunchButton id={workflow.id} />
        <ResourceViewButton action={ActionList.update} id={workflow.id} />
        <ResourceViewButton action={ActionList.delete} id={workflow.id} />
      </div>
      <Graph />
      <section className="flex flex-col gap-2" data-slot="workflow-runs">
        <h2 className="text-sm font-medium">{t("Executions")}</h2>
        {runs.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("No execution yet.")}</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-xl border">
            {runs.map((run) => (
              <li key={run.id}>
                <Link to={workflowRunHref(run.id)} className="hover:bg-muted/50 flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span>{moment(run.created)}</span>
                  <RunBadge status={run.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/* -- one execution ----------------------------------------------------------- */

const POLL_MS = 2500

const NOTES = {
  "ticket-cancelled": "The ticket was cancelled: {{detail}}",
  "ticket-deleted": "The ticket was deleted: {{detail}}",
  "answer-invalid": "The model’s answer was not one of the outputs: {{detail}}",
  "model-failed": "The model could not be reached for: {{detail}}",
} as const

/** What a prompt node under way waits on, by its ticket's status. */
const WAITS: Record<string, string> = {
  blocked: "Waiting: the ticket is blocked, on a question or a failure.",
  review: "Waiting for your review of the ticket.",
  validated: "Waiting for the validated ticket to be done.",
  paused: "Waiting: the ticket is paused or set aside.",
  draft: "Waiting: the ticket is paused or set aside.",
  waiting: "The ticket is waiting for its turn.",
  ready: "The ticket is waiting for its turn.",
  progress: "The ticket is being worked on.",
}

const STEP_WORDS = { pending: "Pending", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped" } as const

function StepRow({ step, over }: { step: WorkflowStep; over: boolean }) {
  const t = useT()
  const chosen = step.chosen === "yes" ? "Yes" : step.chosen === "no" ? "No" : step.chosen === "default" ? "Default" : step.chosen
  return (
    <li className="flex flex-col gap-1 p-3 text-sm" data-slot="workflow-step" data-status={step.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 truncate font-medium">{step.title}</span>
        <Badge variant={step.status === "failed" ? "destructive" : "secondary"}>{t(STEP_WORDS[step.status])}</Badge>
      </div>
      {step.ticket ? (
        <Link to={ticketHref(step.ticket)} className={cn(buttonVariants({ variant: "link", size: "sm" }), "h-auto self-start p-0")}>
          {step.public_id}
        </Link>
      ) : null}
      {chosen ? <span>{t("Chosen: {{output}}", { output: t(chosen) })}</span> : null}
      {step.reason ? <span className="text-muted-foreground">{step.reason}</span> : null}
      {step.status === "running" && !over && WAITS[step.ticket_status] ? (
        <span className="text-muted-foreground">{t(WAITS[step.ticket_status])}</span>
      ) : null}
    </li>
  )
}

export function WorkflowRunPage() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  const view = useCurrentViewResourceContext()
  const run = view.data as WorkflowRunItem | undefined
  const [asked, setAsked] = React.useState(false)
  // Read again while it goes: the daemon moves it, and nothing says so here.
  const fetchData = React.useRef(view.fetchData)
  fetchData.current = view.fetchData
  const running = run?.status === "running"
  React.useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void fetchData.current?.(), POLL_MS)
    return () => clearInterval(timer)
  }, [running])
  if (!ready) return null
  if (!run) return <Graph />
  const stop = async () => {
    setAsked(false)
    try {
      await api.stopWorkflowRun(run.id)
    } catch (error) {
      toast.error(toldWorkflow(error))
    }
    await fetchData.current?.()
  }
  return (
    <div className="flex flex-col gap-4" data-slot="workflow-run" data-status={run.status}>
      <div className="flex flex-wrap items-center gap-2">
        <RunBadge status={run.status} />
        <span className="text-muted-foreground mr-auto text-sm">
          {[run.project_name, moment(run.created)].filter(Boolean).join(" · ")}
        </span>
        <Link to={workflowHref(run.workflow)} className={buttonVariants({ variant: "outline" })}>
          {t("Back to the workflow")}
        </Link>
        {running && canAct() ? (
          <Button variant="destructive" onClick={() => setAsked(true)} data-slot="workflow-stop">
            <Square />
            {t("Stop the execution")}
          </Button>
        ) : null}
      </div>
      {run.ticket ? (
        <p className="text-sm" data-slot="workflow-run-ticket">
          {t("Launched from the ticket")}{" "}
          <Link to={ticketHref(run.ticket.id)} className="underline underline-offset-2">
            {[run.ticket.public_id, run.ticket.title].filter(Boolean).join(" · ")}
          </Link>
        </p>
      ) : null}
      {run.schedule ? (
        <p className="text-sm" data-slot="workflow-run-schedule">
          {t("Launched by the recurrence")}{" "}
          {run.schedule.exists ? (
            <Link to={scheduleHref(run.schedule.id)} className="underline underline-offset-2">
              {run.schedule.name}
            </Link>
          ) : (
            <span>{run.schedule.name || "—"}</span>
          )}
        </p>
      ) : null}
      {run.note ? (
        <Alert variant="destructive">
          <AlertDescription>{t(NOTES[run.note], { detail: run.detail })}</AlertDescription>
        </Alert>
      ) : null}
      <Graph />
      <ul className="flex flex-col divide-y rounded-xl border" data-slot="workflow-steps">
        {run.steps.map((step) => (
          <StepRow key={step.node} step={step} over={!running} />
        ))}
      </ul>
      <ConfirmDialog
        open={asked}
        onOpenChange={setAsked}
        title={t("Stop this execution?")}
        description={t("No further ticket is created. A ticket already made goes on: cancel it from its page if it should not.")}
        confirm={t("Stop the execution")}
        destructive
        onConfirm={() => void stop()}
      />
    </div>
  )
}
