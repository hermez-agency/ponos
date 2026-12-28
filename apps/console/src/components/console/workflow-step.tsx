import * as React from "react"
import { CircleDollarSign, Clock, Hand, History, Hourglass, RotateCcw, Square, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { Link, useNavigate, type WorkflowExtraNodeFieldsProps, type WorkflowNodeData, type WorkflowNodeFrameProps } from "react-resource-view"

import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useSteps } from "@/hooks/use-console"
import { api, why } from "@/lib/api"
import { useT } from "@/lib/i18n"
import { cents } from "@/lib/numbers"
import { locale } from "@/lib/recurrence"
import { canAct } from "@/lib/role"
import { doing } from "@/lib/thinking"
import type { WorkflowRun, WorkflowStep, WorkflowStepTexts } from "@/lib/types"
import { cn } from "@/lib/utils"
import { replayOf, standsOf } from "@/lib/workflow-run"
import { toldWorkflow } from "@/lib/workflow-words"
import { clock } from "@/lib/worktime"
import { ticketHref } from "@/resources/tickets"
import { workflowRunHref, type WorkflowRunItem } from "@/resources/workflows"

import { ConfirmDialog } from "./confirm-dialog"
import { Markdown } from "./markdown"
import { useNow } from "./ticket-time"
import { NodeIcon } from "./workflow-look"
import { WorkflowNodeSettings } from "./workflow-node-settings"
import { NodeFrame, useListed } from "./workflow-window"

/* One step of an execution: the foot of its node, the window it opens in, and what taking the execution up again
 * from it would do. The page around them is `workflow-run.tsx`.
 *
 * The package's own fields are not drawn here: they say what the workflow asks, which the ticket of a step has
 * more of — what the steps before handed to it, and what came out. Those texts are read when the step is opened,
 * and not with the execution, which is read again each time something of it moves. */

export interface Execution {
  run: WorkflowRunItem
  /** When it was read, in ms: its clocks go on from there. */
  read: number
  /** Asks to take it up again at that step. */
  resume: (node: string) => void
}
export const ExecutionContext = React.createContext<Execution | null>(null)

const stepOf = ({ run }: Execution, node: string) => run.steps.find((step) => step.node === node)

export const moment = (value: string) =>
  value ? new Date(value).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : ""

/** Why an execution failed. */
export const NOTES = {
  "ticket-cancelled": "The ticket was cancelled: {{detail}}",
  "ticket-deleted": "The ticket was deleted: {{detail}}",
  "answer-invalid": "The model’s answer was not one of the outputs: {{detail}}",
  "model-failed": "The model could not be reached for: {{detail}}",
} as const

/* -- what it says of itself, small ------------------------------------------------- */

/** A span of time, going on while `going`. */
export function Elapsed({ seconds, read, going }: { seconds: number; read: number; going: boolean }) {
  const t = useT()
  const now = useNow(going)
  const said = clock(seconds + (going ? Math.max(0, now - read) / 1000 : 0))
  return <span className="tabular-nums">{t(said.key, said.params)}</span>
}

/** What the session of a ticket is doing now, in a few words; nothing while it has none. */
function Activity({ ticket, className }: { ticket: string; className?: string }) {
  const t = useT()
  const { sessions } = useSteps()
  // A session goes by the short id of its ticket, which is the end of the whole one.
  const session = sessions.find(({ source }) => source && ticket.endsWith(source))
  if (!session?.steps.length) return null
  const { key, params } = doing(session.steps)
  return (
    <span data-slot="workflow-step-activity" className={cn("block truncate", className)}>
      {t(key, params)}
    </span>
  )
}

const HELD = {
  answer: "Waits for your answer",
  unblock: "Blocked, waits for you",
  review: "Waits for your review",
  paused: "Set aside",
  turn: "In line",
} as const

/** The word on a node under way that is not at work: the package says « Running » of them all. */
function Held({ step }: { step: WorkflowStep }) {
  const t = useT()
  const stands = standsOf(step)
  if (stands === "person" || stands === "queued") {
    const Icon = stands === "person" ? Hand : Hourglass
    return (
      <span className={cn("flex w-full items-center gap-1.5 font-medium", stands === "person" && "text-warning")}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        {step.waits ? t(HELD[step.waits]) : null}
      </span>
    )
  }
  return stands === "stopped" ? (
    <span className="flex w-full items-center gap-1.5 font-medium">
      <Square aria-hidden="true" className="size-3 shrink-0" />
      {t("Under way when it was stopped")}
    </span>
  ) : null
}

const OUTPUTS: Record<string, string> = { yes: "Yes", no: "No", default: "Default" }
const chosenOf = ({ chosen }: WorkflowStep) => OUTPUTS[chosen] ?? chosen

/** The foot of a node: what holds it, or what it is doing, how long it took and what it cost. */
export function StepFoot({ node }: { node: string }) {
  const t = useT()
  const execution = React.use(ExecutionContext)
  const step = execution && stepOf(execution, node)
  if (!step) return null
  return (
    <>
      <Held step={step} />
      {standsOf(step) === "working" && step.ticket ? <Activity ticket={step.ticket} className="w-full" /> : null}
      {step.chosen ? <span className="max-w-full truncate font-medium">→ {t(chosenOf(step))}</span> : null}
      {step.kept ? (
        <span className="flex items-center gap-1" title={t("Kept from the execution it resumes")}>
          <History aria-hidden="true" className="size-3.5" />
          {t("Kept")}
        </span>
      ) : null}
      {step.seconds === null ? null : (
        <span data-slot="workflow-step-time" className="flex items-center gap-1">
          <Clock aria-hidden="true" className="size-3.5" />
          <Elapsed seconds={step.seconds} read={execution.read} going={step.status === "running"} />
        </span>
      )}
      {step.cost ? (
        <span data-slot="workflow-step-cost" className="flex items-center gap-1 tabular-nums">
          <CircleDollarSign aria-hidden="true" className="size-3.5" />
          {cents(step.cost)}
        </span>
      ) : null}
    </>
  )
}

/* -- the step, opened ---------------------------------------------------------------- */

const TONES = {
  plain: "bg-muted/50",
  info: "border-info/40 bg-info/10",
  warning: "border-warning/50 bg-warning/10",
  destructive: "border-destructive/40 bg-destructive/10",
} as const

function Panel({ tone, title, children, action }: { tone: keyof typeof TONES; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div data-slot="workflow-step-state" className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3", TONES[tone])}>
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{title}</p>
        {children ? <div className="text-muted-foreground mt-0.5">{children}</div> : null}
      </div>
      {action}
    </div>
  )
}

const WAITS = {
  answer: {
    title: "It waits for your answer",
    text: "Its session asked a question. Once you have answered on the ticket, the execution goes on by itself.",
    action: "Answer",
    tab: "discussion",
  },
  unblock: {
    title: "Its ticket is blocked",
    text: "It could not go on by itself. Once it is unblocked, the execution goes on by itself.",
    action: "Unblock",
    tab: "discussion",
  },
  review: {
    title: "It waits for your review",
    text: "Its result is ready. Once the ticket is validated and done, the execution goes on by itself.",
    action: "Review and decide",
    tab: "decide",
  },
  paused: {
    title: "Its ticket is set aside",
    text: "The execution waits for somebody to put it back in line.",
    action: "Open the ticket",
    tab: "",
  },
} as const

/** Where the step stands, in a sentence, and the way to what somebody has to do. */
function StepState({ step, run }: { step: WorkflowStep; run: WorkflowRun }) {
  const t = useT()
  const over = run.status !== "running"
  if (step.kept) {
    return (
      <Panel tone="plain" title={t("Its result was kept")}>
        {t("It did not run again.")}{" "}
        {run.resumed_from ? (
          <Link to={workflowRunHref(run.resumed_from.id)} className="underline underline-offset-2">
            {t("See the execution of {{moment}}", { moment: moment(run.resumed_from.created) })}
          </Link>
        ) : null}
      </Panel>
    )
  }
  switch (step.status) {
    case "running": {
      if (step.waits && step.waits !== "turn") {
        const { title, text, action, tab } = WAITS[step.waits]
        const to = `${ticketHref(step.ticket)}${tab && `&tab=${tab}`}`
        return (
          <Panel
            tone="warning"
            title={t(title)}
            action={
              <Link to={to} data-slot="workflow-step-act" className={buttonVariants()}>
                {t(action)}
              </Link>
            }
          >
            {t(text)}
          </Panel>
        )
      }
      if (step.waits) return <Panel tone="plain" title={t("Its ticket is in line")}>{t("It starts as soon as a place is free.")}</Panel>
      if (step.type !== "prompt") return <Panel tone="info" title={t("The model is choosing the output")} />
      return (
        <Panel tone="info" title={step.ticket_status === "validated" ? t("Its result is being delivered") : t("Its ticket is being worked on")}>
          <Activity ticket={step.ticket} />
        </Panel>
      )
    }
    case "failed":
      return <Panel tone="destructive" title={t("The execution stopped here")}>{run.note ? t(NOTES[run.note], { detail: run.detail }) : null}</Panel>
    case "stopped":
      return (
        <Panel tone="plain" title={t("It was under way when the execution was stopped")}>
          {!step.ticket || step.ticket_status === "cancelled"
            ? null
            : step.ticket_status === "done"
              ? t("Its ticket is done since: the execution can be resumed at the next step.")
              : t("Its ticket goes on by itself.")}
        </Panel>
      )
    case "skipped":
      return <Panel tone="plain" title={t("Another branch was followed")}>{t("This step did not run.")}</Panel>
    case "pending":
      return <Panel tone="plain" title={over ? t("The execution never came to this step") : t("Its turn has not come yet")} />
    default:
      return null
  }
}

/** What the step was sent and gave, read again when its ticket moves. */
function useTexts(run: string, { node, status, ticket_status }: WorkflowStep) {
  const [read, setRead] = React.useState<{ node: string; texts?: WorkflowStepTexts; problem?: string }>({ node })
  React.useEffect(() => {
    let live = true
    api.workflowStepTexts(run, node).then(
      (texts) => live && setRead({ node, texts }),
      (error) => live && setRead({ node, problem: why(error) })
    )
    return () => {
      live = false
    }
  }, [run, node, status, ticket_status])
  return read.node === node ? read : { node }
}

/** A text as long as it is, its beginning until it is asked for. */
function Text({ text }: { text: string }) {
  const t = useT()
  const box = React.useRef<HTMLDivElement>(null)
  const [isLong, setLong] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  React.useLayoutEffect(() => {
    const { current } = box
    if (current && !open) setLong(current.scrollHeight > current.clientHeight + 1)
  }, [text, open])
  return (
    <div className="flex flex-col items-start gap-1">
      <div ref={box} className={cn("w-full min-w-0", !open && "max-h-64 overflow-hidden", isLong && !open && "mask-b-from-70%")}>
        <Markdown text={text} />
      </div>
      {isLong ? (
        <Button variant="link" size="sm" className="h-auto p-0" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("Show less") : t("Show all")}
        </Button>
      ) : null}
    </div>
  )
}

function Section({ title, slot, children }: { title: string; slot: string; children: React.ReactNode }) {
  return (
    <section data-slot={slot} className="flex min-w-0 flex-col gap-2">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  )
}

const STATUS_WORDS = {
  pending: "Pending",
  running: "Running",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
  stopped: "Stopped",
} as const

const BRIEFS: Record<string, string> = { prompt: "What it was asked", if: "Its condition", switch: "Its question" }

function StepBody({ node }: { node: WorkflowNodeData }) {
  const execution = React.use(ExecutionContext)
  const step = execution && stepOf(execution, node.id)
  return step ? <Opened execution={execution} step={step} node={node} /> : null
}

function Opened({ execution, step, node }: { execution: Execution; step: WorkflowStep; node: WorkflowNodeData }) {
  const t = useT()
  const { run, read, resume } = execution
  const { texts, problem } = useTexts(run.id, step)
  const facts: [string, React.ReactNode][] = [
    ["Status", t(standsOf(step) === "person" ? "Waiting for you" : standsOf(step) === "queued" ? "In line" : STATUS_WORDS[step.status])],
    ["Duration", step.seconds === null ? null : <Elapsed seconds={step.seconds} read={read} going={step.status === "running"} />],
    ["Cost", step.cost ? <span className="tabular-nums">{cents(step.cost)}</span> : null],
    [
      "Ticket",
      step.ticket ? (
        <Link to={ticketHref(step.ticket)} data-slot="workflow-step-ticket" className="underline underline-offset-2">
          {step.public_id || t("Open the ticket")}
        </Link>
      ) : null,
    ],
  ]
  return (
    <div data-slot="workflow-step" data-status={step.status} className="flex min-w-0 flex-col gap-5 text-sm">
      <StepState step={step} run={run} />
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {facts.map(([name, value]) =>
          value ? (
            <div key={name}>
              <dt className="text-muted-foreground text-xs">{t(name)}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ) : null
        )}
      </dl>
      {step.replays && canAct() ? (
        <Button variant="outline" className="self-start" data-slot="workflow-step-resume" onClick={() => resume(step.node)}>
          <RotateCcw />
          {t("Resume at this step")}
        </Button>
      ) : null}
      {step.chosen ? (
        <Section title={t("The output it chose")} slot="workflow-step-choice">
          <p className="font-medium">→ {t(chosenOf(step))}</p>
          {step.reason ? <p className="text-muted-foreground">{step.reason}</p> : null}
        </Section>
      ) : null}
      {problem ? <p className="text-destructive">{problem}</p> : null}
      {texts || problem ? null : <Skeleton className="h-24 w-full" />}
      {texts?.result ? (
        <Section title={t("Result")} slot="workflow-step-result">
          <Text text={texts.result} />
        </Section>
      ) : null}
      {texts ? (
        <Section title={t(BRIEFS[step.type] ?? "")} slot="workflow-step-brief">
          <Text text={texts.brief} />
        </Section>
      ) : null}
      {texts?.context.length ? (
        <Section title={t("What it was handed")} slot="workflow-step-context">
          {texts.context.map(({ name, text }, index) => (
            <details key={index} className="group rounded-xl border">
              <summary className="hover:bg-muted/50 cursor-pointer rounded-xl px-3 py-2 font-medium break-words">{name}</summary>
              <div className="border-t px-3 py-2">
                <Markdown text={text} />
              </div>
            </details>
          ))}
        </Section>
      ) : null}
      <div className="border-t pt-5 empty:hidden">
        <WorkflowNodeSettings node={node} readOnly onChange={() => {}} />
      </div>
    </div>
  )
}

/** Beside the graph, or over a phone's screen: the node's own window, with the step in it. */
export function StepWindow({ readOnly: _readOnly, children: _children, ...frame }: WorkflowNodeFrameProps) {
  return (
    <NodeFrame {...frame}>
      <StepBody node={frame.node} />
    </NodeFrame>
  )
}

/** In place, in the list of the steps; the package's own fields around it are hidden by the page. */
export function StepListed({ node }: WorkflowExtraNodeFieldsProps) {
  const mark = useListed(node.id)
  return (
    <div data-step-body>
      <span ref={mark} hidden />
      <StepBody node={node} />
    </div>
  )
}

/* -- taking the execution up again --------------------------------------------------- */

function Steps({ title, steps, run }: { title: string; steps: WorkflowStep[]; run: WorkflowRun }) {
  const t = useT()
  if (!steps.length) return null
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {steps.map(({ node, title: name, kind }) => {
          const drawn = run.nodes.find(({ id }) => id === node)
          return (
            <li key={node} className="flex min-w-0 items-center gap-2 [&_svg]:size-4 [&_svg]:shrink-0">
              {drawn ? <NodeIcon node={drawn} /> : null}
              <span className="min-w-0 truncate font-medium">{name}</span>
              {kind === "external" || kind === "publication" ? <span className="text-warning shrink-0 text-xs">{t(KINDS[kind])}</span> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
const KINDS = { external: "External action", publication: "Publication" } as const

/** Says what runs twice before it does. The new execution's page is opened: this one stays as it ended. */
export function ResumeDialog({ run, node, onClose }: { run: WorkflowRun; node: string; onClose: () => void }) {
  const t = useT()
  const navigate = useNavigate()
  const step = run.steps.find((one) => one.node === node)
  if (!step?.replays) return null
  const { again, next, outside } = replayOf(run.steps, step)
  const alive = again.find(({ status, ticket, ticket_status }) => status === "stopped" && ticket && !["done", "cancelled"].includes(ticket_status))
  const resume = async () => {
    try {
      const { id } = await api.resumeWorkflowRun(run.id, node)
      toast.success(t("Execution resumed"))
      onClose()
      void navigate({ to: workflowRunHref(id) })
    } catch (error) {
      toast.error(toldWorkflow(error))
      return false
    }
  }
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t("Resume at “{{title}}”?", { title: step.title })}
      description={t("A new execution starts on the same graph, with the results of the steps before. This one stays as it ended.")}
      confirm={t("Resume")}
      onConfirm={resume}
    >
      <div data-slot="workflow-resume" className="flex max-h-[50dvh] flex-col gap-4 overflow-y-auto text-sm">
        <Steps title={t("Will run again")} steps={again} run={run} />
        <Steps title={again.length ? t("May follow, for the first time") : t("Will run, for the first time")} steps={next} run={run} />
        {again.length ? (
          <div data-slot="workflow-resume-warning" className="border-warning/50 bg-warning/10 flex gap-2 rounded-lg border p-3">
            <TriangleAlert aria-hidden="true" className="text-warning mt-0.5 size-4 shrink-0" />
            <div className="flex flex-col gap-1">
              <p>{t("A step that runs again does it all again: a message already sent is sent twice, a publication is published twice.")}</p>
              {outside.length ? <p className="font-medium">{t("It acts outside: {{names}}.", { names: outside.map(({ title }) => title).join(", ") })}</p> : null}
              {alive ? <p>{t("{{ticket}}, its former ticket, goes on by itself: cancel it so that the work is not done twice.", { ticket: alive.public_id })}</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </ConfirmDialog>
  )
}
