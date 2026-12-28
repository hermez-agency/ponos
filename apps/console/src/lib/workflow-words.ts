import { t } from "./i18n"
import { refusals } from "./refusals"

/* What the Workflows pages share with their declaration: their French, and the
 * server's refusals said in it — kept off `refusals.ts`, which the first load
 * carries, as the machine page's are. */

export const workflowFrench = () => import("./workflow-french").then((module) => module.WORKFLOW_FRENCH)

/** The models are long, and only the pages that offer them say them. */
export const workflowTemplatesFrench = () => import("./workflow-templates-french").then((module) => module.WORKFLOW_TEMPLATES_FRENCH)

export const RUN_WORDS = {
  running: "In progress",
  done: "Finished",
  failed: "Stopped on a failure",
  stopped: "Stopped by hand",
} as const

const REFUSED = refusals([
  "the workflow has no node",
  "a workflow holds at most {{count}} nodes",
  "the node “{{name}}” has no text",
  "the outputs of the switch “{{name}}” need names, all different",
  "the node “{{name}}” has a link from no output of its own",
  "the workflow loops, through “{{name}}”",
  "the workflow needs a single first node: {{names}} are linked from nothing",
  "a workflow needs a name",
  "an execution of this workflow is running: stop it first",
  "this execution is already over",
  "this execution is still going: stop it first",
  "this execution went to its end: launch the workflow again",
  "this execution has no such step",
  "this execution never reached the step “{{name}}”",
  "its workflow was deleted",
  "unknown type “{{kind}}”",
  "unknown effort “{{level}}”: {{levels}}, or empty for the default",
  "unknown validation “{{word}}”: inherit, forced or free",
  "unknown icon “{{icon}}”: a name the console offers, or one emoji",
  "unknown color “{{color}}”: {{colors}}",
])

export function toldWorkflow(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const refusal = REFUSED(message)
  if (!refusal) return message
  // A node with nothing written is named « Untitled » by the server: said in the page's language too.
  const params = Object.fromEntries(Object.entries(refusal.params).map(([name, value]) => [name, t(value)]))
  return t(refusal.key, params)
}
