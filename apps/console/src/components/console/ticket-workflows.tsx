import * as React from "react"
import { LoaderCircle, Workflow as WorkflowIcon } from "lucide-react"
import { toast } from "sonner"
import { Link, useNavigate } from "react-resource-view"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api, why } from "@/lib/api"
import { useFrench, useT } from "@/lib/i18n"
import { canAct } from "@/lib/role"
import type { Ticket, TicketDetail, Workflow } from "@/lib/types"
import { RUN_WORDS, toldWorkflow, workflowFrench } from "@/lib/workflow-words"
import { workflowRunHref, workflowsHref } from "@/resources/workflows"

/* « Launch a workflow », from a ticket: its mission and its result go to the
 * first node. What was launched from it is listed under the button, each line
 * the way to its execution — which links back here. */
export function TicketWorkflows({
  ticket,
  runs,
}: {
  ticket: Ticket
  runs: NonNullable<TicketDetail["workflow_runs"]>
}) {
  const t = useT()
  useFrench(workflowFrench)
  const [asking, setAsking] = React.useState(false)
  if (!runs.length && !canAct()) return null
  return (
    <div data-slot="ticket-workflows" className="flex min-w-0 flex-col items-start gap-1" style={{ order: 1 }}>
      {canAct() ? (
        <Button variant="ghost" size="sm" data-slot="ticket-workflow-launch" onClick={() => setAsking(true)}>
          <WorkflowIcon />
          {t("Launch a workflow")}
        </Button>
      ) : null}
      {runs.length ? (
        <ul aria-label={t("Workflows launched from this ticket")} className="flex w-full min-w-0 flex-col gap-1 px-3 text-sm">
          {runs.map((run) => (
            <li key={run.id} data-slot="ticket-workflow-run" className="flex min-w-0 items-baseline justify-between gap-2">
              <Link to={workflowRunHref(run.id)} className="truncate underline-offset-2 hover:underline">
                {run.name}
              </Link>
              <span className="text-muted-foreground shrink-0 text-xs">{t(RUN_WORDS[run.status])}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {asking ? <LaunchDialog ticket={ticket} onClose={() => setAsking(false)} /> : null}
    </div>
  )
}

function LaunchDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const t = useT()
  const navigate = useNavigate()
  const [every, setEvery] = React.useState<Workflow[]>()
  const [problem, setProblem] = React.useState("")
  const [busy, setBusy] = React.useState("")

  React.useEffect(() => {
    let live = true
    api.workflows().then(
      ({ workflows }) => live && setEvery(workflows),
      (error) => live && setProblem(why(error))
    )
    return () => {
      live = false
    }
  }, [])

  const launch = async (workflow: Workflow) => {
    setBusy(workflow.id)
    try {
      const run = await api.launchTicketWorkflow(ticket.id, workflow.id)
      toast.success(t("Workflow launched"))
      void navigate({ to: workflowRunHref(run.id) })
    } catch (error) {
      toast.error(toldWorkflow(error))
      setBusy("")
    }
  }

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent data-slot="ticket-workflow-dialog">
        <DialogHeader>
          <DialogTitle>{t("Launch a workflow")}</DialogTitle>
          <DialogDescription>
            {t("The mission and the result of this ticket are handed to its first node.")}
          </DialogDescription>
        </DialogHeader>
        {problem ? <p className="text-destructive text-sm">{problem}</p> : null}
        {every?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {t("No workflow yet")} ·{" "}
            <Link to={workflowsHref()} className="underline underline-offset-2">
              {t("Workflows")}
            </Link>
          </p>
        ) : null}
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
          {(every ?? []).map((workflow) => (
            <li key={workflow.id}>
              <Button
                variant="outline"
                className="h-auto w-full justify-between gap-3 py-2 text-left"
                disabled={Boolean(busy)}
                onClick={() => void launch(workflow)}
              >
                <span className="min-w-0 truncate">{workflow.name}</span>
                {busy === workflow.id ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <span className="text-muted-foreground shrink-0 text-xs">{workflow.project_name}</span>
                )}
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
