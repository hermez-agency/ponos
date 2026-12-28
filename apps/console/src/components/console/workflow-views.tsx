import { Workflow as WorkflowIcon } from "lucide-react"
import { ActionList } from "react-data-form"
import {
  Link,
  ResourceViewButton,
  useCurrentViewResourceContext,
  type ListComponentPropsInterface,
} from "react-resource-view"

import { useFrench, useT } from "@/lib/i18n"
import { count } from "@/lib/numbers"
import type { WorkflowDetail, WorkflowRunSummary } from "@/lib/types"
import { RUN_WORDS, workflowFrench } from "@/lib/workflow-words"
import { workflowHref, workflowRunHref, type WorkflowItem } from "@/resources/workflows"

import { EmptyState } from "./empty-state"
import { EditorBar, LaunchButton, WorkflowEditor } from "./workflow-editor"
import { RunBadge, WorkflowRunPage } from "./workflow-run"
import { moment } from "./workflow-step"

export { EditorBar, WorkflowRunPage }

/* The pages of the workflows — see `resources/workflows.tsx`; the one of an execution is `workflow-run.tsx`. */

/** A workflow being written, once its French is in: not drawn in English first. */
export function WorkflowForm() {
  return useFrench(workflowFrench) ? <WorkflowEditor /> : null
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

/** The same page as the one it is written on, nothing in it to change, and its executions below. */
export function WorkflowPage() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  const view = useCurrentViewResourceContext()
  const workflow = view.data as (WorkflowItem & { runs: WorkflowDetail["runs"] }) | undefined
  if (!ready) return null
  const runs: WorkflowRunSummary[] = workflow?.runs ?? []
  return (
    <WorkflowEditor
      below={
        workflow ? (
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
        ) : null
      }
    />
  )
}
