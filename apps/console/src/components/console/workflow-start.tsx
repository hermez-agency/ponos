import * as React from "react"
import { ArrowLeft, Plus } from "lucide-react"
import { Link, useCurrentViewResourceContext, useLocation } from "react-resource-view"

import { buttonVariants } from "@/components/ui/button"
import { useFrench, useT } from "@/lib/i18n"
import { workflowTemplatesFrench } from "@/lib/workflow-words"
import { begunFrom, WORKFLOW_TEMPLATES, type WorkflowTemplate } from "@/lib/workflow-templates"
import { newWorkflowHref, START, workflowsHref } from "@/resources/workflows"

import { WorkflowEditor } from "./workflow-editor"
import { WorkflowBadge } from "./workflow-look"
import { WorkflowPreview } from "./workflow-preview"

/* What a new workflow starts from: a blank one, or a model (`workflow-templates.ts`). It is asked for first, on the
 * page of a new workflow and on the list while it is empty, and what was picked is in the address (`&start=<id>`):
 * a reload is on the same one, Back is the choice again. Nothing is written before « Save » or « Launch »: a model
 * only opened leaves nothing behind. */

/** The start that is not a model. */
const BLANK = "blank"

const CARD =
  "bg-card hover:border-primary/40 focus-visible:border-ring focus-visible:ring-ring/50 flex h-full flex-col gap-3 rounded-xl border p-4 text-left text-sm outline-none focus-visible:ring-[3px]"

export function WorkflowStarts() {
  const t = useT()
  const ready = useFrench(workflowTemplatesFrench)
  if (!ready) return null
  return (
    <div className="@container w-full">
      <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-3" data-slot="workflow-starts">
        <li>
          <Link to={newWorkflowHref(BLANK)} data-start={BLANK} className={CARD}>
            <span className="flex items-center gap-3">
              <span className="text-muted-foreground grid size-10 shrink-0 place-items-center rounded-lg border border-dashed">
                <Plus aria-hidden="true" className="size-5" />
              </span>
              <span className="font-medium">{t("Blank workflow")}</span>
            </span>
            <span className="text-muted-foreground">{t("An empty graph, to draw step by step.")}</span>
          </Link>
        </li>
        {WORKFLOW_TEMPLATES.map((template) => (
          <li key={template.id}>
            <Link to={newWorkflowHref(template.id)} data-start={template.id} className={CARD}>
              <span className="flex items-center gap-3">
                <WorkflowBadge of={template} />
                <span className="font-medium">{t(template.name)}</span>
              </span>
              <span className="text-muted-foreground">{t(template.description)}</span>
              <WorkflowPreview nodes={template.nodes} edges={template.edges} className="mt-auto" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The editor over a model. It is the package's form that holds it, as it would a workflow that was read. */
function Begun({ template }: { template: WorkflowTemplate }) {
  const t = useT()
  const { defaultData, setViewResource } = useCurrentViewResourceContext()
  // Once: what is written after is somebody's, whatever language the page goes to.
  const [begun] = React.useState(() => begunFrom(template, t))
  React.useLayoutEffect(() => {
    setViewResource((current) => ({ ...current, defaultData: begun }))
    return () => setViewResource(({ defaultData: _begun, ...current }) => current)
  }, [begun, setViewResource])
  return defaultData === begun ? <WorkflowEditor /> : null
}

export function NewWorkflow() {
  const t = useT()
  const ready = useFrench(workflowTemplatesFrench)
  const start = new URLSearchParams(useLocation().searchStr).get(START) ?? ""
  const template = WORKFLOW_TEMPLATES.find(({ id }) => id === start)
  if (!ready) return null
  if (template) return <Begun key={start} template={template} />
  if (start === BLANK) return <WorkflowEditor />
  return (
    <div className="flex flex-col gap-4 pb-6" data-slot="workflow-new">
      <div className="flex items-start gap-2">
        <Link
          to={workflowsHref()}
          aria-label={t("Workflows")}
          title={t("Workflows")}
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <ArrowLeft />
        </Link>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">{t("New workflow")}</h2>
          <p className="text-muted-foreground text-sm">
            {t("Start from a blank graph, or from a model: choose its project, and it can be launched as it is.")}
          </p>
        </div>
      </div>
      <WorkflowStarts />
    </div>
  )
}
