import * as React from "react"
import {
  CalendarClock,
  CircleCheck,
  CircleStop,
  CircleX,
  CopyPlus,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  SearchX,
  Trash2,
  Workflow as WorkflowIcon,
  X,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { ActionList } from "react-data-form"
import { Link, useCurrentViewResourceContext, useListViewContext, useNavigate, type ListComponentPropsInterface } from "react-resource-view"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api } from "@/lib/api"
import { counted, useFrench, useT } from "@/lib/i18n"
import { canAct } from "@/lib/role"
import type { WorkflowRunSummary } from "@/lib/types"
import { cn } from "@/lib/utils"
import { filtering } from "@/lib/workflow-search"
import { RUN_WORDS, toldWorkflow, workflowFrench } from "@/lib/workflow-words"
import { scheduleHref } from "@/resources/schedules"
import { workflowHref, workflowRunHref, workflows, workflowUpdateHref, type WorkflowItem } from "@/resources/workflows"

import { ConfirmDialog } from "./confirm-dialog"
import { EmptyState } from "./empty-state"
import { ago } from "./ticket-bits"
import { LaunchButton } from "./workflow-editor"
import { WorkflowBadge } from "./workflow-look"
import { WorkflowPreview } from "./workflow-preview"
import { useMoves } from "./workflow-run"
import { WorkflowStarts } from "./workflow-start"
import { moment } from "./workflow-step"

/* The list of the workflows: a card each, which says what the workflow does — its icon, its line, its graph in
 * small — and how it is: its last executions, and the schedules that launch it. The whole card opens it. What is
 * done every day stays on it, « Launch »; the rest is in its menu. */

/** By their shape as much as by their colour. */
const RUNS: Record<WorkflowRunSummary["status"], { icon: LucideIcon; look: string }> = {
  done: { icon: CircleCheck, look: "text-success" },
  failed: { icon: CircleX, look: "text-destructive" },
  stopped: { icon: CircleStop, look: "text-muted-foreground" },
  running: { icon: LoaderCircle, look: "text-info animate-spin motion-reduce:animate-none" },
}

/** The last executions, the latest at the end beside its date. */
function LastRuns({ runs }: { runs: readonly WorkflowRunSummary[] }) {
  const t = useT()
  const [last] = runs
  if (!last) return <span className="text-muted-foreground text-xs">{t("Never launched")}</span>
  const said = runs.map(({ status }) => t(RUN_WORDS[status])).join(", ")
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-slot="workflow-last-runs">
      <span role="img" aria-label={t("Last executions, the latest first: {{said}}", { said })} className="flex items-center gap-0.5">
        {runs.toReversed().map(({ id, status, created }) => {
          const { icon: Icon, look } = RUNS[status]
          return (
            <span key={id} data-status={status} title={`${t(RUN_WORDS[status])} · ${moment(created)}`}>
              <Icon className={cn("size-4", look)} />
            </span>
          )
        })}
      </span>
      <Link
        to={workflowRunHref(last.id)}
        title={`${t(RUN_WORDS[last.status])} · ${moment(last.created)}`}
        className="text-muted-foreground hover:text-foreground relative underline-offset-2 hover:underline"
      >
        {ago(last.created)}
      </Link>
    </div>
  )
}

/** The schedules that launch it, each the way to its page; one that is off is said to be. */
function Schedules({ of: schedules }: { of: WorkflowItem["schedules"] }) {
  const t = useT()
  if (!schedules.length) return null
  return (
    <div className="text-muted-foreground flex min-w-0 items-start gap-1.5 text-xs" data-slot="workflow-schedules">
      <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
      <ul aria-label={t("Schedules that launch it")} className="flex min-w-0 flex-wrap gap-x-2">
        {schedules.map(({ id, name, active }) => (
          <li key={id} className="flex max-w-full min-w-0 gap-1">
            <Link to={scheduleHref(id)} className="hover:text-foreground relative truncate underline-offset-2 hover:underline">
              {name}
            </Link>
            {active ? null : <span className="shrink-0">({t("paused")})</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CardMenu({ workflow: { id, name } }: { workflow: WorkflowItem }) {
  const t = useT()
  const navigate = useNavigate()
  const [asking, setAsking] = React.useState(false)
  if (!canAct()) return null
  const duplicate = async () => {
    try {
      const copy = await api.duplicateWorkflow(id, t("{{name}} (copy)", { name }))
      toast.success(t("Workflow duplicated"))
      // Where its name is: a copy is made to be changed.
      void navigate({ to: workflowUpdateHref(copy.id) })
    } catch (error) {
      toast.error(toldWorkflow(error))
    }
  }
  const remove = async () => {
    try {
      const gone = await api.deleteWorkflow(id)
      workflows.onChange.publish({ data: gone as WorkflowItem, action: ActionList.delete })
    } catch (error) {
      toast.error(toldWorkflow(error))
      return false
    }
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              data-slot="workflow-menu"
              className="text-muted-foreground relative -mt-1 -mr-1"
              aria-label={t("More actions on “{{name}}”", { name })}
              title={t("More actions")}
            >
              <MoreHorizontal />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => void navigate({ to: workflowUpdateHref(id) })}>
            <Pencil />
            {t("Edit")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void duplicate()}>
            <CopyPlus />
            {t("Duplicate")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
            <Trash2 />
            {t("Delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        destructive
        title={t("Delete “{{name}}”?", { name })}
        description={t("Its executions go with it; the tickets they made stay.")}
        confirm={
          <>
            <Trash2 />
            {t("Delete the workflow")}
          </>
        }
        onConfirm={remove}
      />
    </>
  )
}

function WorkflowCard({ workflow }: { workflow: WorkflowItem }) {
  const { id, name, description, project_name: project, nodes, edges, runs, schedules } = workflow
  return (
    <li
      data-slot="workflows-item"
      // Off the screen, a card is not drawn: its size is kept from the last time it was.
      className="bg-card hover:border-primary/40 has-[[data-slot=workflow-open]:focus-visible]:border-ring relative flex flex-col gap-3 rounded-xl border p-4 text-sm [contain-intrinsic-size:auto_18rem] [content-visibility:auto]"
    >
      <div className="flex min-w-0 items-start gap-3">
        <WorkflowBadge of={workflow} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* The link of the name covers the card; what else is pressed on it is above. */}
          <Link
            to={workflowHref(id)}
            data-slot="workflow-open"
            title={name}
            className="hover:text-primary truncate font-medium underline-offset-2 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline"
          >
            {name}
          </Link>
          <span className="text-muted-foreground truncate text-xs">
            {[project, counted(nodes.length, "{{count}} node", "{{count}} nodes")].filter(Boolean).join(" · ")}
          </span>
        </div>
        <CardMenu workflow={workflow} />
      </div>
      {description ? <p className="text-muted-foreground line-clamp-2">{description}</p> : null}
      {nodes.length ? <WorkflowPreview nodes={nodes} edges={edges} className="my-auto" /> : null}
      <Schedules of={schedules} />
      <div className="mt-auto flex min-h-8 items-center justify-between gap-2">
        <LastRuns runs={runs} />
        <LaunchButton id={id} size="sm" variant="outline" className="relative shrink-0" />
      </div>
    </li>
  )
}

export function WorkflowCards({ rows = [] }: ListComponentPropsInterface) {
  const ready = useFrench(workflowFrench)
  const { fetchData } = useCurrentViewResourceContext()
  // Any of them: one that began since is not on the page yet.
  useMoves("", () => fetchData())
  if (!ready) return null
  return (
    <div className="@container w-full">
      <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-3" data-slot="workflows-items">
        {rows.map(({ data }) => (
          <WorkflowCard key={(data as WorkflowItem).id} workflow={data as WorkflowItem} />
        ))}
      </ul>
    </div>
  )
}

/** Nothing to show: what a search asks for, or what a first workflow may start from. */
export function NoWorkflow() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  const { filterContext } = useListViewContext()
  if (!ready) return null
  if (filtering(filterContext.filter)) {
    return (
      <EmptyState
        icon={SearchX}
        title={t("No workflow matches")}
        action={
          <Button variant="outline" size="sm" onClick={() => filterContext.resetFilter({})}>
            <X />
            {t("Clear the search")}
          </Button>
        }
      >
        {t("Other words or another project, and they will be back.")}
      </EmptyState>
    )
  }
  return (
    <div className="flex w-full flex-col gap-4 text-left" data-slot="workflows-empty">
      <EmptyState icon={WorkflowIcon} title={t("No workflow yet")} className="border-none py-6">
        {canAct()
          ? t("Prompts chained into tickets, each handed the result of the one before. Start from one of these:")
          : t("Prompts chained into tickets, each handed the result of the one before.")}
      </EmptyState>
      {canAct() ? <WorkflowStarts /> : null}
    </div>
  )
}
