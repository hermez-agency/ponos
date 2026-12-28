import { ActionList } from "react-data-form"
import { Link, useCurrentViewResourceContext } from "react-resource-view"

import { useFrench, useT } from "@/lib/i18n"
import { workflowFrench } from "@/lib/workflow-words"
import { workflowRunHref, type WorkflowItem } from "@/resources/workflows"

import { NoWorkflow, WorkflowCards } from "./workflow-cards"
import { EditorBar, WorkflowEditor } from "./workflow-editor"
import { RunBadge, WorkflowRunPage } from "./workflow-run"
import { NewWorkflow } from "./workflow-start"
import { moment } from "./workflow-step"

export { EditorBar, NoWorkflow, WorkflowCards, WorkflowRunPage }

/* The pages of the workflows — see `resources/workflows.tsx`; the list is `workflow-cards.tsx`, and the one of an
 * execution `workflow-run.tsx`. */

/** A workflow being written, once its French is in: not drawn in English first. */
export function WorkflowForm() {
  const isNew = useCurrentViewResourceContext().resourceAction === ActionList.create
  if (!useFrench(workflowFrench)) return null
  return isNew ? <NewWorkflow /> : <WorkflowEditor />
}

/* -- one workflow ------------------------------------------------------------ */

/** The same page as the one it is written on, nothing in it to change, and its executions below. */
export function WorkflowPage() {
  const t = useT()
  const ready = useFrench(workflowFrench)
  const view = useCurrentViewResourceContext()
  const workflow = view.data as WorkflowItem | undefined
  if (!ready) return null
  const runs = workflow?.runs ?? []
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
